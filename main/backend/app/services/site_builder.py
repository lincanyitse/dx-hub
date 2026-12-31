"""公开站构建器：设置、调度、构建历史与 builder 通信。

调度由 API 持有（builder 无数据库）：lifespan 启动 `scheduler_loop`，按数据库里的
设置定时触发 builder 重建，并轮询其结果写入 `site_build_runs`。
"""

from __future__ import annotations

import asyncio
import contextlib
import hashlib
import json
import logging
from collections.abc import Coroutine
from dataclasses import dataclass, fields
from datetime import datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import case, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.core.config import get_settings as load_settings
from app.db.base import Base
from app.db.models import (
    Category,
    DictItem,
    DictType,
    Media,
    PageColumn,
    PageColumnItem,
    PageTemplate,
    Post,
    PostSeries,
    PostTag,
    Resume,
    SiteBuildRun,
    SiteNavItem,
    StorageSettings,
    SystemVar,
    Tag,
    Work,
    WorkTag,
)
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
_CONTENT_DEBOUNCE_SECONDS = 20.0
_CONTENT_COOLDOWN_SECONDS = 60.0
_OVERDUE_INITIAL_BACKOFF_SECONDS = 30.0
_OVERDUE_MAX_BACKOFF_SECONDS = 900.0
_FINGERPRINT_POLL_SECONDS = 120.0

_wake = asyncio.Event()
_state: dict[str, datetime | None] = {"next_scheduled_at": None}
_watchers: set[asyncio.Task[None]] = set()


@dataclass
class _ScheduleTimers:
    dirty: bool = True
    change_first_seen: datetime | None = None
    content_cooldown_until: datetime | None = None
    overdue_retry_at: datetime | None = None
    overdue_backoff_seconds: float = _OVERDUE_INITIAL_BACKOFF_SECONDS
    last_fp_check_at: datetime | None = None

    def reset(self) -> None:
        for f in fields(self):
            setattr(self, f.name, f.default)


_timers = _ScheduleTimers()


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
        fingerprint=await compute_fingerprint(session),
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


def notify_content_changed() -> None:
    """公开内容可能已变化：标记脏并唤醒调度循环，由 _step 防抖合并后触发重建。"""
    _timers.dirty = True
    wake_scheduler()


async def commit_and_notify(session: AsyncSession) -> None:
    """提交后台内容变更并唤醒调度器，统一各内容写接口的收尾动作。"""
    await session.commit()
    notify_content_changed()


def reset_schedule_state() -> None:
    """重置调度器内存计时状态（测试隔离与站点停用时使用）。"""
    _timers.reset()
    _state["next_scheduled_at"] = None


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

# 影响公开站产物且带时间戳的表；Post/Work 只看已发布行，纯草稿编辑不触发重建。
# AdminUser 不在内：公开页不渲染后台账号，登录刷新 last_login_at 不应触发重建。
_FINGERPRINT_TIMESTAMPED: tuple[type[Base], ...] = (
    Work,
    Post,
    Resume,
    DictType,
    DictItem,
    SystemVar,
    StorageSettings,
)


