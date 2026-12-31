"""模板三层管理（模板/栏目/内容关联）与导航关联模板的测试。"""

from __future__ import annotations

from collections.abc import Coroutine
from datetime import timedelta
from typing import Any

from httpx import AsyncClient, Response
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.db.models import AdminUser, PageColumn, PageColumnItem, PageTemplate, Permission, Post, PostSeries, Role, SiteNavItem, Work
from app.services import site_builder
from app.services.serialize import utc_now
from tests.conftest import auth, login


async def _status(coro: Coroutine[Any, Any, Response]) -> int:
    res = await coro
    return res.status_code


async def _json(coro: Coroutine[Any, Any, Response], expected: int = 200) -> Any:
    res = await coro
    assert res.status_code == expected, res.text
    return res.json()


async def _items(coro: Coroutine[Any, Any, Response], expected: int = 200) -> list[dict[str, Any]]:
    return list((await _json(coro, expected))["items"])


async def _user_headers(client: AsyncClient, db_session: AsyncSession, email: str, perms: list[str]) -> dict[str, str]:
    perm_rows = list((await db_session.execute(select(Permission).where(Permission.code.in_(perms)))).scalars().all())
    role = Role(code=f"role-{email.split('@')[0]}", name=email, is_system=False, status="enabled", permissions=perm_rows)
    user = AdminUser(
        email=email,
        display_name=email,
        password_hash=hash_password("test-pass-123456"),
        status="enabled",
        roles=[role],
    )
    db_session.add(user)
    await db_session.commit()
    res = await client.post("/api/admin/auth/login", json={"email": email, "password": "test-pass-123456"})
    assert res.status_code == 200, res.text
    return auth(res.json()["token"])


async def _make_post(
    db_session: AsyncSession,
    slug: str,
    title: str,
    *,
    published: bool = True,
) -> Post:
    p = Post(
        slug=slug,
        title=title,
        body_md="正文摘要内容",
        status="published" if published else "draft",
        published_at=utc_now() - timedelta(hours=1) if published else None,
    )
    db_session.add(p)
    await db_session.commit()
    return p


async def _make_series(db_session: AsyncSession, slug: str, title: str) -> PostSeries:
    s = PostSeries(slug=slug, title=title, summary=f"{title} 简介", status="ongoing", sort_order=10)
    db_session.add(s)
    await db_session.flush()
    db_session.add(
        Post(
            slug=f"{slug}-ch1",
            title=f"{title} 第1章",
            body_md="章节内容",
            status="published",
            published_at=utc_now() - timedelta(hours=2),
            series_id=s.id,
            series_order=1,
        )
    )
    await db_session.commit()
    return s


async def test_default_templates_and_navigation_lazy_init(client: AsyncClient, db_session: AsyncSession) -> None:
    body = await _json(client.get("/api/public/page-layout", params={"page": "home"}))
    assert body["template_code"] == "default-home"
    assert "is_active" not in body
    assert body["url"] == "/"
    assert [s["layout_type"] for s in body["sections"]] == ["hero", "nav_cards"]

    blog = await _json(client.get("/api/public/page-layout", params={"page": "blog"}))
    assert blog["template_code"] == "default-blog"
    assert blog["url"] == "/blog/"
    assert "post_timeline" in [s["layout_type"] for s in blog["sections"]]

    h = auth(await login(client))
    await _items(client.get("/api/admin/page-templates", headers=h))
    await _json(client.get("/api/public/page-layout", params={"page": "home"}))
    assert (await db_session.execute(select(func.count()).select_from(PageTemplate))).scalar_one() == 2

    nav = await _items(client.get("/api/public/navigation"))
    assert [i["label"] for i in nav] == ["作品", "简历", "博客", "联系", "搜索"]
    assert [i["url"] for i in nav] == ["/works/", "/resume/", "/blog/", "/contact/", "/search/"]
    await _items(client.get("/api/public/navigation"))
    assert (await db_session.execute(select(func.count()).select_from(SiteNavItem))).scalar_one() == 5


