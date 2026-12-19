"""公开站浏览统计与仪表盘统计。"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.public import content as public_content
from app.db.models import PageView, Post, Work
from tests.conftest import auth, login


async def test_pageview_records_and_dedupes(client: AsyncClient, db_session: AsyncSession) -> None:
    public_content.reset_view_dedupe()
    post = (await db_session.execute(select(Post).where(Post.slug == "why-astro"))).scalar_one()

    first = await client.post("/api/public/pageviews", json={"target_type": "post", "slug": "why-astro"})
    assert first.status_code == 204
    # 同 IP 同内容 60 秒内只记一次
    again = await client.post("/api/public/pageviews", json={"target_type": "post", "slug": "why-astro"})
    assert again.status_code == 204
    count = (await db_session.execute(select(func.count()).select_from(PageView))).scalar_one()
    assert count == 1
    row = (await db_session.execute(select(PageView))).scalar_one()
    assert (row.target_type, row.target_id, row.slug, row.title, row.path) == ("post", post.id, "why-astro", post.title, "/blog/why-astro/")

    # 未发布（草稿）不存在的内容静默忽略
    draft = await client.post("/api/public/pageviews", json={"target_type": "work", "slug": "inquiry-workflow"})
    missing = await client.post("/api/public/pageviews", json={"target_type": "work", "slug": "does-not-exist"})
    assert draft.status_code == 204 and missing.status_code == 204
    assert (await db_session.execute(select(func.count()).select_from(PageView))).scalar_one() == 1

    bad = await client.post("/api/public/pageviews", json={"target_type": "resume", "slug": "main"})
    assert bad.status_code == 422


async def test_pageview_rate_limit(client: AsyncClient, monkeypatch) -> None:
    from app.core.config import get_settings

    public_content.reset_view_dedupe()
    settings = get_settings()
    monkeypatch.setattr(settings, "rate_limit_per_minute", 2)
    from app.services.rate_limit import reset_limits

    reset_limits()
    assert (await client.post("/api/public/pageviews", json={"target_type": "post", "slug": "why-astro"})).status_code == 204
    assert (await client.post("/api/public/pageviews", json={"target_type": "post", "slug": "api-contract-habits"})).status_code == 204
    assert (await client.post("/api/public/pageviews", json={"target_type": "post", "slug": "freelance-year-one"})).status_code == 429
    reset_limits()


async def test_dashboard_view_stats(client: AsyncClient, db_session: AsyncSession) -> None:
    public_content.reset_view_dedupe()
    work = (await db_session.execute(select(Work).where(Work.slug == "self-serve-publisher"))).scalar_one()
    post = (await db_session.execute(select(Post).where(Post.slug == "why-astro"))).scalar_one()
    now = datetime.now(UTC)
    # 构造：今天 2 条作品浏览，昨天 1 条文章浏览，7 天前之外 1 条不计入近 7 日
    db_session.add_all(
        [
            PageView(
                target_type="work", target_id=work.id, slug=work.slug, title=work.title, path="/works/self-serve-publisher/", created_at=now
            ),
            PageView(
                target_type="work", target_id=work.id, slug=work.slug, title=work.title, path="/works/self-serve-publisher/", created_at=now
            ),
            PageView(
                target_type="post",
                target_id=post.id,
                slug=post.slug,
                title=post.title,
                path="/blog/why-astro/",
                created_at=now - timedelta(days=1),
            ),
            PageView(
                target_type="post",
                target_id=post.id,
                slug=post.slug,
                title=post.title,
                path="/blog/why-astro/",
                created_at=now - timedelta(days=10),
            ),
        ]
    )
    await db_session.flush()

    headers = auth(await login(client))
    res = await client.get("/api/admin/dashboard", headers=headers)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["views"] == {"today": 2, "last_7_days": 3, "total": 4}
    assert body["top_works"] == [{"slug": "self-serve-publisher", "title": work.title, "views": 2}]
    assert body["top_posts"] == [{"slug": "why-astro", "title": post.title, "views": 1}]
    assert len(body["daily_views"]) == 7
    assert sum(d["count"] for d in body["daily_views"]) == 3
    assert body["daily_views"][-1] == {"date": now.date().isoformat(), "count": 2}

    editor = auth(await login(client, "editor@example.com"))
    assert (await client.get("/api/admin/dashboard", headers=editor)).status_code == 200
