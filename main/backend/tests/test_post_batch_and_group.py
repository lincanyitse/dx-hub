"""文章按专栏一对多批量关联、章节顺序与导入起始序号。"""

from __future__ import annotations

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Category, Post
from tests.conftest import auth, login


async def _create_series(client: AsyncClient, h: dict[str, str], slug: str, title: str) -> dict:
    res = await client.post("/api/admin/series", headers=h, json={"slug": slug, "title": title, "status": "ongoing", "sort_order": 0})
    assert res.status_code == 201, res.text
    return res.json()


async def test_list_posts_ungrouped_and_chapter_order(client: AsyncClient, db_session: AsyncSession) -> None:
    h = auth(await login(client))
    s = await _create_series(client, h, "group-order", "顺序测试")
    cat = (await db_session.execute(select(Category).limit(1))).scalar_one()

    # 打乱序号与发布时间创建章节
    for slug, order in (("go-03", 3), ("go-01", 1), ("go-02", 2)):
        res = await client.post(
            "/api/admin/posts",
            headers=h,
            json={
                "slug": slug,
                "title": f"章节 {order}",
                "series_id": s["id"],
                "series_order": order,
                "category_id": cat.id,
                "status": "draft",
            },
        )
        assert res.status_code == 201, res.text
    # 显式 series_order=null 的未编号番外
    res = await client.post(
        "/api/admin/posts",
        headers=h,
        json={"slug": "go-extra", "title": "番外", "series_id": s["id"], "series_order": None, "category_id": cat.id, "status": "draft"},
    )
    assert res.status_code == 201

    res = await client.get("/api/admin/posts", headers=h, params={"series": s["slug"], "order": "chapter", "size": 50})
    assert res.status_code == 200, res.text
    items = res.json()["items"]
    assert [p["slug"] for p in items] == ["go-01", "go-02", "go-03", "go-extra"]
    assert [p["series_order"] for p in items[:3]] == [1, 2, 3]
    assert items[-1]["series_order"] is None

    res = await client.get("/api/admin/posts", headers=h, params={"ungrouped": "true", "size": 100})
    assert res.status_code == 200
    ungrouped_slugs = {p["slug"] for p in res.json()["items"]}
    assert all(p["series_id"] is None for p in res.json()["items"])
    assert not ({"go-01", "go-02", "go-03", "go-extra"} & ungrouped_slugs)

    # 传 series_id 且省略 series_order → 自动排到专栏末尾（max+1=4）
    res = await client.post(
        "/api/admin/posts",
        headers=h,
        json={"slug": "go-auto", "title": "自动序号", "series_id": s["id"], "category_id": cat.id, "status": "draft"},
    )
    assert res.status_code == 201, res.text
    assert res.json()["series_order"] == 4