async def test_template_crud_activate_copy_and_delete_cascade(client: AsyncClient, db_session: AsyncSession) -> None:
    h = auth(await login(client))
    default_tpls = await _items(client.get("/api/admin/page-templates", headers=h))
    default_home = next(t for t in default_tpls if t["page_key"] == "home")
    assert default_home["is_active"] is True

    tpl = await _json(
        client.post("/api/admin/page-templates", headers=h, json={"name": "专题首页", "code": "topic-home", "page_key": "home"}),
        201,
    )
    assert tpl["is_active"] is False
    assert tpl["column_count"] == 0

    assert (
        await _status(
            client.post(
                "/api/admin/page-templates", headers=h, json={"name": "dup", "code": "topic-home", "page_key": "home"}
            )
        )
        == 409
    )

    col = await _json(
        client.post(
            "/api/admin/page-columns",
            headers=h,
            json={"template_id": tpl["id"], "name": "精选列表", "layout_type": "list"},
        ),
        201,
    )
    p1 = await _make_post(db_session, "ct-p1", "文章甲")
    await _items(
        client.post(
            "/api/admin/page-column-items",
            headers=h,
            json={"column_id": col["id"], "target_type": "post", "target_ids": [p1.id]},
        )
    )

    copy_tpl = await _json(
        client.post(
            "/api/admin/page-templates",
            headers=h,
            json={"name": "专题首页副本", "code": "topic-home-copy", "page_key": "home", "copy_from_id": tpl["id"]},
        ),
        201,
    )
    assert copy_tpl["column_count"] == 1
    copy_cols = await _items(client.get("/api/admin/page-columns", headers=h, params={"template_id": copy_tpl["id"]}))
    assert copy_cols[0]["name"] == "精选列表"
    copy_items = await _items(
        client.get("/api/admin/page-column-items", headers=h, params={"column_id": copy_cols[0]["id"]})
    )
    assert [i["target_id"] for i in copy_items] == [p1.id]

    nav = await _json(client.post("/api/admin/site-nav", headers=h, json={"label": "专题入口", "template_id": tpl["id"]}), 201)
    assert nav["url"] == "/pages/topic-home/"

    act = await _json(client.post(f"/api/admin/page-templates/{tpl['id']}/activate", headers=h))
    assert act["is_active"] is True

    tpls_after = await _items(client.get("/api/admin/page-templates", headers=h))
    assert sum(1 for t in tpls_after if t["page_key"] == "home" and t["is_active"]) == 1
    layout = await _json(client.get("/api/public/page-layout", params={"page": "home"}))
    assert layout["template_code"] == "topic-home"
    assert [s["name"] for s in layout["sections"]] == ["精选列表"]
    assert layout["sections"][0]["items"][0]["slug"] == "ct-p1"

    nav_pub = await _items(client.get("/api/public/navigation"))
    assert next(i for i in nav_pub if i["label"] == "专题入口")["url"] == "/"

    by_code = await _json(client.get("/api/public/page-layout", params={"code": "topic-home-copy"}))
    assert by_code["url"] == "/pages/topic-home-copy/"
    assert [i["slug"] for i in by_code["sections"][0]["items"]] == ["ct-p1"]

    assert await _status(client.delete(f"/api/admin/page-templates/{tpl['id']}", headers=h)) == 409

    await _json(client.post(f"/api/admin/page-templates/{default_home['id']}/activate", headers=h))
    assert await _status(client.delete(f"/api/admin/page-templates/{tpl['id']}", headers=h)) == 204
    assert await db_session.get(PageTemplate, tpl["id"]) is None
    assert await db_session.get(PageColumn, col["id"]) is None
    assert await db_session.get(SiteNavItem, nav["id"]) is None
    assert await db_session.get(Post, p1.id) is not None
    assert await _status(client.delete(f"/api/admin/page-templates/{copy_tpl['id']}", headers=h)) == 204


