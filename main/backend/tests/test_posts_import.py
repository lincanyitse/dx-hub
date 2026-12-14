"""小说章节批量导入与定时解锁排程。"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Category, OperationLog, Post, SiteBuildRun
from app.schemas.content import PostImportItem
from tests.conftest import auth, login


def chapter(filename: str, title: str, body: str = "") -> dict:
    return {
        "path": f"正文/卷一_邻居们都有点不对劲/{filename}",
        "filename": filename,
        "body_md": f"# 第{filename[1:3]}章 {title}\n\n{body or '正文内容。'}\n",
    }


def import_body(items: list[dict], **overrides: object) -> dict:
    payload = {
        "items": items,
        "category_name": "小说",
        "category_slug": "novel",
        "schedule_start": "2026-12-15T08:00:00+08:00",
        "interval_minutes": 1440,
        "status": "published",
        "reschedule": False,
    }
    payload.update(overrides)
    return payload


def test_chapter_meta_parsing() -> None:
    from app.api.v1.content import _chapter_meta

    item = PostImportItem(
        path="正文/卷一_邻居们都有点不对劲/第04章_请耐心等待他正在加载.md",
        filename="第04章_请耐心等待他正在加载.md",
        body_md="# 第04章 请耐心等待，他正在加载\n\n正文。",
    )
    slug, title = _chapter_meta(item, 0)
    assert slug == "v1-c04"
    assert title == "第04章 请耐心等待，他正在加载"

    plain = PostImportItem(filename="chapter.md", body_md="没有标题行")
    slug, title = _chapter_meta(plain, 2)
    assert slug == "chapter-003"
    assert title == "chapter"


async def test_import_creates_scheduled_chapters(client: AsyncClient, db_session: AsyncSession) -> None:
    headers = auth(await login(client))
    items = [chapter(f"第{index:02d}章_测试章节{index}.md", f"测试章节{index}") for index in range(1, 4)]
    res = await client.post("/api/admin/posts/import", headers=headers, json=import_body(items))
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["created"] == 3
    assert body["updated"] == 0
    assert [item["slug"] for item in body["items"]] == ["v1-c01", "v1-c02", "v1-c03"]

    posts = (await db_session.execute(select(Post).where(Post.slug.like("v1-%")).order_by(Post.slug))).scalars().all()
    assert [p.status for p in posts] == ["published"] * 3
    assert len({p.published_at for p in posts}) == 3
    assert posts[0].published_at < posts[1].published_at < posts[2].published_at
    assert posts[0].category_id is not None

    category = (await db_session.execute(select(Category).where(Category.slug == "novel"))).scalar_one()
    assert category.name == "小说"

    log = (
        (await db_session.execute(select(OperationLog).where(OperationLog.action == "post.import").order_by(OperationLog.id.desc())))
        .scalars()
        .first()
    )
    assert log is not None and "3" in log.summary


async def test_import_is_idempotent_and_reschedules(client: AsyncClient, db_session: AsyncSession) -> None:
    headers = auth(await login(client))
    items = [chapter("第01章_开始.md", "开始"), chapter("第02章_继续.md", "继续")]

    first = await client.post("/api/admin/posts/import", headers=headers, json=import_body(items))
    assert first.json()["created"] == 2
    original = {p.slug: p.published_at for p in (await db_session.execute(select(Post).where(Post.slug.like("v1-%")))).scalars()}

    items[0]["body_md"] = "# 第01章 开始\n\n修订后的正文。\n"
    second = await client.post("/api/admin/posts/import", headers=headers, json=import_body(items))
    assert second.status_code == 200, second.text
    assert second.json()["created"] == 0
    assert second.json()["updated"] == 2

    posts = {p.slug: p for p in (await db_session.execute(select(Post).where(Post.slug.like("v1-%")))).scalars()}
    assert posts["v1-c01"].published_at == original["v1-c01"]
    assert "修订后的正文" in (posts["v1-c01"].body_md or "")

    rescheduled = await client.post(
        "/api/admin/posts/import", headers=headers, json=import_body(items, reschedule=True, schedule_start="2027-01-01T00:00:00+08:00")
    )
    assert rescheduled.status_code == 200, rescheduled.text
    posts = {p.slug: p for p in (await db_session.execute(select(Post).where(Post.slug.like("v1-%")))).scalars()}
    assert posts["v1-c01"].published_at > original["v1-c01"]


async def test_import_requires_publish_permission(client: AsyncClient) -> None:
    editor = auth(await login(client, "editor@example.com"))
    items = [chapter("第01章_开始.md", "开始")]
    # editor 拥有 post:publish，可导入 published。
    assert (await client.post("/api/admin/posts/import", headers=editor, json=import_body(items))).status_code == 200
    # 草稿只需要 post:write。
    assert (
        await client.post("/api/admin/posts/import", headers=editor, json=import_body(items, status="draft", reschedule=True))
    ).status_code == 200


async def test_import_rejects_duplicate_chapters(client: AsyncClient) -> None:
    headers = auth(await login(client))
    items = [chapter("第01章_开始.md", "开始"), chapter("第01章_重复.md", "重复")]
    res = await client.post("/api/admin/posts/import", headers=headers, json=import_body(items))
    assert res.status_code == 422, res.text


async def test_scheduled_post_visible_only_after_time(client: AsyncClient) -> None:
    headers = auth(await login(client))
    past = (datetime.now(UTC) - timedelta(minutes=5)).isoformat()
    items = [chapter("第01章_已到点.md", "已到点"), chapter("第02章_未到点.md", "未到点")]
    res = await client.post("/api/admin/posts/import", headers=headers, json=import_body(items, schedule_start=past, interval_minutes=1440))
    assert res.status_code == 200, res.text

    public = await client.get("/api/public/posts", params={"size": 100})
    slugs = [p["slug"] for p in public.json()["items"]]
    assert "v1-c01" in slugs
    assert "v1-c02" not in slugs

    admin = await client.get("/api/admin/posts", headers=headers, params={"status": "scheduled", "size": 100})
    assert any(p["slug"] == "v1-c02" for p in admin.json()["items"])


async def test_next_publication_detects_overdue(client: AsyncClient, db_session: AsyncSession) -> None:
    from app.services.site_builder import _next_publication

    now = datetime.now(UTC)
    db_session.add(
        Post(slug="overdue-chapter", title="到点章节", body_md="正文", status="published", published_at=now - timedelta(minutes=2))
    )
    await db_session.commit()

    overdue, next_at = await _next_publication(db_session)
    assert overdue is not None
    assert next_at is not None and next_at <= now

    db_session.add(SiteBuildRun(started_at=now, finished_at=now, result="success", trigger="scheduled", attempt=1))
    await db_session.commit()
    overdue, next_at = await _next_publication(db_session)
    assert overdue is None
    assert next_at is None
