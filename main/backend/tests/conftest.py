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
from sqlalchemy.ext.asyncio import AsyncSession  # noqa: E402

from app.core.config import get_settings  # noqa: E402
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
    del embedded_database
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
async def seeded(db_session: AsyncSession) -> AsyncSession:
    from app.cli import seed

    await seed(get_settings())
    return db_session


@pytest.fixture
async def client(seeded: AsyncSession) -> AsyncIterator[AsyncClient]:
    app = create_app()
    from app.db.session import get_session

    async def override_session() -> AsyncIterator[AsyncSession]:
        yield seeded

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
