"""公开站构建器：内容快照指纹、20s 防抖重建与失败退避。"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import timedelta
from typing import cast

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.db.models import Category, Post, PostSeries, PostTag, SiteBuildRun, Tag, Work
from app.services import site_builder
from app.services.serialize import utc_now


@pytest.fixture(autouse=True)
def _clean_schedule_state():
    site_builder.reset_schedule_state()
    try:
        yield
    finally:
        site_builder.reset_schedule_state()


def _session_factory(session: AsyncSession) -> async_sessionmaker[AsyncSession]:
    """把测试内的事务会话包装成 async_sessionmaker 外观，供 _step 复用。"""

    @asynccontextmanager
    async def factory() -> AsyncIterator[AsyncSession]:
        yield session

    return cast("async_sessionmaker[AsyncSession]", factory)


async def _enable_site(session: AsyncSession, *, schedule_enabled: bool = False) -> None:
    row = await site_builder._ensure_settings_row(session, get_settings())
    row.site_enabled = True
    row.schedule_enabled = schedule_enabled
    await session.commit()


def _patch_no_sleep(monkeypatch) -> list[float]:
    sleeps: list[float] = []

    async def fake_wait(timeout: float) -> None:
        sleeps.append(timeout)

    monkeypatch.setattr(site_builder, "_wait_wake", fake_wait)
    return sleeps


async def _write_success_baseline(session: AsyncSession, *, started_at=None) -> None:
    now = started_at or utc_now()
    fp = await site_builder.compute_fingerprint(session)
    session.add(SiteBuildRun(result="success", trigger="manual", attempt=1, started_at=now, finished_at=now, fingerprint=fp))
    await session.commit()


async def test_fingerprint_catches_series_taxonomy_and_deletes(db_session: AsyncSession) -> None:
    await _write_success_baseline(db_session)
    assert await site_builder._has_content_changed(db_session) is False

    # 新增专栏触发变更；再删除回到原基线状态时，快照指纹也应精确回到「无变化」。
    series = PostSeries(slug="fp-series", title="指纹专栏")
    db_session.add(series)
    await db_session.commit()
    assert await site_builder._has_content_changed(db_session) is True

    await db_session.delete(series)
    await db_session.commit()
    assert await site_builder._has_content_changed(db_session) is False

    # 改名与删除已包含在基线里的专栏，均相对基线有变化。
    series2 = PostSeries(slug="fp-series-2", title="专栏二")
    db_session.add(series2)
    await db_session.commit()
    await _write_success_baseline(db_session)

    series2.title = "专栏二改名"
    await db_session.commit()
    assert await site_builder._has_content_changed(db_session) is True

    await _write_success_baseline(db_session)
    await db_session.delete(series2)
    await db_session.commit()
    assert await site_builder._has_content_changed(db_session) is True


async def test_fingerprint_catches_tag_only_change_and_taxonomy_rename(db_session: AsyncSession) -> None:
    post = (
        await db_session.execute(select(Post).where(Post.status == "published", Post.published_at.is_not(None)).limit(1))
    ).scalar_one()
    tag = (await db_session.execute(select(Tag).limit(1))).scalar_one()
    original_updated_at = post.updated_at

    await _write_success_baseline(db_session)
    # 只改标签关联（不触碰 posts 其他列）。
    if any(t.id == tag.id for t in post.tags):
        post.tags = [t for t in post.tags if t.id != tag.id]
    else:
        post.tags = [*post.tags, tag]
    await db_session.commit()
    assert post.updated_at == original_updated_at
    assert await site_builder._has_content_changed(db_session) is True

    # Core 直接写关联表同样能被关联表指纹捕获。
    await _write_success_baseline(db_session)
    await db_session.execute(PostTag.__table__.delete().where(PostTag.post_id == post.id))
    await db_session.commit()
    assert await site_builder._has_content_changed(db_session) is True

    await _write_success_baseline(db_session)
    tag.name = f"{tag.name}-改名"
    await db_session.commit()
    assert await site_builder._has_content_changed(db_session) is True

    await _write_success_baseline(db_session)
    cat = (await db_session.execute(select(Category).limit(1))).scalar_one()
    cat.name = f"{cat.name}-改名"
    await db_session.commit()
    assert await site_builder._has_content_changed(db_session) is True


async def test_fingerprint_ignores_drafts_but_catches_publish_and_delete(db_session: AsyncSession) -> None:
    cat = (await db_session.execute(select(Category).limit(1))).scalar_one()
    await _write_success_baseline(db_session)

    draft = Post(slug="fp-draft", title="草稿", body_md="v1", status="draft", category_id=cat.id)
    db_session.add(draft)
    await db_session.commit()
    assert await site_builder._has_content_changed(db_session) is False

    draft.body_md = "v2"
    await db_session.commit()
    assert await site_builder._has_content_changed(db_session) is False

    draft.status = "published"
    draft.published_at = utc_now()
    await db_session.commit()
    assert await site_builder._has_content_changed(db_session) is True

    await _write_success_baseline(db_session)
    published = (
        await db_session.execute(select(Post).where(Post.status == "published").limit(1))
    ).scalar_one()
    await db_session.delete(published)
    await db_session.commit()
    assert await site_builder._has_content_changed(db_session) is True

    await _write_success_baseline(db_session)
    work = (await db_session.execute(select(Work).limit(1))).scalar_one()
    work.status = "draft"
    await db_session.commit()
    assert await site_builder._has_content_changed(db_session) is True


async def test_step_overdue_backoff_avoids_hot_loop(db_session: AsyncSession, monkeypatch) -> None:
    await _enable_site(db_session)

    cat = (await db_session.execute(select(Category).limit(1))).scalar_one()
    post = Post(
        slug="fp-overdue",
        title="到点章节",
        status="published",
        published_at=utc_now() - timedelta(minutes=5),
        category_id=cat.id,
    )
    db_session.add(post)
    await db_session.commit()

    trigger_calls: list[int] = []

    async def fake_trigger_builder(s) -> bool:
        trigger_calls.append(1)
        return False

    sleeps = _patch_no_sleep(monkeypatch)
    monkeypatch.setattr(site_builder, "_trigger_builder", fake_trigger_builder)

    factory = _session_factory(db_session)
    for _ in range(5):
        await site_builder._step(factory, get_settings())

    assert len(trigger_calls) == 1
    assert site_builder._timers.overdue_retry_at is not None and site_builder._timers.overdue_retry_at > utc_now()
    assert sleeps and all(t > 0 for t in sleeps)


async def test_step_debounces_content_changes(db_session: AsyncSession, monkeypatch) -> None:
    await _enable_site(db_session)

    # 建立覆盖全部历史发布时间的成功基线，使 overdue 为空；再通过新增专栏制造「内容变化」。
    future = utc_now() + timedelta(seconds=1)
    await _write_success_baseline(db_session, started_at=future)
    db_session.add(PostSeries(slug="debounce-series", title="防抖专栏"))
    await db_session.commit()

    triggered: list[dict] = []

    async def fake_trigger_scheduled(sessionmaker, settings, **kwargs) -> None:
        triggered.append(kwargs)

    _patch_no_sleep(monkeypatch)
    monkeypatch.setattr(site_builder, "_trigger_scheduled", fake_trigger_scheduled)

    factory = _session_factory(db_session)
    # 首次发现变化立即调度但不触发，20 秒防抖窗口内重复唤醒也不提前触发。
    await site_builder._step(factory, get_settings())
    await site_builder._step(factory, get_settings())
    assert triggered == []

    # 推进超过 20 秒防抖窗口后触发一次 scheduled 重建；窗口内再次收到变更（置 dirty）时会带上预计算指纹透传给触发器。
    site_builder.notify_content_changed()
    assert site_builder._timers.change_first_seen is not None
    site_builder._timers.change_first_seen = utc_now() - timedelta(seconds=site_builder._CONTENT_DEBOUNCE_SECONDS + 1)
    await site_builder._step(factory, get_settings())
    assert len(triggered) == 1
    assert triggered[0]["skip_unchanged"] is True
    assert isinstance(triggered[0]["fingerprint"], str)


async def test_step_skips_fingerprint_recompute_when_idle(db_session: AsyncSession, monkeypatch) -> None:
    await _enable_site(db_session)
    future = utc_now() + timedelta(seconds=1)
    await _write_success_baseline(db_session, started_at=future)

    calls: list[int] = []
    original = site_builder.compute_fingerprint

    async def counting_fingerprint(session: AsyncSession) -> str:
        calls.append(1)
        return await original(session)

    async def fail_trigger(*args, **kwargs) -> None:
        raise AssertionError("unchanged content must not trigger rebuild")

    monkeypatch.setattr(site_builder, "compute_fingerprint", counting_fingerprint)
    monkeypatch.setattr(site_builder, "_trigger_scheduled", fail_trigger)
    _patch_no_sleep(monkeypatch)

    factory = _session_factory(db_session)
    settings = get_settings()
    await site_builder._step(factory, settings)
    await site_builder._step(factory, settings)
    assert len(calls) == 1  # 未置 dirty 且未超兜底间隔时不重算指纹

    site_builder.notify_content_changed()  # 接口变更置 dirty 后立即重新比对
    await site_builder._step(factory, settings)
    assert len(calls) == 2
    assert not site_builder._timers.dirty


def test_notify_content_changed_wakes_scheduler() -> None:
    site_builder._wake.clear()
    site_builder.notify_content_changed()
    assert site_builder._wake.is_set()
    assert site_builder._timers.dirty
    site_builder._wake.clear()
