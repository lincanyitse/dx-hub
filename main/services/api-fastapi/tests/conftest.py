"""测试数据库：会话级嵌入式 PostgreSQL，每个测试事务回滚。"""

from __future__ import annotations

import asyncio
import os
import sys

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
from collections.abc import Iterator

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from tools.devdb import start_embedded

from app.core.config import get_settings
from app.db.session import get_engine, get_session, reset_engine


@pytest.fixture(scope="session", autouse=True)
def embedded_database() -> Iterator[str]:
    server, url = start_embedded()
    os.environ["DATABASE_URL"] = url
    os.environ["APP_ENV"] = "test"
    os.environ["JWT_SECRET"] = "test-secret-key-must-be-32b-long"
    get_settings.cache_clear()
    reset_engine()
    command.upgrade(Config("alembic.ini"), "head")
    yield url
    reset_engine()
    server.cleanup()


@pytest.fixture
async def db_session(embedded_database: str) -> Iterator[AsyncSession]:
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
def session_factory(db_session: AsyncSession) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(
        bind=db_session.bind,
        expire_on_commit=False,
        join_transaction_mode="create_savepoint",
    )


@pytest.fixture
async def client(embedded_database: str, session_factory: async_sessionmaker[AsyncSession]):
    del embedded_database
    from httpx import ASGITransport, AsyncClient

    from app.main import create_app

    app = create_app()

    async def override_session():
        async with session_factory() as session:
            yield session

    app.dependency_overrides[get_session] = override_session
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as http:
        yield http


@pytest.fixture
async def database_ready(embedded_database: str) -> None:
    del embedded_database
    async with get_engine(get_settings()).connect() as connection:
        await connection.execute(text("SELECT 1"))
