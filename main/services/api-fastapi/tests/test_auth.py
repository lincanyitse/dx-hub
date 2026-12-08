from __future__ import annotations

import pytest
from httpx import AsyncClient

from app.api.v1.admin.auth import _attempts
from app.core.cookies import REFRESH_COOKIE, REFRESH_PATH
from app.services.auth import create_admin


@pytest.fixture(autouse=True)
def clear_limits() -> None:
    _attempts.clear()


async def test_login_refresh_logout_and_password(client: AsyncClient, db_session) -> None:
    await create_admin(db_session, "owner@example.com", "correct-password")
    login = await client.post(
        "/api/v1/admin/auth/login",
        json={"email": "owner@example.com", "password": "correct-password"},
    )
    assert login.status_code == 200
    body = login.json()
    assert body["tokenType"] == "bearer"
    assert body["accessToken"]
    cookie = login.headers.get("set-cookie", "")
    assert f"Path={REFRESH_PATH}" in cookie
    refresh = login.cookies[REFRESH_COOKIE]

    me = await client.get(
        "/api/v1/admin/auth/me",
        headers={"Authorization": f"Bearer {body['accessToken']}"},
    )
    assert me.status_code == 200
    assert me.json()["email"] == "owner@example.com"

    refreshed = await client.post("/api/v1/admin/auth/refresh", cookies={REFRESH_COOKIE: refresh})
    assert refreshed.status_code == 200
    new_refresh = refreshed.cookies[REFRESH_COOKIE]
    reused = await client.post("/api/v1/admin/auth/refresh", cookies={REFRESH_COOKIE: refresh})
    assert reused.status_code == 401
    family_dead = await client.post("/api/v1/admin/auth/refresh", cookies={REFRESH_COOKIE: new_refresh})
    assert family_dead.status_code == 401

    login_again = await client.post(
        "/api/v1/admin/auth/login",
        json={"email": "owner@example.com", "password": "correct-password"},
    )
    access = login_again.json()["accessToken"]
    current = login_again.cookies[REFRESH_COOKIE]
    other = await client.post(
        "/api/v1/admin/auth/login",
        json={"email": "owner@example.com", "password": "correct-password"},
    )
    other_refresh = other.cookies[REFRESH_COOKIE]
    changed = await client.post(
        "/api/v1/admin/auth/password",
        headers={"Authorization": f"Bearer {access}"},
        cookies={REFRESH_COOKIE: current},
        json={"currentPassword": "correct-password", "newPassword": "new-password-1"},
    )
    assert changed.status_code == 204
    still = await client.get("/api/v1/admin/auth/me", headers={"Authorization": f"Bearer {access}"})
    assert still.status_code == 200
    assert (await client.post("/api/v1/admin/auth/refresh", cookies={REFRESH_COOKIE: other_refresh})).status_code == 401
    assert (await client.post("/api/v1/admin/auth/refresh", cookies={REFRESH_COOKIE: current})).status_code == 200

    logged_out = await client.post("/api/v1/admin/auth/logout", cookies={REFRESH_COOKIE: current})
    assert logged_out.status_code == 204
    assert f"Path={REFRESH_PATH}" in logged_out.headers.get("set-cookie", "")


async def test_login_failure_and_missing_token(client: AsyncClient, db_session) -> None:
    await create_admin(db_session, "other@example.com", "correct-password")
    bad = await client.post(
        "/api/v1/admin/auth/login",
        json={"email": "other@example.com", "password": "wrong-password"},
    )
    assert bad.status_code == 401
    assert bad.json()["code"] == "auth_invalid_credentials"
    missing = await client.get("/api/v1/admin/auth/me")
    assert missing.status_code == 401