async def test_column_validation_and_order(client: AsyncClient, db_session: AsyncSession) -> None:
    h = auth(await login(client))
    tpls = await _items(client.get("/api/admin/page-templates", headers=h))
    home_tpl = next(t for t in tpls if t["page_key"] == "home")
    blog_tpl = next(t for t in tpls if t["page_key"] == "blog")

    assert (
        await _status(
            client.post(
                "/api/admin/page-columns",
                headers=h,
                json={"template_id": home_tpl["id"], "name": "时间线", "layout_type": "post_timeline"},
            )
        )
        == 422
    )
    assert (
        await _status(
            client.post(
                "/api/admin/page-columns", headers=h, json={"template_id": blog_tpl["id"], "name": "首屏", "layout_type": "hero"}
            )
        )
        == 422
    )
    assert (
        await _status(
            client.post(
                "/api/admin/page-columns", headers=h, json={"template_id": home_tpl["id"], "name": "第二个首屏", "layout_type": "hero"}
            )
        )
        == 422
    )

    c1 = await _json(
        client.post(
            "/api/admin/page-columns", headers=h, json={"template_id": blog_tpl["id"], "name": "栏1", "layout_type": "list"}
        ),
        201,
    )
    c2 = await _json(
        client.post(
            "/api/admin/page-columns", headers=h, json={"template_id": blog_tpl["id"], "name": "栏2", "layout_type": "grid"}
        ),
        201,
    )

    # 通过编辑子栏目设置排序号：输入值直接保存，数字越小越靠前。
    patched_c1 = await _json(client.patch(f"/api/admin/page-columns/{c1['id']}", headers=h, json={"sort_order": 9}))
    assert patched_c1["sort_order"] == 9
    blog_cols_after = await _items(
        client.get("/api/admin/page-columns", headers=h, params={"template_id": blog_tpl["id"]})
    )
    assert blog_cols_after[-1]["id"] == c1["id"]
    patched_c2 = await _json(client.patch(f"/api/admin/page-columns/{c2['id']}", headers=h, json={"sort_order": 0}))
    assert patched_c2["sort_order"] == 0
    blog_cols_after2 = await _items(
        client.get("/api/admin/page-columns", headers=h, params={"template_id": blog_tpl["id"]})
    )
    assert [c["sort_order"] for c in blog_cols_after2] == sorted(c["sort_order"] for c in blog_cols_after2)
    assert blog_cols_after2[-1]["id"] == c1["id"]
    assert await _status(client.patch(f"/api/admin/page-columns/{c1['id']}", headers=h, json={"sort_order": -1})) == 422

    assert (
        await _status(client.patch(f"/api/admin/page-columns/{c1['id']}", headers=h, json={"layout_type": "post_timeline"}))
        == 422
    )
    ok_patch = await _json(
        client.patch(f"/api/admin/page-columns/{c1['id']}", headers=h, json={"layout_type": "grid", "enabled": False})
    )
    assert ok_patch["layout_type"] == "grid"
    assert ok_patch["enabled"] is False


