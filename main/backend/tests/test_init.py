"""初始化首个管理员：状态、创建、并发与日志。"""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rbac import ALL_PERMISSION_CODES
from app.db.models import AdminUser, OperationLog, UserRole
from tests.conftest import auth


@pytest.fixture
async def fresh(client: AsyncClient, db_session: AsyncSession) -> AsyncClient:
    """清空所有账号与角色关联，模拟全新部署。"""
    await db_session.execute(delete(UserRole))
    await db_session.execute(delete(AdminUser))
    await db_session.flush()
    return client


async def test_init_status_and_create(fresh: AsyncClient) -> None:
    status = await fresh.get("/api/admin/auth/init-status")
    assert status.status_code == 200
    assert status.json() == {"initialized": False}

    created = await fresh.post(
        "/api/admin/auth/init",
        json={"email": "Owner@Example.com", "display_name": "站长", "password": "owner-pass-123"},
    )
    assert created.status_code == 200, created.text
    body = created.json()
    assert body["user"]["email"] == "owner@example.com"
    assert body["user"]["roles"][0]["code"] == "admin"
    assert len(body["user"]["permissions"]) == len(ALL_PERMISSION_CODES)

    me = await fresh.get("/api/admin/auth/me", headers=auth(body["token"]))
    assert me.status_code == 200
    assert me.json()["display_name"] == "站长"

    # 初始化应同时安装参考数据：导航非空、权限码齐全。
    navigation = await fresh.get("/api/admin/navigation", headers=auth(body["token"]))
    assert [n["code"] for n in navigation.json()["items"]]
    permissions = await fresh.get("/api/admin/permissions", headers=auth(body["token"]))
    assert len(permissions.json()["items"]) == len(ALL_PERMISSION_CODES)

    assert (await fresh.get("/api/admin/auth/init-status")).json() == {"initialized": True}


async def test_init_only_once(fresh: AsyncClient) -> None:
    payload = {"email": "first@example.com", "display_name": "第一", "password": "first-pass-123"}
    assert (await fresh.post("/api/admin/auth/init", json=payload)).status_code == 200
    second = await fresh.post("/api/admin/auth/init", json={**payload, "email": "second@example.com"})
    assert second.status_code == 409
    assert second.json()["detail"] == "系统已初始化"


async def test_init_validation(fresh: AsyncClient) -> None:
    weak = await fresh.post("/api/admin/auth/init", json={"email": "a@example.com", "display_name": "A", "password": "short"})
    assert weak.status_code == 422
    bad_email = await fresh.post("/api/admin/auth/init", json={"email": "not-an-email", "display_name": "A", "password": "long-enough"})
    assert bad_email.status_code == 422


async def test_second_init_in_same_session_is_rejected(fresh: AsyncClient) -> None:
    # 真正的并发由 Postgres advisory lock 保证；测试夹具共用单个连接，
    # 这里验证第二次创建会被拒绝（并发脚本见 README 手工验收）。
    first = await fresh.post("/api/admin/auth/init", json={"email": "one@example.com", "display_name": "一", "password": "concurrent-pass"})
    second = await fresh.post(
        "/api/admin/auth/init", json={"email": "two@example.com", "display_name": "二", "password": "concurrent-pass"}
    )
    assert [first.status_code, second.status_code] == [200, 409]


async def test_init_writes_log(fresh: AsyncClient, db_session: AsyncSession) -> None:
    await fresh.post("/api/admin/auth/init", json={"email": "log@example.com", "display_name": "日志", "password": "log-pass-123"})
    actions = (await db_session.execute(select(OperationLog.action).where(OperationLog.action == "auth.init"))).scalars().all()
    assert actions == ["auth.init"]
