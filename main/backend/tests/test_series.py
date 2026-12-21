"""专栏 / 小说连载：CRUD、章节正序切换、定时未解锁隐藏、导入编号与备份恢复。"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Post, PostSeries
from tests.conftest import auth, login


async def _create_series(client: AsyncClient, headers: dict[str, str], slug: str = "apocalypse", title: str = "末日文") -> dict:
    res = await client.post(
        "/api/admin/series",
        headers=headers,
        json={"slug": slug, "title": title, "summary": "废土求生连载", "status": "ongoing", "sort_order": 1},
    )
    assert res.status_code == 201, res.text
    return res.json()


async def _create_chapter(
    client: AsyncClient,
    headers: dict[str, str],
    slug: str,
    title: str,
    series_id: int | None,
    order: int | None,
    published_at: datetime | None = None,
) -> dict:
    res = await client.post(
        "/api/admin/posts",
        headers=headers,
        json={
            "slug": slug,
            "title": title,
            "category_id": 1,
            "series_id": series_id,
            "series_order": order,
            "status": "published",
            "published_at": (published_at or datetime.now(UTC) - timedelta(days=1)).isoformat(),
            "body_md": f"# {title}\n\n正文",
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


async def test_series_crud_and_permissions(client: AsyncClient, db_session: AsyncSession) -> None:
    admin = auth(await login(client))
    editor = auth(await login(client, "editor@example.com"))

    series = await _create_series(client, editor)
    assert series["post_count"] == 0
    dup = await client.post("/api/admin/series", headers=admin, json={"slug": "apocalypse", "title": "重复"})
    assert dup.status_code == 409

    await _create_chapter(client, admin, "ch-01", "第 1 章", series["id"], 1)
    listed = (await client.get("/api/admin/series", headers=editor)).json()["items"]
    assert listed[0]["post_count"] == 1

    updated = await client.patch(f"/api/admin/series/{series['id']}", headers=editor, json={"status": "completed", "summary": None})
    assert updated.status_code == 200
    assert updated.json()["status"] == "completed" and updated.json()["summary"] is None

    # 删除专栏仅解除文章关联，不删文章。
    assert (await client.delete(f"/api/admin/series/{series['id']}", headers=admin)).status_code == 204
    post = (await db_session.execute(select(Post).where(Post.slug == "ch-01"))).scalar_one()
    assert post.series_id is None and post.series_order is None
    assert (await db_session.execute(select(PostSeries))).scalars().all() == []


async def test_chapters_reading_order_and_scheduled_hidden(client: AsyncClient) -> None:
    admin = auth(await login(client))
    series = await _create_series(client, admin)
    now = datetime.now(UTC)

    # 故意打乱创建时间与章节号：章节 2 先建，章节 1 后建，未编号排最后。
    await _create_chapter(client, admin, "ch-02", "第 2 章", series["id"], 2, now - timedelta(days=3))
    await _create_chapter(client, admin, "ch-01", "第 1 章", series["id"], 1, now - timedelta(days=2))
    await _create_chapter(client, admin, "ch-03", "第 3 章（定时未解锁）", series["id"], 3, now + timedelta(days=3))
    await _create_chapter(client, admin, "ch-extra", "番外（未编号）", series["id"], None, now - timedelta(days=5))

    first = (await client.get("/api/public/posts/ch-01")).json()
    assert first["prev"] is None
    assert first["next"]["slug"] == "ch-02"
    assert [c["slug"] for c in first["chapters"]] == ["ch-01", "ch-02", "ch-extra"]
    assert first["series"]["slug"] == "apocalypse"

    second = (await client.get("/api/public/posts/ch-02")).json()
    assert second["prev"]["slug"] == "ch-01"
    assert second["next"]["slug"] == "ch-extra"

    # 定时未解锁章节不出现在公开目录与专栏中。
    detail = (await client.get("/api/public/series/apocalypse")).json()
    assert [c["slug"] for c in detail["chapters"]] == ["ch-01", "ch-02", "ch-extra"]
    assert detail["latest"]["slug"] == "ch-extra"
    public_series = (await client.get("/api/public/series")).json()["items"]
    assert len(public_series) == 1 and public_series[0]["post_count"] == 3


async def test_import_chapters_into_series_and_backup_restore(client: AsyncClient) -> None:
    admin = auth(await login(client))
    series = await _create_series(client, admin, slug="imported-novel", title="导入小说")
    res = await client.post(
        "/api/admin/posts/import",
        headers=admin,
        json={
            "items": [
                {"filename": "第02章.md", "body_md": "二"},
                {"filename": "第01章.md", "body_md": "一"},
            ],
            "series_id": series["id"],
            "schedule_start": (datetime.now(UTC) - timedelta(days=2)).isoformat(),
            "interval_minutes": 1440,
        },
    )
    assert res.status_code == 200, res.text
    # 导入接口按传入顺序编号；前端会先按章节号排序后传入。
    items = res.json()["items"]
    assert [i["series_order"] for i in items] == [1, 2]
    assert all(i["series"]["slug"] == "imported-novel" for i in items)

    backup = (await client.get("/api/admin/backup", headers=admin)).json()
    assert any(s["slug"] == "imported-novel" for s in backup["data"]["post_series"])
    restored = await client.post("/api/admin/backup/restore", headers=admin, json=backup)
    assert restored.status_code == 200, restored.text
    assert restored.json()["created"]["post_series"] == 0
    assert restored.json()["updated"]["post_series"] >= 1
