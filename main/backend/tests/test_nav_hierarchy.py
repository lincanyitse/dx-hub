"""后台导航「模块 → 分组 → 服务 → 按钮」四层数据模型与层级约束测试。"""

from __future__ import annotations

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.db.models import AdminUser, Permission, Role
from app.schemas.backup import BackupMenu
from tests.conftest import auth, login

EXPECTED = {"module": {"group"}, "group": {"service"}, "service": {"button"}, "button": set()}


def _find(nodes: list[dict], code: str) -> dict | None:
    for n in nodes:
        if n["code"] == code:
            return n
        hit = _find(n.get("children") or [], code)
        if hit is not None:
            return hit
    return None


def _walk(nodes: list[dict], parent_type: str | None = None) -> list[tuple[dict, str | None]]:
    out: list[tuple[dict, str | None]] = []
    for n in nodes:
        out.append((n, parent_type))
        out.extend(_walk(n.get("children") or [], n["menu_type"]))
    return out


def _assert_tree_shape(nodes: list[dict]) -> None:
    assert all(n["menu_type"] == "module" and n["parent_id"] is None for n in nodes)
    for node, ptype in _walk(nodes):
        allowed = EXPECTED[node["menu_type"]]
        child_types = {c["menu_type"] for c in (node.get("children") or [])}
        assert child_types <= allowed, f"{node['code']} ({node['menu_type']}) has invalid children {child_types}"
        if node["menu_type"] == "service":
            assert node["path"], f"service {node['code']} missing path"
            assert ptype == "group"


async def test_standard_three_level_structure(client: AsyncClient) -> None:
    h = auth(await login(client))
    menus = (await client.get("/api/admin/menus", headers=h)).json()["items"]
    _assert_tree_shape(menus)

    assert [m["code"] for m in menus] == ["workbench", "content", "website", "system"]
    flat = _walk(menus)
    groups = [n for n, _ in flat if n["menu_type"] == "group"]
    services = [n for n, _ in flat if n["menu_type"] == "service"]
    buttons = [n for n, _ in flat if n["menu_type"] == "button"]
    assert len(groups) == 9
    assert len(services) == 19
    assert len(buttons) == 39
    assert {n["code"] for n in groups} == {
        "grp-daily",
        "grp-showcase",
        "grp-blog",
        "grp-media",
        "grp-templates",
        "grp-site-ops",
        "grp-rbac",
        "grp-config",
        "grp-audit",
    }
    assert all(m["permission_code"] is None for n, _ in flat if n["menu_type"] in ("module", "group") for m in [n])

    # 模块分组标签抽查
    blog_group = _find(menus, "grp-blog")
    assert blog_group["label"] == "博客"
    assert [c["label"] for c in blog_group["children"]] == ["文章"]