async def compute_fingerprint(session: AsyncSession) -> str:
    """计算公开站相关数据的快照哈希；不依赖调用方上报，增删改都能准确捕获。"""
    parts: list[object] = []
    for model in _FINGERPRINT_TIMESTAMPED:
        cols = model.__table__.c
        stmt = (
            select(
                func.count(cols.id),
                func.coalesce(func.sum(cols.id), 0),
                func.max(func.greatest(cols.created_at, cols.updated_at)),
            )
            .select_from(model.__table__)
        )
        if model in (Post, Work):
            stmt = stmt.where(cols.status == "published")
        parts.append(tuple((await session.execute(stmt)).one()))

    # 小表或无 updated_at 的表直接取全量字段参与哈希（不依赖事务时钟推进）。
    series_rows = (
        await session.execute(
            select(
                PostSeries.id,
                PostSeries.slug,
                PostSeries.title,
                PostSeries.summary,
                PostSeries.cover_url,
                PostSeries.status,
                PostSeries.sort_order,
            ).order_by(PostSeries.id)
        )
    ).all()
    categories = (await session.execute(select(Category.id, Category.slug, Category.name, Category.sort_order).order_by(Category.id))).all()
    tags = (await session.execute(select(Tag.id, Tag.slug, Tag.name, Tag.color).order_by(Tag.id))).all()
    parts.extend([tuple(series_rows), tuple(categories), tuple(tags)])

    # 只改标签时 SQLAlchemy 只写关联表、不动 posts/works.updated_at。
    for assoc_table, left_key in ((PostTag.__table__, "post_id"), (WorkTag.__table__, "work_id")):
        cols = assoc_table.c
        row = (
            await session.execute(
                select(func.count(), func.coalesce(func.sum(cols[left_key]), 0), func.coalesce(func.sum(cols.tag_id), 0)).select_from(
                    assoc_table
                )
            )
        ).one()
        parts.append(tuple(row))

    parts.append((await session.execute(select(func.count()).select_from(Media))).scalar_one())

    # 模板/栏目/内容关联/导航：直接取全量业务字段哈希，不依赖 updated_at 时钟精度。
    tpl_rows = (
        await session.execute(
            select(
                PageTemplate.id,
                PageTemplate.page_key,
                PageTemplate.name,
                PageTemplate.code,
                PageTemplate.description,
                PageTemplate.is_active,
                PageTemplate.sort_order,
            ).order_by(
                case((PageTemplate.page_key == "home", 0), else_=1),
                PageTemplate.sort_order,
                PageTemplate.id,
            )
        )
    ).all()
    col_rows = (
        await session.execute(
            select(
                PageColumn.id,
                PageColumn.template_id,
                PageColumn.name,
                PageColumn.layout_type,
                PageColumn.description,
                PageColumn.enabled,
                PageColumn.sort_order,
                PageColumn.config,
            ).order_by(PageColumn.template_id, PageColumn.sort_order, PageColumn.id)
        )
    ).all()
    item_rows = (
        await session.execute(
            select(
                PageColumnItem.id,
                PageColumnItem.column_id,
                PageColumnItem.target_type,
                PageColumnItem.target_id,
                PageColumnItem.sort_order,
                PageColumnItem.enabled,
            ).order_by(PageColumnItem.column_id, PageColumnItem.sort_order, PageColumnItem.id)
        )
    ).all()
    nav_rows = (
        await session.execute(
            select(
                SiteNavItem.id,
                SiteNavItem.label,
                SiteNavItem.template_id,
                SiteNavItem.url,
                SiteNavItem.target_blank,
                SiteNavItem.enabled,
                SiteNavItem.sort_order,
            ).order_by(SiteNavItem.sort_order, SiteNavItem.id)
        )
    ).all()
    parts.extend(
        [
            tuple(tpl_rows),
            tuple(
                (cid, tid, name, lt, desc, enabled, so, json.dumps(cfg or {}, sort_keys=True, ensure_ascii=False))
                for cid, tid, name, lt, desc, enabled, so, cfg in col_rows
            ),
            tuple(item_rows),
            tuple(nav_rows),
        ]
    )
    return hashlib.sha256(repr(parts).encode("utf-8")).hexdigest()


async def _last_success_fingerprint(session: AsyncSession) -> str | None:
    return (
        await session.execute(
            select(SiteBuildRun.fingerprint)
            .where(SiteBuildRun.result == "success", SiteBuildRun.fingerprint.is_not(None))
            .order_by(SiteBuildRun.finished_at.desc(), SiteBuildRun.id.desc())
            .limit(1)
        )
    ).scalar_one_or_none()


async def _has_content_changed(session: AsyncSession) -> bool:
    """与最近一次成功构建记录的快照指纹对比；无指纹快照（如升级初期）保守视为有变化。"""
    last = await _last_success_fingerprint(session)
    if last is None:
        return True
    return last != await compute_fingerprint(session)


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
    session: AsyncSession,
    *,
    trigger: str,
    triggered_by: str | None,
    attempt: int,
    timeout_minutes: int,
    retries_left: int,
    fingerprint: str | None = None,
) -> int:
    run = SiteBuildRun(
        result="running", trigger=trigger, triggered_by=triggered_by, attempt=attempt, started_at=utc_now(), fingerprint=fingerprint
    )
    session.add(run)
    await session.commit()
    await session.refresh(run)
    _track_task(_watch(run.id, timeout_minutes=timeout_minutes, retries_left=retries_left, fingerprint=fingerprint))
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


async def _watch(run_id: int, *, timeout_minutes: int, retries_left: int, fingerprint: str | None = None) -> None:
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
                fingerprint=fingerprint,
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
    fingerprint: str | None = None,
) -> None:
    async with sessionmaker() as session:
        if fingerprint is None:
            fingerprint = await compute_fingerprint(session)
        if skip_unchanged:
            last_fp = await _last_success_fingerprint(session)
            if last_fp is not None and last_fp == fingerprint:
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
            session,
            trigger="scheduled",
            triggered_by=None,
            attempt=1,
            timeout_minutes=timeout_minutes,
            retries_left=max_retries,
            fingerprint=fingerprint,
        )


async def _wait_wake(timeout: float) -> None:
    with contextlib.suppress(TimeoutError):
        await asyncio.wait_for(_wake.wait(), timeout=timeout)
    _wake.clear()


