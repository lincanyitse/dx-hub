"""测试夹具：会话级嵌入式 PostgreSQL，逐测试回滚。"""

from __future__ import annotations

import asyncio
import os
import sys

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from collections.abc import AsyncIterator, Iterator  # noqa: E402

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from httpx import ASGITransport, AsyncClient  # noqa: E402
from sqlalchemy import select  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.db.models import AdminUser  # noqa: E402
from app.db.session import get_engine, reset_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from tools.devdb import start_embedded  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def embedded_database() -> Iterator[str]:
    server, url = start_embedded()
    os.environ["DATABASE_URL"] = url
    os.environ["APP_ENV"] = "test"
    os.environ["JWT_SECRET"] = "test-secret-key-must-be-32b-long"
    os.environ["RATE_LIMIT_PER_MINUTE"] = "0"
    get_settings.cache_clear()
    reset_engine()
    command.upgrade(Config("alembic.ini"), "head")
    yield url
    reset_engine()
    server.cleanup()


@pytest.fixture
async def db_session(embedded_database: str) -> AsyncIterator[AsyncSession]:
    engine = get_engine(get_settings())
    connection = await engine.connect()
    transaction = await connection.begin()
    session = AsyncSession(bind=connection, expire_on_commit=False)
    try:
        yield session
    finally:
        await session.close()
        await transaction.rollback()
        await connection.close()


@pytest.fixture
async def client(db_session: AsyncSession) -> AsyncIterator[AsyncClient]:
    from app.cli import seed
    from app.services.init import create_admin

    await seed(get_settings())
    # seed 不再创建演示账号；测试统一通过共享创建逻辑建管理员。
    await create_admin(db_session, email="admin@example.com", password="dxhub-dev-2026", display_name="林澈")
    # 部分用例需要受限角色账号。
    from app.core.rbac import EDITOR_PERMISSION_CODES
    from app.core.security import hash_password
    from app.db.models import Role, RolePermission, UserRole

    editor_role = (await db_session.execute(select(Role).where(Role.code == "editor"))).scalar_one()
    for code in EDITOR_PERMISSION_CODES:
        if not (
            await db_session.execute(
                select(RolePermission).where(RolePermission.role_id == editor_role.id, RolePermission.permission_code == code).limit(1)
            )
        ).first():
            db_session.add(RolePermission(role_id=editor_role.id, permission_code=code))
    editor_user = AdminUser(
        email="editor@example.com", display_name="周编辑", password_hash=hash_password("dxhub-dev-2026"), status="enabled"
    )
    db_session.add(editor_user)
    await db_session.flush()
    db_session.add(UserRole(user_id=editor_user.id, role_id=editor_role.id))
    await db_session.flush()
    app = create_app()
    from app.db.session import get_session

    async def override_session() -> AsyncIterator[AsyncSession]:
        yield db_session

    app.dependency_overrides[get_session] = override_session
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as http:
        yield http
    app.dependency_overrides.clear()


async def login(client: AsyncClient, email: str = "admin@example.com") -> str:
    response = await client.post("/api/admin/auth/login", json={"email": email, "password": "dxhub-dev-2026"})
    assert response.status_code == 200, response.text
    return response.json()["token"]


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}