async def test_column_items_strict_type_and_public_filtering(client: AsyncClient, db_session: AsyncSession) -> None:
    h = auth(await login(client))
    tpl = await _json(
        client.post("/api/admin/page-templates", headers=h, json={"name": "过滤测试", "code": "filter-test", "page_key": "home"}),
        201,
    )
    col = await _json(
        client.post(
            "/api/admin/page-columns",
            headers=h,
            json={"template_id": tpl["id"], "name": "混挂列表", "layout_type": "list", "config": {"show_summary": True}},
        ),
        201,
    )
    hero_col = await _json(
        client.post(
            "/api/admin/page-columns",
            headers=h,
            json={"template_id": tpl["id"], "name": "首屏", "layout_type": "hero"},
        ),
        201,
    )

    # 显式使用互不重叠的大主键，确保 w.id 绝不在 posts 表、p.id 绝不在 works 表
    max_post_id = int((await db_session.execute(select(func.coalesce(func.max(Post.id), 0)))).scalar_one())
    max_work_id = int((await db_session.execute(select(func.coalesce(func.max(Work.id), 0)))).scalar_one())
    w = Work(
        id=max_post_id + 100,
        slug="mix-w1",
        title="作品A",
        summary="作品A 简介",
        status="published",
        published_at=utc_now() - timedelta(hours=1),
    )
    db_session.add(w)
    p = Post(
        id=max(max_work_id, w.id) + 100,
        slug="mix-p1",
        title="文章B",
        body_md="正文",
        status="published",
        published_at=utc_now() - timedelta(hours=1),
    )
    db_session.add(p)
    await db_session.commit()
    s = await _make_series(db_session, "mix-s1", "专栏C")

    assert (
        await _status(
            client.post(
                "/api/admin/page-column-items",
                headers=h,
                json={"column_id": hero_col["id"], "target_type": "post", "target_ids": [p.id]},
            )
        )
        == 422
    )
    for tt, bad_id in (("post", w.id), ("work", p.id), ("series", 999999)):
        assert (
            await _status(
                client.post(
                    "/api/admin/page-column-items",
                    headers=h,
                    json={"column_id": col["id"], "target_type": tt, "target_ids": [bad_id]},
                )
            )
            == 422
        )

    items: list[dict[str, Any]] = []
    for tt, ids in (("work", [w.id, w.id]), ("post", [p.id]), ("series", [s.id])):
        items = await _items(
            client.post(
                "/api/admin/page-column-items", headers=h, json={"column_id": col["id"], "target_type": tt, "target_ids": ids}
            )
        )
    assert len(items) == 3
    assert [i["target_type"] for i in items] == ["work", "post", "series"]
    assert [i["sort_order"] for i in items] == [0, 1, 2]
    assert all(i["is_public"] for i in items)

    pub = await _json(client.get("/api/public/page-layout", params={"code": "filter-test"}))
    mix_sec = next(s0 for s0 in pub["sections"] if s0["id"] == col["id"])
    assert [it["target_type"] for it in mix_sec["items"]] == ["work", "post", "series"]
    assert [it["url"] for it in mix_sec["items"]] == [f"/works/{w.slug}/", f"/blog/{p.slug}/", f"/blog/series/{s.slug}/"]
    assert [it["title"] for it in mix_sec["items"]] == ["作品A", "文章B", "专栏C"]

    p_row = await db_session.get(Post, p.id)
    assert p_row is not None
    p_row.status = "draft"
    await db_session.commit()

    admin_items = await _items(client.get("/api/admin/page-column-items", headers=h, params={"column_id": col["id"]}))
    assert len(admin_items) == 3
    assert next(i for i in admin_items if i["target_type"] == "post")["is_public"] is False

    pub2 = await _json(client.get("/api/public/page-layout", params={"code": "filter-test"}))
    mix_sec2 = next(s0 for s0 in pub2["sections"] if s0["id"] == col["id"])
    assert [it["target_type"] for it in mix_sec2["items"]] == ["work", "series"]

    p_row.status = "published"
    p_row.published_at = utc_now() + timedelta(days=5)
    await db_session.commit()
    pub3 = await _json(client.get("/api/public/page-layout", params={"code": "filter-test"}))
    mix_sec3 = next(s0 for s0 in pub3["sections"] if s0["id"] == col["id"])
    assert "post" not in [it["target_type"] for it in mix_sec3["items"]]

    p_row.published_at = utc_now() - timedelta(minutes=5)
    await db_session.commit()
    # 通过编辑内容关联设置排序号：直接保存数字，越小越靠前（并列按 id）。
    await _json(client.patch(f"/api/admin/page-column-items/{items[2]['id']}", headers=h, json={"sort_order": 0}))
    await _json(client.patch(f"/api/admin/page-column-items/{items[0]['id']}", headers=h, json={"sort_order": 1}))
    await _json(client.patch(f"/api/admin/page-column-items/{items[1]['id']}", headers=h, json={"sort_order": 2}))
    reordered = await _items(client.get("/api/admin/page-column-items", headers=h, params={"column_id": col["id"]}))
    assert [i["target_type"] for i in reordered] == ["series", "work", "post"]
    assert [i["sort_order"] for i in reordered] == [0, 1, 2]
    assert await _status(client.patch(f"/api/admin/page-column-items/{items[0]['id']}", headers=h, json={"sort_order": -1})) == 422

    await _json(
        client.patch(f"/api/admin/page-columns/{col['id']}", headers=h, json={"config": {"limit": 1, "show_title": False}})
    )
    pub4 = await _json(client.get("/api/public/page-layout", params={"code": "filter-test"}))
    mix_sec4 = next(s0 for s0 in pub4["sections"] if s0["id"] == col["id"])
    assert len(mix_sec4["items"]) == 1
    assert mix_sec4["items"][0]["target_type"] == "series"
    assert mix_sec4["config"]["show_title"] is False

    await _json(client.patch(f"/api/admin/page-columns/{col['id']}", headers=h, json={"enabled": False}))
    pub5 = await _json(client.get("/api/public/page-layout", params={"code": "filter-test"}))
    assert all(s0["id"] != col["id"] for s0 in pub5["sections"])

    w_row = await db_session.get(Work, w.id)
    assert w_row is not None
    await db_session.delete(w_row)
    await db_session.commit()
    items_after_del = await _items(client.get("/api/admin/page-column-items", headers=h, params={"column_id": col["id"]}))
    assert any(i["missing"] and i["target_type"] == "work" for i in items_after_del)

    rem = await _json(
        client.post(
            "/api/admin/page-column-items/remove",
            headers=h,
            json={"ids": [i["id"] for i in items_after_del if i["target_type"] == "post"]},
        )
    )
    assert rem["removed"] == 1
    assert await db_session.get(Post, p.id) is not None