async def test_batch_update_link_unlink_and_reorder(client: AsyncClient, db_session: AsyncSession) -> None:
    h = auth(await login(client))
    s = await _create_series(client, h, "batch-novel", "批量小说")
    s2 = await _create_series(client, h, "batch-novel-2", "第二部小说")

    ungrouped = (await client.get("/api/admin/posts", headers=h, params={"ungrouped": "true", "size": 100})).json()["items"]
    assert len(ungrouped) >= 3
    chosen = ungrouped[:3]
    original_published_at = {p["id"]: p["published_at"] for p in chosen}
    ids = [p["id"] for p in chosen]

    # 批量归入专栏：不传 series_order → 自动编号 1..N，保留发布时间
    res = await client.post(
        "/api/admin/posts/batch-update",
        headers=h,
        json={"items": [{"id": i, "series_id": s["id"]} for i in ids]},
    )
    assert res.status_code == 200, res.text
    assert res.json()["updated"] == 3
    assert [it["series_order"] for it in res.json()["items"]] == [1, 2, 3]
    for it in res.json()["items"]:
        assert it["published_at"] == original_published_at[it["id"]]

    # 再追加一篇到同一专栏 → 自动编号 4
    extra = ungrouped[3]
    res = await client.post("/api/admin/posts/batch-update", headers=h, json={"items": [{"id": extra["id"], "series_id": s["id"]}]})
    assert res.json()["items"][0]["series_order"] == 4

    # 只改序号（未传 series_id）→ 专栏不变，章节顺序重排
    new_order_items = [{"id": i, "series_order": order} for i, order in zip(reversed(ids), [1, 2, 3], strict=True)]
    res = await client.post("/api/admin/posts/batch-update", headers=h, json={"items": new_order_items})
    assert res.status_code == 200
    assert all(it["series_id"] == s["id"] for it in res.json()["items"])

    listed = (await client.get("/api/admin/posts", headers=h, params={"series": s["slug"], "order": "chapter", "size": 50})).json()["items"]
    first_three_ids = [p["id"] for p in listed[:3]]
    assert first_three_ids == list(reversed(ids))

    # 批量移动其中两篇到另一个专栏（自动追加）
    res = await client.post(
        "/api/admin/posts/batch-update",
        headers=h,
        json={"items": [{"id": ids[0], "series_id": s2["id"]}, {"id": ids[1], "series_id": s2["id"]}]},
    )
    assert [it["series_order"] for it in res.json()["items"]] == [1, 2]

    # 批量解除关联 → series_id 与 series_order 均清空，文章不删除
    res = await client.post(
        "/api/admin/posts/batch-update",
        headers=h,
        json={"items": [{"id": ids[0], "series_id": None}, {"id": ids[1], "series_id": None}]},
    )
    for it in res.json()["items"]:
        assert it["series_id"] is None and it["series_order"] is None
    assert (await db_session.execute(select(Post).where(Post.id.in_(ids)))).scalars().all() != []

    # 异常分支：不存在文章 404、不存在专栏 422、重复 id 去重不报错
    not_found = await client.post("/api/admin/posts/batch-update", headers=h, json={"items": [{"id": 999999, "series_id": None}]})
    assert not_found.status_code == 404
    assert (
        await client.post("/api/admin/posts/batch-update", headers=h, json={"items": [{"id": ids[0], "series_id": 999999}]})
    ).status_code == 422
    res = await client.post(
        "/api/admin/posts/batch-update",
        headers=h,
        json={"items": [{"id": ids[0], "series_order": 9}, {"id": ids[0], "series_order": 10}]},
    )
    assert res.status_code == 200 and res.json()["updated"] == 1


async def test_import_start_order_append(client: AsyncClient, db_session: AsyncSession) -> None:
    h = auth(await login(client))
    s = await _create_series(client, h, "import-append", "追加专栏")

    def ch(num: int, name: str) -> dict:
        return {"path": f"第{num:02d}章_{name}.md", "filename": f"第{num:02d}章_{name}.md", "body_md": f"# 第{num:02d}章 {name}\n\n正文"}

    items = [ch(1, "A"), ch(2, "B")]
    res = await client.post(
        "/api/admin/posts/import",
        headers=h,
        json={
            "items": items,
            "schedule_start": "2026-12-20T00:00:00Z",
            "interval_minutes": 60,
            "status": "draft",
            "series_id": s["id"],
        },
    )
    assert res.status_code == 200, res.text
    assert [p["series_order"] for p in res.json()["items"]] == [1, 2]

    # 第二批追加（默认从 start_order 起编）
    items2 = [ch(3, "C"), ch(4, "D")]
    res = await client.post(
        "/api/admin/posts/import",
        headers=h,
        json={
            "items": items2,
            "schedule_start": "2026-12-20T00:00:00Z",
            "status": "draft",
            "series_id": s["id"],
            "start_order": 3,
        },
    )
    assert res.status_code == 200
    assert [p["series_order"] for p in res.json()["items"]] == [3, 4]
