"""公开站构建器：设置、调度、构建历史与 builder 通信。

调度由 API 持有（builder 无数据库）：lifespan 启动 `scheduler_loop`，按数据库里的
设置定时触发 builder 重建，并轮询其结果写入 `site_build_runs`。
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
from datetime import datetime, timedelta

import httpx
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.config import get_settings as load_settings
from app.db.models import SiteBuilderSettings as SiteBuilderSettingsRow
from app.db.models import SiteBuildRun
from app.db.session import get_engine, get_sessionmaker
from app.schemas.system import (
    SiteBuilderSettings,
    SiteBuilderSettingsInput,
    SiteBuildStatus,
)
from app.schemas.system import SiteBuildRun as SiteBuildRunOut
from app.services.serialize import utc_now

logger = logging.getLogger(__name__)

_TIMEOUT = httpx.Timeout(5.0)
_WATCH_INTERVAL_SECONDS = 3.0
_WATCH_TIMEOUT_MINUTES = 10.0
_LOCK_KEY = "dxhub-site-scheduler"

_wake = asyncio.Event()
_state: dict[str, datetime | None] = {"next_scheduled_at": None}
_watchers: set[asyncio.Task[None]] = set()


def builder_enabled(settings: Settings) -> bool:
    return bool(settings.site_builder_url)


def next_scheduled_at() -> datetime | None:
    return _state["next_scheduled_at"]


def _url(settings: Settings, path: str) -> str:
    return settings.site_builder_url.rstrip("/") + path


def _headers(settings: Settings) -> dict[str, str]:
    return {"Authorization": f"Bearer {settings.site_builder_token}"} if settings.site_builder_token else {}


def _disabled() -> SiteBuildStatus:
    return SiteBuildStatus(enabled=False, building=False)


def _unreachable() -> SiteBuildStatus:
    # 构建器未启动或不可达时仍返回可用结构，前端据此显示状态。
    return SiteBuildStatus(enabled=True, building=False, last_result="failed", last_error="builder unreachable")


async def _read_status(client: httpx.AsyncClient, settings: Settings) -> SiteBuildStatus:
    res = await client.get(_url(settings, "/status"))
    res.raise_for_status()
    data = SiteBuildStatus(**res.json())
    data.next_scheduled_at = _state["next_scheduled_at"]
    return data


async def status(settings: Settings) -> SiteBuildStatus:
    if not builder_enabled(settings):
        return _disabled()
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            return await _read_status(client, settings)
    except Exception:  # noqa: BLE001
        return _unreachable()


async def rebuild_now(session: AsyncSession, settings: Settings, *, triggered_by: str | None) -> SiteBuildStatus:
    """手动触发；builder 已在构建时不重复记录历史。"""
    if not builder_enabled(settings):
        return _disabled()
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            res = await client.post(_url(settings, "/rebuild"), headers=_headers(settings))
            if res.status_code == 409:
                return await _read_status(client, settings)
            res.raise_for_status()
            payload = SiteBuildStatus(**res.json())
    except Exception:  # noqa: BLE001
        return _unreachable()
    await _start_run(session, trigger="manual", triggered_by=triggered_by)
    payload.next_scheduled_at = _state["next_scheduled_at"]
    return payload


# ---- settings ------------------------------------------------------------


async def _ensure_settings_row(session: AsyncSession, settings: Settings) -> SiteBuilderSettingsRow:
    row = (await session.execute(select(SiteBuilderSettingsRow).order_by(SiteBuilderSettingsRow.id).limit(1))).scalar_one_or_none()
    if row is None:
        row = SiteBuilderSettingsRow(schedule_enabled=True, interval_minutes=settings.site_builder_interval_minutes)
        session.add(row)
        await session.commit()
        await session.refresh(row)
    return row


def _settings_out(row: SiteBuilderSettingsRow) -> SiteBuilderSettings:
    return SiteBuilderSettings(
        schedule_enabled=row.schedule_enabled,
        interval_minutes=row.interval_minutes,
        next_scheduled_at=_state["next_scheduled_at"],
        updated_at=row.updated_at,
    )


async def get_settings(session: AsyncSession, settings: Settings) -> SiteBuilderSettings:
    return _settings_out(await _ensure_settings_row(session, settings))


async def update_settings(session: AsyncSession, settings: Settings, body: SiteBuilderSettingsInput) -> SiteBuilderSettings:
    row = await _ensure_settings_row(session, settings)
    row.schedule_enabled = body.schedule_enabled
    row.interval_minutes = body.interval_minutes
    await session.commit()
    await session.refresh(row)
    # 唤醒本进程的调度循环，让新间隔立即生效。
    _wake.set()
    return _settings_out(row)


# ---- history -------------------------------------------------------------


async def list_runs(session: AsyncSession, *, page: int, size: int) -> tuple[list[SiteBuildRunOut], int]:
    total = (await session.execute(select(func.count()).select_from(SiteBuildRun))).scalar_one()
    rows = (
        (
            await session.execute(
                select(SiteBuildRun).order_by(SiteBuildRun.started_at.desc(), SiteBuildRun.id.desc()).offset((page - 1) * size).limit(size)
            )
        )
        .scalars()
        .all()
    )
    return [
        SiteBuildRunOut(
            id=run.id,
            started_at=run.started_at,
            finished_at=run.finished_at,
            result=run.result,  # type: ignore[arg-type]
            trigger=run.trigger,  # type: ignore[arg-type]
            duration_ms=run.duration_ms,
            error=run.error,
            triggered_by=run.triggered_by,
        )
        for run in rows
    ], total


# ---- runs & watcher ------------------------------------------------------


async def _start_run(session: AsyncSession, *, trigger: str, triggered_by: str | None) -> None:
    run = SiteBuildRun(result="running", trigger=trigger, triggered_by=triggered_by, started_at=utc_now())
    session.add(run)
    await session.commit()
    await session.refresh(run)
    task = asyncio.create_task(_watch(run.id))
    _watchers.add(task)
    task.add_done_callback(_watchers.discard)


async def _fetch_status(settings: Settings) -> SiteBuildStatus | None:
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            return await _read_status(client, settings)
    except Exception:  # noqa: BLE001
        return None


async def _watch(run_id: int) -> None:
    settings = load_settings()
    sessionmaker = get_sessionmaker(settings)
    deadline = utc_now() + timedelta(minutes=_WATCH_TIMEOUT_MINUTES)
    data: SiteBuildStatus | None = None
    while utc_now() < deadline:
        await asyncio.sleep(_WATCH_INTERVAL_SECONDS)
        data = await _fetch_status(settings)
        if data is not None and not data.building:
            break
    else:
        data = None

    async with sessionmaker() as session:
        run = await session.get(SiteBuildRun, run_id)
        if run is None:
            return
        run.finished_at = utc_now()
        run.duration_ms = int((run.finished_at - run.started_at).total_seconds() * 1000)
        if data is None:
            run.result = "failed"
            run.error = "构建超时或构建器不可达"
        else:
            run.result = data.last_result or "failed"
            run.error = data.last_error
        await session.commit()


async def _reconcile_interrupted(sessionmaker: async_sessionmaker[AsyncSession]) -> None:
    """API 重启后，遗留的 running 记录不会再有人更新。"""
    async with sessionmaker() as session:
        rows = (await session.execute(select(SiteBuildRun).where(SiteBuildRun.result == "running"))).scalars().all()
        if not rows:
            return
        now = utc_now()
        for run in rows:
            run.result = "failed"
            run.finished_at = now
            run.error = "构建未完成（服务重启）"
        await session.commit()
        logger.info("site scheduler: marked %d interrupted build(s) as failed", len(rows))


# ---- scheduler -----------------------------------------------------------


async def _trigger_scheduled(sessionmaker: async_sessionmaker[AsyncSession], settings: Settings) -> None:
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            res = await client.post(_url(settings, "/rebuild"), headers=_headers(settings))
            if res.status_code == 409:
                return
            res.raise_for_status()
    except Exception:  # noqa: BLE001
        logger.warning("site scheduler: builder unreachable, skipping this run")
        return
    async with sessionmaker() as session:
        await _start_run(session, trigger="scheduled", triggered_by=None)


async def _step(sessionmaker: async_sessionmaker[AsyncSession], settings: Settings) -> None:
    async with sessionmaker() as session:
        row = await _ensure_settings_row(session, settings)
        last = (await session.execute(select(func.max(SiteBuildRun.started_at)))).scalar_one_or_none()
        enabled = row.schedule_enabled
        interval = row.interval_minutes

    if not enabled:
        _state["next_scheduled_at"] = None
        await _wake.wait()
        _wake.clear()
        return

    next_at = (last or utc_now()) + timedelta(minutes=interval)
    _state["next_scheduled_at"] = next_at
    delay = (next_at - utc_now()).total_seconds()
    if delay <= 0:
        await _trigger_scheduled(sessionmaker, settings)
        return
    # 上限 30s：设置变更即使漏掉唤醒事件也能及时重算。
    try:
        await asyncio.wait_for(_wake.wait(), timeout=min(delay, 30.0))
    except TimeoutError:
        pass
    _wake.clear()


async def scheduler_loop(settings: Settings) -> None:
    if not builder_enabled(settings):
        return
    engine = get_engine(settings)
    conn = await engine.connect()
    try:
        # 多 worker 时只有一个进程负责调度。
        locked = (await conn.execute(text("SELECT pg_try_advisory_lock(hashtext(:key))"), {"key": _LOCK_KEY})).scalar()
        if not locked:
            logger.info("site scheduler: another instance holds the lock; not scheduling here")
            return
        sessionmaker = get_sessionmaker(settings)
        await _reconcile_interrupted(sessionmaker)
        logger.info("site scheduler: started")
        while True:
            try:
                await _step(sessionmaker, settings)
            except asyncio.CancelledError:
                raise
            except Exception:  # noqa: BLE001
                logger.exception("site scheduler: step failed; retrying in 30s")
                with contextlib.suppress(TimeoutError):
                    await asyncio.wait_for(_wake.wait(), timeout=30.0)
                _wake.clear()
    finally:
        with contextlib.suppress(Exception):
            await conn.execute(text("SELECT pg_advisory_unlock(hashtext(:key))"), {"key": _LOCK_KEY})
        await conn.close()