async def test_hierarchy_write_validation(client: AsyncClient, db_session: AsyncSession) -> None:
    h = auth(await login(client))
    menus = (await client.get("/api/admin/menus", headers=h)).json()["items"]

    mod_content = _find(menus, "content")
    grp_blog = _find(menus, "grp-blog")
    svc_blog = _find(menus, "blog")
    assert mod_content and grp_blog and svc_blog

    bad_payloads = [
        {"code": "bad-g1", "menu_type": "group", "label": "错组", "parent_id": grp_blog["id"]},
        {"code": "bad-s1", "menu_type": "service", "label": "错服", "path": "x.html", "parent_id": mod_content["id"]},
        {"code": "bad-s2", "menu_type": "service", "label": "无路径", "path": "", "parent_id": grp_blog["id"]},
        {"code": "bad-m1", "menu_type": "module", "label": "错模块", "parent_id": mod_content["id"]},
        {"code": "bad-b1", "menu_type": "button", "label": "错钮", "parent_id": grp_blog["id"]},
        {"code": "bad-g2", "menu_type": "group", "label": "无父组"},
    ]
    for payload in bad_payloads:
        r = await client.post("/api/admin/menus", headers=h, json=payload)
        assert r.status_code == 422, (payload, r.status_code, r.text)

    # 有子服务的分组不可改成 service；服务下已有按钮不可改成 group
    r1 = await client.patch(f"/api/admin/menus/{grp_blog['id']}", headers=h, json={"menu_type": "service", "path": "x.html"})
    assert r1.status_code == 422, r1.text
    r2 = await client.patch(f"/api/admin/menus/{svc_blog['id']}", headers=h, json={"menu_type": "group"})
    assert r2.status_code == 422, r2.text

    # 非服务类型的 path 强制清空（按钮改标签同时传 path 忽略）
    blog_create = _find(menus, "blog-create")
    r3 = await client.patch(f"/api/admin/menus/{blog_create['id']}", headers=h, json={"path": "evil.html"})
    assert r3.status_code == 200 and r3.json()["path"] is None

    # 隐藏某分组下全部服务后该分组从导航隐藏
    series_col_svc = _find(menus, "media")  # 多媒体分组只有 media 一个服务
    grp_media = _find(menus, "grp-media")
    patched = await client.patch(f"/api/admin/menus/{series_col_svc['id']}", headers=h, json={"hidden": True})
    assert patched.status_code == 200
    try:
        nav = (await client.get("/api/admin/navigation", headers=h)).json()["items"]
        assert _find(nav, "media") is None
        assert _find(nav, "grp-media") is None
        # 模块「内容」仍在（还有其他分组）
        assert _find(nav, "content") is not None
        _assert_tree_shape([m for m in nav if m["code"] == "content"])
    finally:
        await client.patch(f"/api/admin/menus/{series_col_svc['id']}", headers=h, json={"hidden": False})

    # permission_code 显式清空支持
    r4 = await client.patch(f"/api/admin/menus/{grp_media['id']}", headers=h, json={"permission_code": None})
    assert r4.status_code == 200 and r4.json()["permission_code"] is None


async def test_navigation_empty_groups_hidden_by_permissions(client: AsyncClient, db_session: AsyncSession) -> None:
    # 只给 post:read 的用户：内容模块下只有「博客」分组可见，个人展示/多媒体因无权限整体隐藏
    perm = (await db_session.execute(select(Permission).where(Permission.code == "post:read"))).scalar_one()
    role = Role(code="post-only-role", name="仅文章读取", is_system=False, status="enabled", permissions=[perm])
    user = AdminUser(
        email="postonly@example.com",
        display_name="仅文章",
        password_hash=hash_password("test-pass-123456"),
        status="enabled",
        roles=[role],
    )
    db_session.add(user)
    await db_session.commit()

    res = await client.post("/api/admin/auth/login", json={"email": "postonly@example.com", "password": "test-pass-123456"})
    h = auth(res.json()["token"])
    nav = (await client.get("/api/admin/navigation", headers=h)).json()["items"]
    _assert_tree_shape(nav)

    assert [m["code"] for m in nav] == ["workbench", "content"]  # 公开站/系统模块无可见服务被整体隐藏
    workbench = nav[0]
    assert [g["code"] for g in workbench["children"]] == ["grp-daily"]
    assert [s["code"] for s in workbench["children"][0]["children"]] == ["dashboard-view"]  # inquiry-list 需 inquiry:read 被过滤

    content_mod = nav[1]
    assert [g["code"] for g in content_mod["children"]] == ["grp-blog"]
    blog_svc = content_mod["children"][0]["children"][0]
    assert blog_svc["code"] == "blog"
    # blog 的按钮权限点若用户无 post:write 则全部不返回
    assert all(c["menu_type"] == "button" for c in blog_svc["children"])


def test_legacy_backup_menu_type_normalized() -> None:
    cases = [
        ({"code": "old-top", "parent": None, "menu_type": "directory", "label": "旧目录"}, "module"),
        ({"code": "old-dir", "parent": "old-top", "menu_type": "directory", "label": "旧子目录"}, "group"),
        ({"code": "old-menu", "parent": "old-dir", "menu_type": "menu", "label": "旧页面", "path": "works.html"}, "service"),
        ({"code": "old-btn", "parent": "old-menu", "menu_type": "button", "label": "旧按钮"}, "button"),
        ({"code": "new-mod", "parent": None, "menu_type": "module", "label": "新模块"}, "module"),
    ]
    for payload, expected in cases:
        parsed = BackupMenu.model_validate(payload)
        assert parsed.menu_type.value == expected, (payload, parsed.menu_type)