async def test_navigation_links_to_templates_and_security(client: AsyncClient, db_session: AsyncSession) -> None:
    h = auth(await login(client))
    await _items(client.get("/api/public/navigation"))

    tpl = await _json(
        client.post("/api/admin/page-templates", headers=h, json={"name": "小说专题", "code": "novel-topic", "page_key": "home"}),
        201,
    )

    assert await _status(client.post("/api/admin/site-nav", headers=h, json={"label": "空"})) == 422
    assert (
        await _status(
            client.post("/api/admin/site-nav", headers=h, json={"label": "both", "template_id": tpl["id"], "url": "/works/"})
        )
        == 422
    )
    assert await _status(client.post("/api/admin/site-nav", headers=h, json={"label": "无模板", "template_id": 999999})) == 422

    for bad in ("javascript:alert(1)", "//evil.com", "data:text/html,<script>", "vbscript:msgbox(1)"):
        assert await _status(client.post("/api/admin/site-nav", headers=h, json={"label": "坏链接", "url": bad})) == 422, bad

    assert (
        await _status(
            client.post(
                "/api/admin/page-columns",
                headers=h,
                json={
                    "template_id": tpl["id"],
                    "name": "列表",
                    "layout_type": "list",
                    "config": {"more_url": "javascript:alert(1)"},
                },
            )
        )
        == 422
    )

    nav_item = await _json(
        client.post("/api/admin/site-nav", headers=h, json={"label": "小说专题", "template_id": tpl["id"]}), 201
    )
    assert nav_item["url"] == "/pages/novel-topic/"

    pub_nav = await _items(client.get("/api/public/navigation"))
    assert pub_nav[-1]["label"] == "小说专题" and pub_nav[-1]["url"] == "/pages/novel-topic/"

    await _json(client.patch(f"/api/admin/site-nav/{nav_item['id']}", headers=h, json={"enabled": False}))
    pub_hidden = await _items(client.get("/api/public/navigation"))
    assert all(i["label"] != "小说专题" for i in pub_hidden)
    admin_all = await _items(client.get("/api/admin/site-nav", headers=h))
    assert any(i["label"] == "小说专题" for i in admin_all)

    await _json(client.patch(f"/api/admin/site-nav/{nav_item['id']}", headers=h, json={"enabled": True}))
    await _json(client.post(f"/api/admin/page-templates/{tpl['id']}/activate", headers=h))
    admin_after_act = await _items(client.get("/api/admin/site-nav", headers=h))
    assert next(i for i in admin_after_act if i["id"] == nav_item["id"])["url"] == "/"

    # 通过编辑导航项设置排序号：直接保存数字，越小越靠前（并列按 id）。
    ids = [i["id"] for i in admin_after_act]
    await _json(client.patch(f"/api/admin/site-nav/{ids[0]}", headers=h, json={"sort_order": 99}))
    listed = await _items(client.get("/api/admin/site-nav", headers=h))
    assert listed[-1]["id"] == ids[0]
    assert await _status(client.patch(f"/api/admin/site-nav/{ids[0]}", headers=h, json={"sort_order": -1})) == 422


