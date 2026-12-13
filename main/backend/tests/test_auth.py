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