async def _step(sessionmaker: async_sessionmaker[AsyncSession], settings: Settings) -> None:
    enabled = False
    interval = 0
    skip_unchanged = True
    timeout_minutes = 10
    max_retries = 0
    in_window = False
    has_running = False
    checked_fp = False
    changed = False
    fingerprint: str | None = None
    last: datetime | None = None
    overdue: datetime | None = None
    next_pub: datetime | None = None
    now = utc_now()

    async with sessionmaker() as session:
        row = await _ensure_settings_row(session, settings)
        site_enabled = row.site_enabled
        if site_enabled:
            enabled = row.schedule_enabled
            interval = row.interval_minutes
            skip_unchanged = row.skip_unchanged
            timeout_minutes = row.build_timeout_minutes
            max_retries = row.max_retries
            in_window = _in_window(now, row)
            last = (await session.execute(select(func.max(SiteBuildRun.started_at)))).scalar_one_or_none()
            overdue, next_pub = await _next_publication(session)
            has_running = await _has_running_build(session)
            # 接口变更会置 dirty 立即触发指纹比对；兜底间隔复查兜底未经过 API 的直接写库。
            if not has_running and (
                _timers.dirty
                or _timers.last_fp_check_at is None
                or (now - _timers.last_fp_check_at).total_seconds() >= _FINGERPRINT_POLL_SECONDS
            ):
                fingerprint = await compute_fingerprint(session)
                last_fp = await _last_success_fingerprint(session)
                changed = last_fp is None or last_fp != fingerprint
                checked_fp = True

    if not site_enabled:
        reset_schedule_state()
        await _wait_wake(30.0)
        return

    if has_running:
        # 已有构建在跑：等待其结束；期间发生的变更会在下一轮按指纹差异补建。
        _state["next_scheduled_at"] = None
        await _wait_wake(5.0)
        return

    # 到期章节/文章解锁不受定时开关/时段限制，也不因「无变化」被跳过；失败按指数退避。
    if overdue is None:
        _timers.overdue_retry_at = None
        _timers.overdue_backoff_seconds = _OVERDUE_INITIAL_BACKOFF_SECONDS
    elif _timers.overdue_retry_at is None:
        _timers.overdue_retry_at = now

    if checked_fp:
        _timers.dirty = False
        _timers.last_fp_check_at = now
        if changed:
            if _timers.change_first_seen is None:
                _timers.change_first_seen = now
        else:
            _timers.change_first_seen = None
            _timers.content_cooldown_until = None

    actionable: list[tuple[datetime, int, str]] = []
    ui_times: list[datetime] = []

    if overdue is not None and _timers.overdue_retry_at is not None:
        actionable.append((_timers.overdue_retry_at, 0, "overdue"))
        ui_times.append(_timers.overdue_retry_at)

    if _timers.change_first_seen is not None:
        content_at = _timers.change_first_seen + timedelta(seconds=_CONTENT_DEBOUNCE_SECONDS)
        if _timers.content_cooldown_until is not None and _timers.content_cooldown_until > content_at:
            content_at = _timers.content_cooldown_until
        actionable.append((content_at, 1, "content"))
        ui_times.append(content_at)

    if enabled:
        periodic_at = (last or now) + timedelta(minutes=interval)
        ui_times.append(periodic_at)
        if in_window:
            actionable.append((periodic_at, 2, "periodic"))

    if next_pub is not None and next_pub > now:
        ui_times.append(next_pub)

    _state["next_scheduled_at"] = min(ui_times) if ui_times else None

    due = sorted((item for item in actionable if item[0] <= now), key=lambda item: item[1])
    if due:
        kind = due[0][2]
        if kind == "overdue":
            _timers.overdue_retry_at = now + timedelta(seconds=_timers.overdue_backoff_seconds)
            _timers.overdue_backoff_seconds = min(_timers.overdue_backoff_seconds * 2, _OVERDUE_MAX_BACKOFF_SECONDS)
            await _trigger_scheduled(
                sessionmaker,
                settings,
                skip_unchanged=False,
                timeout_minutes=timeout_minutes,
                max_retries=max_retries,
                fingerprint=fingerprint,
            )
        elif kind in ("content", "periodic"):
            if kind == "content":
                _timers.content_cooldown_until = now + timedelta(seconds=_CONTENT_COOLDOWN_SECONDS)
            await _trigger_scheduled(
                sessionmaker,
                settings,
                skip_unchanged=skip_unchanged,
                timeout_minutes=timeout_minutes,
                max_retries=max_retries,
                fingerprint=fingerprint,
            )
        # 触发后留出状态落库与 builder 状态翻转的时间，所有路径都有正 sleep 不会空转。
        await _wait_wake(2.0)
        return

    wake_candidates = [item[0] for item in actionable]
    if next_pub is not None and next_pub > now:
        wake_candidates.append(next_pub)
    wake_at = min(wake_candidates) if wake_candidates else None
    sleep_seconds = min((wake_at - now).total_seconds(), 30.0) if wake_at is not None and wake_at > now else 30.0
    await _wait_wake(max(sleep_seconds, 1.0))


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
                await _wait_wake(30.0)
    finally:
        with contextlib.suppress(Exception):
            await conn.execute(text("SELECT pg_advisory_unlock(hashtext(:key))"), {"key": _LOCK_KEY})
        await conn.close()