async def test_permissions_logs_enum_and_fingerprint(client: AsyncClient, db_session: AsyncSession) -> None:
    assert await _status(client.get("/api/admin/page-templates")) == 401
    assert await _status(client.get("/api/admin/page-columns")) == 401
    assert await _status(client.get("/api/admin/page-column-items", params={"column_id": 1})) == 401
    assert await _status(client.get("/api/admin/site-nav")) == 401

    read_h = await _user_headers(client, db_session, "nav-reader@example.com", ["page:read"])
    assert await _status(client.get("/api/admin/page-templates", headers=read_h)) == 200
    assert (
        await _status(
            client.post(
                "/api/admin/page-templates", headers=read_h, json={"name": "无权限", "code": "no-perm", "page_key": "home"}
            )
        )
        == 403
    )

    other_h = await _user_headers(client, db_session, "other-reader@example.com", ["post:read"])
    assert await _status(client.get("/api/admin/site-nav", headers=other_h)) == 403

    assert await _status(client.get("/api/public/page-layout")) == 422
    assert await _status(client.get("/api/public/page-layout", params={"page": "home", "code": "x"})) == 422

    h = auth(await login(client))
    base_fp = await site_builder.compute_fingerprint(db_session)

    tpl = await _json(
        client.post("/api/admin/page-templates", headers=h, json={"name": "指纹模板", "code": "fp-tpl", "page_key": "blog"}),
        201,
    )
    fp1 = await site_builder.compute_fingerprint(db_session)
    assert fp1 != base_fp

    col = await _json(
        client.post(
            "/api/admin/page-columns", headers=h, json={"template_id": tpl["id"], "name": "指纹栏目", "layout_type": "list"}
        ),
        201,
    )
    fp2 = await site_builder.compute_fingerprint(db_session)
    assert fp2 != fp1

    p = await _make_post(db_session, "fp-p1", "指纹文章")
    await _items(
        client.post(
            "/api/admin/page-column-items", headers=h, json={"column_id": col["id"], "target_type": "post", "target_ids": [p.id]}
        )
    )
    fp3 = await site_builder.compute_fingerprint(db_session)
    assert fp3 != fp2

    await _json(client.post("/api/admin/site-nav", headers=h, json={"label": "指纹导航", "template_id": tpl["id"]}), 201)
    fp4 = await site_builder.compute_fingerprint(db_session)
    assert fp4 != fp3

    logs_body = await _json(client.get("/api/admin/logs", headers=h, params={"size": 50}))
    actions = {item["action"] for item in logs_body["items"]}
    assert {"page_modules.update", "column_items.update", "site_nav.update"} <= actions


async def test_template_sort_order(client: AsyncClient, db_session: AsyncSession) -> None:
    h = auth(await login(client))
    defaults = await _items(client.get("/api/admin/page-templates", headers=h))
    # 首页模板组排在博客模板组前；默认模板序号都为 0。
    assert [t["page_key"] for t in defaults] == ["home", "blog"]
    assert [t["sort_order"] for t in defaults] == [0, 0]
    default_home = defaults[0]

    tpl = await _json(
        client.post("/api/admin/page-templates", headers=h, json={"name": "专题首页", "code": "sort-home", "page_key": "home"}),
        201,
    )
    assert tpl["sort_order"] == 1

    # 通过编辑模板设置序号：输入什么就存什么，数字越小越靠前。
    updated = await _json(client.patch(f"/api/admin/page-templates/{tpl['id']}", headers=h, json={"sort_order": 5}))
    assert updated["sort_order"] == 5
    listed = await _items(client.get("/api/admin/page-templates", headers=h))
    assert [t["id"] for t in listed] == [default_home["id"], tpl["id"], defaults[1]["id"]]

    # 改成更小的数字即可排到前面；负数被校验拒绝。
    updated2 = await _json(client.patch(f"/api/admin/page-templates/{tpl['id']}", headers=h, json={"sort_order": 0}))
    assert updated2["sort_order"] == 0
    listed2 = await _items(client.get("/api/admin/page-templates", headers=h))
    assert [t["id"] for t in listed2][:2] == [default_home["id"], tpl["id"]]
    assert await _status(client.patch(f"/api/admin/page-templates/{tpl['id']}", headers=h, json={"sort_order": -1})) == 422

    # 复制模板沿用排序逻辑：新模板排在组内末尾，且复制时内容关联的显示开关一并复制。
    col = await _json(
        client.post(
            "/api/admin/page-columns", headers=h, json={"template_id": tpl["id"], "name": "精选列表", "layout_type": "list"}
        ),
        201,
    )
    p = await _make_post(db_session, "sort-p1", "排序文章")
    items = await _items(
        client.post(
            "/api/admin/page-column-items", headers=h, json={"column_id": col["id"], "target_type": "post", "target_ids": [p.id]}
        )
    )
    assert items[0]["enabled"] is True
    await _json(client.patch(f"/api/admin/page-column-items/{items[0]['id']}", headers=h, json={"enabled": False}))

    copied = await _json(
        client.post(
            "/api/admin/page-templates",
            headers=h,
            json={"name": "专题副本", "code": "sort-home-copy", "page_key": "home", "copy_from_id": tpl["id"]},
        ),
        201,
    )
    assert copied["sort_order"] == 1
    copied_cols = await _items(client.get("/api/admin/page-columns", headers=h, params={"template_id": copied["id"]}))
    copied_items = await _items(
        client.get("/api/admin/page-column-items", headers=h, params={"column_id": copied_cols[0]["id"]})
    )
    assert copied_items[0]["enabled"] is False


