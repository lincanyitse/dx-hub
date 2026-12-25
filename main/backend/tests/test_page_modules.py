"""页面模块模板：懒初始化默认模板、整页保存、开关/顺序与权限/指纹联动。"""

from __future__ import annotations

from datetime import UTC, datetime

from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.db.models import AdminUser, PageModule, Permission, Role, SiteBuildRun
from app.services import site_builder
from tests.conftest import auth, login


async def _restricted_user(client: AsyncClient, db_session: AsyncSession) -> dict[str, str]:
    perm = (await db_session.execute(select(Permission).where(Permission.code == "post:read"))).scalar_one()
    role = Role(code="template-viewer", name="模板只读测试角色", is_system=False, status="enabled", permissions=[perm])
    user = AdminUser(
        email="no-page-perm@example.com",
        display_name="无模板权限",
        password_hash=hash_password("test-pass-123456"),
        status="enabled",
        roles=[role],
    )
    db_session.add(user)
    await db_session.commit()
    res = await client.post("/api/admin/auth/login", json={"email": "no-page-perm@example.com", "password": "test-pass-123456"})
    assert res.status_code == 200, res.text
    return auth(res.json()["token"])


async def test_default_templates_lazy_init_and_idempotent(client: AsyncClient, db_session: AsyncSession) -> None:
    r1 = await client.get("/api/public/page-modules", params={"page": "home"})
    assert r1.status_code == 200, r1.text
    assert [m["module_type"] for m in r1.json()["items"]] == ["hero", "nav_cards"]
    # 公开返回不包含 enabled 字段，不含任何禁用模块
    assert "enabled" not in r1.json()["items"][0]

    rb = await client.get("/api/public/page-modules", params={"page": "blog"})
    assert [m["module_type"] for m in rb.json()["items"]] == ["series_list", "post_timeline"]

    # 懒初始化幂等
    await client.get("/api/public/page-modules", params={"page": "home"})
    await client.get("/api/public/page-modules", params={"page": "blog"})
    count = (await db_session.execute(select(func.count()).select_from(PageModule))).scalar_one()
    assert count == 4


async def test_save_modules_order_visibility_and_validation(client: AsyncClient, db_session: AsyncSession) -> None:
    h = auth(await login(client))
    # 确保默认模板已初始化
    await client.get("/api/public/page-modules", params={"page": "home"})

    series1 = (await client.post("/api/admin/series", headers=h, json={"slug": "pm-s1", "title": "小说一"})).json()
    series2 = (await client.post("/api/admin/series", headers=h, json={"slug": "pm-s2", "title": "小说二"})).json()

    works = (await client.get("/api/admin/works", headers=h, params={"size": 5})).json()["items"]
    work_slugs = [w["slug"] for w in works[:2]]

    payload = {
        "page": "home",
        "items": [
            {
                "module_type": "series_chapters",
                "title": "小说一最新连载",
                "enabled": True,
                "config": {"series_id": series1["id"], "mode": "asc", "limit": 5, "show_intro": False},
            },
            {"module_type": "nav_cards", "title": None, "enabled": False, "config": {}},
            {
                "module_type": "series_chapters",
                "title": "",
                "enabled": True,
                "config": {"series_id": series2["id"], "mode": "latest", "limit": 4},
            },
            {
                "module_type": "work_list",
                "title": "精选作品区",
                "enabled": True,
                "config": {"source": "selected", "work_slugs": work_slugs},
            },
        ],
    }
    res = await client.put("/api/admin/page-modules", headers=h, json=payload)
    assert res.status_code == 200, res.text
    admin_items = res.json()["items"]
    assert len(admin_items) == 4
    assert [m["sort_order"] for m in admin_items] == [0, 1, 2, 3]
    assert admin_items[1]["enabled"] is False  # nav_cards 关闭但后台可见

    pub = (await client.get("/api/public/page-modules", params={"page": "home"})).json()["items"]
    assert [m["module_type"] for m in pub] == ["series_chapters", "series_chapters", "work_list"]
    assert pub[0]["title"] == "小说一最新连载"
    assert pub[0]["config"]["mode"] == "asc" and pub[0]["config"]["limit"] == 5
    assert pub[1]["config"]["series_id"] == series2["id"]
    assert pub[2]["config"]["work_slugs"] == work_slugs

    # 参数校验 422
    bad_payloads = [
        {"page": "home", "items": [{"module_type": "post_timeline", "config": {}}]},
        {"page": "blog", "items": [{"module_type": "hero", "config": {}}]},
        {"page": "home", "items": [{"module_type": "hero", "config": {}}, {"module_type": "hero", "config": {}}]},
        {"page": "home", "items": [{"module_type": "series_chapters", "config": {}}]},
        {"page": "home", "items": [{"module_type": "series_chapters", "config": {"series_id": 999999}}]},
        {"page": "home", "items": [{"module_type": "post_list", "config": {"source": "category"}}]},
        {"page": "about", "items": [{"module_type": "work_list", "config": {}}]},
    ]
    for bp in bad_payloads:
        bad = await client.put("/api/admin/page-modules", headers=h, json=bp)
        assert bad.status_code == 422, (bp, bad.text)


async def test_page_modules_permissions_and_fingerprint_linkage(client: AsyncClient, db_session: AsyncSession) -> None:
    # 无权限未登录
    assert (await client.get("/api/admin/page-modules", params={"page": "home"})).status_code == 401
    assert (await client.put("/api/admin/page-modules", json={"page": "home", "items": []})).status_code == 401

    limited_h = await _restricted_user(client, db_session)
    assert (await client.get("/api/admin/page-modules", headers=limited_h, params={"page": "home"})).status_code == 403
    assert (
        await client.put("/api/admin/page-modules", headers=limited_h, json={"page": "home", "items": []})
    ).status_code == 403

    # 有权限用户：模板变更进入快照指纹，自动重建能感知
    h = auth(await login(client))
    await client.get("/api/public/page-modules", params={"page": "home"})
    now = datetime.now(UTC)
    fp = await site_builder.compute_fingerprint(db_session)
    db_session.add(SiteBuildRun(result="success", trigger="manual", attempt=1, started_at=now, finished_at=now, fingerprint=fp))
    await db_session.commit()
    assert await site_builder._has_content_changed(db_session) is False

    save = await client.put(
        "/api/admin/page-modules",
        headers=h,
        json={"page": "home", "items": [{"module_type": "hero", "title": "改过标题", "enabled": True, "config": {}}]},
    )
    assert save.status_code == 200, save.text
    assert await site_builder._has_content_changed(db_session) is True
