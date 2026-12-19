from __future__ import annotations

import pytest
from httpx import AsyncClient

from app.core.rbac import ALL_PERMISSION_CODES
from tests.conftest import auth, login


async def test_login_and_me(client: AsyncClient) -> None:
    token = await login(client)
    me = await client.get("/api/admin/auth/me", headers=auth(token))
    assert me.status_code == 200
    body = me.json()
    assert body["email"] == "admin@example.com"
    assert len(body["permissions"]) == len(ALL_PERMISSION_CODES)
    assert body["roles"][0]["code"] == "admin"


async def test_bad_password_returns_401(client: AsyncClient) -> None:
    response = await client.post("/api/admin/auth/login", json={"email": "admin@example.com", "password": "wrong-password"})
    assert response.status_code == 401
    assert "detail" in response.json()


async def test_disabled_user_cannot_login(client: AsyncClient) -> None:
    response = await client.post("/api/admin/auth/login", json={"email": "assistant@example.com", "password": "dxhub-dev-2026"})
    assert response.status_code == 401


async def test_missing_token_returns_401(client: AsyncClient) -> None:
    response = await client.get("/api/admin/works")
    assert response.status_code == 401


async def test_editor_denied_system_permissions(client: AsyncClient) -> None:
    token = await login(client, "editor@example.com")
    assert (await client.get("/api/admin/works", headers=auth(token))).status_code == 200
    denied = await client.get("/api/admin/users", headers=auth(token))
    assert denied.status_code == 403
    assert "user" in denied.json()["detail"]


async def test_manage_implies_read(client: AsyncClient) -> None:
    token = await login(client)
    response = await client.get("/api/admin/permissions", headers=auth(token))
    assert response.status_code == 200
    assert len(response.json()["items"]) == len(ALL_PERMISSION_CODES)


async def test_password_change(client: AsyncClient) -> None:
    token = await login(client)
    changed = await client.put(
        "/api/admin/auth/password",
        headers=auth(token),
        json={"current_password": "dxhub-dev-2026", "new_password": "new-password-123"},
    )
    assert changed.status_code == 204
    relogin = await client.post("/api/admin/auth/login", json={"email": "admin@example.com", "password": "new-password-123"})
    assert relogin.status_code == 200


@pytest.mark.parametrize("layout", ["sidebar", "topnav"])
async def test_layout_preference_roundtrip(client: AsyncClient, layout: str) -> None:
    token = await login(client)
    missing = await client.get("/api/admin/preferences/layout", headers=auth(token))
    assert missing.status_code == 404
    saved = await client.put("/api/admin/preferences/layout", headers=auth(token), json={"layout": layout})
    assert saved.status_code == 200
    fetched = await client.get("/api/admin/preferences/layout", headers=auth(token))
    assert fetched.json()["layout"] == layout


async def test_user_manager_cannot_escalate_to_system_admin(client: AsyncClient) -> None:
    admin = auth(await login(client))
    roles = (await client.get("/api/admin/roles", headers=admin)).json()["items"]
    admin_role_id = next(r["id"] for r in roles if r["code"] == "admin")
    editor_role_id = next(r["id"] for r in roles if r["code"] == "editor")

    created_role = await client.post("/api/admin/roles", headers=admin, json={"code": "user-manager", "name": "用户管理员"})
    role_id = created_role.json()["id"]
    await client.put(f"/api/admin/roles/{role_id}/permissions", headers=admin, json={"permission_codes": ["user:read", "user:manage"]})
    created_user = await client.post(
        "/api/admin/users",
        headers=admin,
        json={"email": "manager@example.com", "display_name": "用户管理员", "password": "manager-pass-123", "role_ids": [role_id]},
    )
    manager_id = created_user.json()["id"]
    login_res = await client.post("/api/admin/auth/login", json={"email": "manager@example.com", "password": "manager-pass-123"})
    assert login_res.status_code == 200, login_res.text
    manager = auth(login_res.json()["token"])

    # 不能给自己或他人分配系统 admin 角色
    assert (
        await client.patch(f"/api/admin/users/{manager_id}", headers=manager, json={"role_ids": [role_id, admin_role_id]})
    ).status_code == 403
    assert (
        await client.post(
            "/api/admin/users",
            headers=manager,
            json={"email": "evil@example.com", "display_name": "E", "password": "evil-pass-123", "role_ids": [admin_role_id]},
        )
    ).status_code == 403
    # 不能修改或重置系统管理员
    assert (await client.patch("/api/admin/users/1", headers=manager, json={"display_name": "篡改"})).status_code == 403
    assert (await client.put("/api/admin/users/1/password", headers=manager, json={"new_password": "hijacked-pass-123"})).status_code == 403
    # 仍可正常管理普通编辑账号
    assert (await client.patch(f"/api/admin/users/{manager_id}", headers=manager, json={"display_name": "新名字"})).status_code == 200

    # 系统管理员也不能剥离或停用最后一个启用的系统管理员
    assert (await client.patch("/api/admin/users/1", headers=admin, json={"role_ids": [editor_role_id]})).status_code == 409
    assert (await client.patch("/api/admin/users/1", headers=admin, json={"status": "disabled"})).status_code == 409