async def test_default_template_sort_order_no_collision(client: AsyncClient, db_session: AsyncSession) -> None:
    """已存在 sort_order=0 的模板时，懒初始化默认模板不应产生并列序号。"""
    from app.services import page_layouts

    # 清空模板与栏目，模拟空库直接访问公开站触发 ensure_default_template。
    await db_session.execute(delete(PageColumnItem))
    await db_session.execute(delete(PageColumn))
    await db_session.execute(delete(SiteNavItem))
    await db_session.execute(delete(PageTemplate))
    await db_session.commit()

    home_tpl = await page_layouts.ensure_default_template(db_session, "home")
    assert home_tpl.sort_order == 0
    blog_tpl = await page_layouts.ensure_default_template(db_session, "blog")
    assert blog_tpl.sort_order == 0
    assert home_tpl.id != blog_tpl.id


async def test_column_item_enabled_filters_public_layout(client: AsyncClient, db_session: AsyncSession) -> None:
    h = auth(await login(client))
    tpl = await _json(
        client.post("/api/admin/page-templates", headers=h, json={"name": "开关测试", "code": "toggle-test", "page_key": "home"}),
        201,
    )
    col = await _json(
        client.post(
            "/api/admin/page-columns",
            headers=h,
            json={"template_id": tpl["id"], "name": "列表", "layout_type": "list"},
        ),
        201,
    )
    p = await _make_post(db_session, "toggle-p1", "开关文章")
    s = await _make_series(db_session, "toggle-s1", "开关专栏")
    items = await _items(
        client.post(
            "/api/admin/page-column-items",
            headers=h,
            json={"column_id": col["id"], "target_type": "post", "target_ids": [p.id]},
        )
    )
    items = await _items(
        client.post(
            "/api/admin/page-column-items",
            headers=h,
            json={"column_id": col["id"], "target_type": "series", "target_ids": [s.id]},
        )
    )
    assert all(i["enabled"] for i in items)

    await _json(client.patch(f"/api/admin/page-column-items/{items[0]['id']}", headers=h, json={"enabled": False}))
    admin_items = await _items(client.get("/api/admin/page-column-items", headers=h, params={"column_id": col["id"]}))
    assert next(i for i in admin_items if i["id"] == items[0]["id"])["enabled"] is False

    pub = await _json(client.get("/api/public/page-layout", params={"code": "toggle-test"}))
    section = next(s0 for s0 in pub["sections"] if s0["id"] == col["id"])
    assert [it["target_type"] for it in section["items"]] == ["series"]

    # 全部隐藏时栏目整体不出现在公开站。
    await _json(client.patch(f"/api/admin/page-column-items/{items[1]['id']}", headers=h, json={"enabled": False}))
    pub2 = await _json(client.get("/api/public/page-layout", params={"code": "toggle-test"}))
    assert all(s0["id"] != col["id"] for s0 in pub2["sections"])

    # 重新显示后恢复。
    await _json(client.patch(f"/api/admin/page-column-items/{items[1]['id']}", headers=h, json={"enabled": True}))
    pub3 = await _json(client.get("/api/public/page-layout", params={"code": "toggle-test"}))
    section3 = next(s0 for s0 in pub3["sections"] if s0["id"] == col["id"])
    assert [it["target_type"] for it in section3["items"]] == ["series"]

    assert await _status(client.patch("/api/admin/page-column-items/999999", headers=h, json={"enabled": False})) == 404
