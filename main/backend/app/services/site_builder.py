"""公开站构建器：设置、调度、构建历史与 builder 通信。

调度由 API 持有（builder 无数据库）：lifespan 启动 `scheduler_loop`，按数据库里的
设置定时触发 builder 重建，并轮询其结果写入 `site_build_runs`。
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import Coroutine
from datetime import datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.config import get_settings as load_settings
from app.db.base import TimestampMixin
from app.db.models import AdminUser, Category, DictItem, DictType, Media, Post, Resume, SiteBuildRun, StorageSettings, SystemVar, Tag, Work
from app.db.models import SiteBuilderSettings as SiteBuilderSettingsRow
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
_LOCK_KEY = "dxhub-site-scheduler"
_MAX_RETRY_BACKOFF_SECONDS = 120.0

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


async def _trigger_builder(settings: Settings) -> bool:
    """POST /rebuild；已在构建时返回 True（视为成功，不重复记录）。"""
    async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
        res = await client.post(_url(settings, "/rebuild"), headers=_headers(settings))
        return res.status_code == 409 or res.is_success


async def request_rebuild(settings: Settings, *, triggered_by: str | None) -> None:
    """立即触发公开站重建；若构建器正在构建则等它结束后补触发一次，确保变更被包含。"""
    status = await _fetch_status(settings)
    if status is None or status.building:
        # 不可达时也稍后重试一次，避免因瞬时故障丢掉这次重建。
        _track_task(_rebuild_when_idle(settings, triggered_by=triggered_by))
        return
    async with get_sessionmaker(settings)() as session:
        await rebuild_now(session, settings, triggered_by=triggered_by)


async def _rebuild_when_idle(settings: Settings, *, triggered_by: str | None) -> None:
    await _wait_until_idle(settings, utc_now() + timedelta(minutes=10))
    async with get_sessionmaker(settings)() as session:
        await rebuild_now(session, settings, triggered_by=triggered_by)


async def rebuild_now(session: AsyncSession, settings: Settings, *, triggered_by: str | None) -> SiteBuildStatus:
    """手动触发；builder 已在构建时不重复记录历史。"""
    if not builder_enabled(settings):
        return _disabled()
    settings_row = await _ensure_settings_row(session, settings)
    if not settings_row.site_enabled:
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
    await _start_run(
        session,
        trigger="manual",
        triggered_by=triggered_by,
        attempt=1,
        timeout_minutes=settings_row.build_timeout_minutes,
        retries_left=settings_row.max_retries,
    )
    payload.next_scheduled_at = _state["next_scheduled_at"]
    return payload


# ---- settings ------------------------------------------------------------


async def _ensure_settings_row(session: AsyncSession, settings: Settings) -> SiteBuilderSettingsRow:
    row = (await session.execute(select(SiteBuilderSettingsRow).order_by(SiteBuilderSettingsRow.id).limit(1))).scalar_one_or_none()
    if row is None:
        row = SiteBuilderSettingsRow(
            site_enabled=settings.public_site_enabled,
            schedule_enabled=settings.public_site_enabled,
            interval_minutes=settings.site_builder_interval_minutes,
        )
        session.add(row)
        await session.commit()
        await session.refresh(row)
    return row


def _settings_out(row: SiteBuilderSettingsRow) -> SiteBuilderSettings:
    return SiteBuilderSettings(
        site_enabled=row.site_enabled,
        schedule_enabled=row.schedule_enabled,
        interval_minutes=row.interval_minutes,
        skip_unchanged=row.skip_unchanged,
        max_retries=row.max_retries,
        build_timeout_minutes=row.build_timeout_minutes,
        schedule_days=list(row.schedule_days or []),
        schedule_start=row.schedule_start,
        schedule_end=row.schedule_end,
        timezone=row.timezone,
        next_scheduled_at=_state["next_scheduled_at"],
        updated_at=row.updated_at,
    )


async def get_settings(session: AsyncSession, settings: Settings) -> SiteBuilderSettings:
    return _settings_out(await _ensure_settings_row(session, settings))


def wake_scheduler() -> None:
    """唤醒本进程的调度循环，让新设置立即生效。"""
    _wake.set()


async def update_settings(session: AsyncSession, settings: Settings, body: SiteBuilderSettingsInput) -> SiteBuilderSettings:
    row = await _ensure_settings_row(session, settings)
    row.site_enabled = body.site_enabled
    row.schedule_enabled = body.schedule_enabled
    row.interval_minutes = body.interval_minutes
    row.skip_unchanged = body.skip_unchanged
    row.max_retries = body.max_retries
    row.build_timeout_minutes = body.build_timeout_minutes
    row.schedule_days = body.schedule_days
    row.schedule_start = body.schedule_start
    row.schedule_end = body.schedule_end
    row.timezone = body.timezone
    await session.commit()
    await session.refresh(row)
    wake_scheduler()
    return _settings_out(row)


# ---- content fingerprint -------------------------------------------------

# 影响公开站产物的表；任一行的 updated_at/created_at 都比上次成功构建更晚即视为有变化。
_FINGERPRINT_TIMESTAMPED: tuple[type[TimestampMixin], ...] = (Work, Post, Resume, DictType, DictItem, AdminUser, SystemVar, StorageSettings)
_FINGERPRINT_CREATED_ONLY: tuple[type[Category] | type[Tag] | type[Media], ...] = (Category, Tag, Media)


async def _last_success_at(session: AsyncSession) -> datetime | None:
    return (await session.execute(select(func.max(SiteBuildRun.finished_at)).where(SiteBuildRun.result == "success"))).scalar_one_or_none()


async def _has_content_changed(session: AsyncSession) -> bool:
    """无成功记录（或记录被清理）时保守地视为有变化。"""
    last = await _last_success_at(session)
    if last is None:
        return True
    for model in _FINGERPRINT_TIMESTAMPED:
        newest = (await session.execute(select(func.max(func.greatest(model.created_at, model.updated_at))))).scalar_one_or_none()
        if newest is not None and newest > last:
            return True
    for created_model in _FINGERPRINT_CREATED_ONLY:
        newest = (await session.execute(select(func.max(created_model.created_at)))).scalar_one_or_none()
        if newest is not None and newest > last:
            return True
    return False


async def _next_publication(session: AsyncSession) -> tuple[datetime | None, datetime | None]:
    """已发布文章里「到点但还没被某次成功构建包含」的最早时间。

    返回 (overdue, next_at)：overdue 非空表示有文章到点却未发布，需要强制重建。
    以"上次成功构建开始时间"为界：构建开始后才到点的文章才需要新的构建。
    """
    last = (await session.execute(select(func.max(SiteBuildRun.started_at)).where(SiteBuildRun.result == "success"))).scalar_one_or_none()
    now = utc_now()
    statement = select(func.min(Post.published_at)).where(Post.status == "published", Post.published_at.is_not(None))
    if last is not None:
        statement = statement.where(Post.published_at > last)
    next_at = (await session.execute(statement)).scalar_one_or_none()
    if next_at is None:
        return None, None
    return (next_at if next_at <= now else None), next_at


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
            attempt=run.attempt,
            duration_ms=run.duration_ms,
            error=run.error,
            triggered_by=run.triggered_by,
        )
        for run in rows
    ], total


# ---- runs & watcher ------------------------------------------------------


async def _has_running_build(session: AsyncSession) -> bool:
    count = (await session.execute(select(func.count()).select_from(SiteBuildRun).where(SiteBuildRun.result == "running"))).scalar_one()
    return count > 0


async def _start_run(
    session: AsyncSession, *, trigger: str, triggered_by: str | None, attempt: int, timeout_minutes: int, retries_left: int
) -> int:
    run = SiteBuildRun(result="running", trigger=trigger, triggered_by=triggered_by, attempt=attempt, started_at=utc_now())
    session.add(run)
    await session.commit()
    await session.refresh(run)
    _track_task(_watch(run.id, timeout_minutes=timeout_minutes, retries_left=retries_left))
    return run.id


def _track_task(coro: Coroutine[Any, Any, None]) -> None:
    task = asyncio.create_task(coro)
    _watchers.add(task)
    task.add_done_callback(_watchers.discard)


async def _fetch_status(settings: Settings) -> SiteBuildStatus | None:
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            return await _read_status(client, settings)
    except Exception:  # noqa: BLE001
        return None


async def _wait_until_idle(settings: Settings, deadline: datetime) -> SiteBuildStatus | None:
    """轮询构建器直到其报告不在构建中；超时或不可达返回 None。"""
    while utc_now() < deadline:
        await asyncio.sleep(_WATCH_INTERVAL_SECONDS)
        data = await _fetch_status(settings)
        if data is not None and not data.building:
            return data
    return None


async def _watch(run_id: int, *, timeout_minutes: int, retries_left: int) -> None:
    settings = load_settings()
    sessionmaker = get_sessionmaker(settings)
    deadline = utc_now() + timedelta(minutes=timeout_minutes)
    data = await _wait_until_idle(settings, deadline)

    finished = utc_now()
    result = "failed" if data is None else (data.last_result or "failed")
    error = "构建超时或构建器不可达" if data is None else data.last_error

    async with sessionmaker() as session:
        run = await session.get(SiteBuildRun, run_id)
        if run is None:
            return
        run.finished_at = finished
        run.duration_ms = int((finished - run.started_at).total_seconds() * 1000)
        run.result = result
        run.error = error
        attempt = run.attempt
        trigger = run.trigger
        await session.commit()

    if result == "failed" and retries_left > 0:
        # 退避后自动重试，重试记录为新的一行（attempt 递增）。
        backoff = min(_MAX_RETRY_BACKOFF_SECONDS, 15.0 * (2 ** (retries_left - 1)))
        await asyncio.sleep(backoff)
        try:
            if not await _trigger_builder(settings):
                return
        except Exception:  # noqa: BLE001
            logger.warning("site builder: retry trigger failed")
            return
        async with sessionmaker() as session:
            await _start_run(
                session,
                trigger=trigger,
                triggered_by=None,
                attempt=attempt + 1,
                timeout_minutes=timeout_minutes,
                retries_left=retries_left - 1,
            )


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


def _parse_hhmm(value: str) -> time:
    hours, minutes = value.split(":")
    return time(int(hours), int(minutes))


def _in_window(now: datetime, row: SiteBuilderSettingsRow) -> bool:
    local = now.astimezone(ZoneInfo(row.timezone))
    if row.schedule_days and local.weekday() not in set(row.schedule_days):
        return False
    return _parse_hhmm(row.schedule_start) <= local.time() <= _parse_hhmm(row.schedule_end)


async def _trigger_scheduled(
    sessionmaker: async_sessionmaker[AsyncSession],
    settings: Settings,
    *,
    skip_unchanged: bool,
    timeout_minutes: int,
    max_retries: int,
) -> None:
    if skip_unchanged:
        async with sessionmaker() as session:
            if not await _has_content_changed(session):
                now = utc_now()
                session.add(SiteBuildRun(result="skipped", trigger="scheduled", attempt=1, started_at=now, finished_at=now))
                await session.commit()
                logger.info("site scheduler: content unchanged, build skipped")
                return
    try:
        if not await _trigger_builder(settings):
            logger.warning("site scheduler: builder rejected rebuild")
            return
    except Exception:  # noqa: BLE001
        logger.warning("site scheduler: builder unreachable, skipping this run")
        return
    async with sessionmaker() as session:
        await _start_run(
            session, trigger="scheduled", triggered_by=None, attempt=1, timeout_minutes=timeout_minutes, retries_left=max_retries
        )


async def _step(sessionmaker: async_sessionmaker[AsyncSession], settings: Settings) -> None:
    async with sessionmaker() as session:
        row = await _ensure_settings_row(session, settings)
        if not row.site_enabled:
            _state["next_scheduled_at"] = None
        else:
            last = (await session.execute(select(func.max(SiteBuildRun.started_at)))).scalar_one_or_none()
            overdue, next_pub = await _next_publication(session)
            has_running = await _has_running_build(session)
            enabled = row.schedule_enabled
            interval = row.interval_minutes
            skip_unchanged = row.skip_unchanged
            timeout_minutes = row.build_timeout_minutes
            max_retries = row.max_retries
            in_window = _in_window(utc_now(), row)

    if not row.site_enabled:
        with contextlib.suppress(TimeoutError):
            await asyncio.wait_for(_wake.wait(), timeout=30.0)
        _wake.clear()
        return

    now = utc_now()

    # 章节到点解锁不受定时开关/时段限制，也不因「无变化」被跳过。
    if overdue is not None:
        if has_running:
            # 已有构建在跑，等它结束后再判断。
            await asyncio.sleep(5.0)
        else:
            await _trigger_scheduled(sessionmaker, settings, skip_unchanged=False, timeout_minutes=timeout_minutes, max_retries=max_retries)
        return

    wait_until: datetime | None = None
    if enabled:
        wait_until = (last or now) + timedelta(minutes=interval)
    if next_pub is not None and next_pub > now:
        wait_until = min(wait_until, next_pub) if wait_until else next_pub
    _state["next_scheduled_at"] = wait_until

    if wait_until is None:
        # 没有排程也要定期重算：新导入的定时章节不会唤醒调度器。
        with contextlib.suppress(TimeoutError):
            await asyncio.wait_for(_wake.wait(), timeout=30.0)
        _wake.clear()
        return

    delay = (wait_until - now).total_seconds()
    if delay <= 0:
        if enabled and in_window:
            await _trigger_scheduled(
                sessionmaker, settings, skip_unchanged=skip_unchanged, timeout_minutes=timeout_minutes, max_retries=max_retries
            )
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
