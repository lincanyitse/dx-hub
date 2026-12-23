"""测试夹具：会话级嵌入式 PostgreSQL，逐测试回滚。"""

from __future__ import annotations

import asyncio
import os
import sys

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from collections.abc import AsyncIterator, Iterator  # noqa: E402
from typing import Any  # noqa: E402

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from botocore.exceptions import ClientError  # noqa: E402
from httpx import ASGITransport, AsyncClient  # noqa: E402
from sqlalchemy.ext.asyncio import AsyncSession  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.db.session import get_engine, reset_engine  # noqa: E402
from app.main import create_app  # noqa: E402
from tools.devdb import start_embedded  # noqa: E402

PNG = b"\x89PNG\r\n\x1a\nfake-image"
PDF = b"%PDF-1.4 fake-pdf"


class FakeS3Client:
    def __init__(self) -> None:
        self.objects: dict[tuple[str, str], tuple[bytes, str | None]] = {}
        self.deleted: list[tuple[str, str]] = []

    def put_object(self, *, Bucket: str, Key: str, Body: bytes, ContentType: str | None = None) -> None:
        self.objects[(Bucket, Key)] = (Body, ContentType)

    def get_object(self, *, Bucket: str, Key: str) -> dict[str, Any]:
        if (Bucket, Key) not in self.objects:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        body, _ = self.objects[(Bucket, Key)]

        class _Stream:
            def read(self) -> bytes:
                return body

        return {"Body": _Stream()}

    def head_object(self, *, Bucket: str, Key: str) -> None:
        if (Bucket, Key) not in self.objects:
            raise ClientError({"Error": {"Code": "404"}}, "HeadObject")

    def delete_object(self, *, Bucket: str, Key: str) -> None:
        self.objects.pop((Bucket, Key), None)
        self.deleted.append((Bucket, Key))

    def generate_presigned_url(self, operation: str, *, Params: dict[str, str], ExpiresIn: int) -> str:
        return f"https://s3.fake/{Params['Bucket']}/{Params['Key']}?X-Amz-Expires={ExpiresIn}&X-Amz-Signature=fakesig"


@pytest.fixture
def fake_s3_client(monkeypatch: pytest.MonkeyPatch) -> FakeS3Client:
    s3 = FakeS3Client()
    monkeypatch.setattr("app.services.storage.boto3.client", lambda *args, **kwargs: s3)
    return s3


@pytest.fixture(scope="session", autouse=True)
def embedded_database() -> Iterator[str]:
    # CI 提供外部 PostgreSQL 时直接使用，本地开发才启动嵌入式实例。
    external = os.environ.get("DATABASE_URL")
    server = None
    if external:
        url = external
    else:
        server, url = start_embedded()
        os.environ["DATABASE_URL"] = url
    os.environ["APP_ENV"] = "test"
    os.environ["JWT_SECRET"] = "test-secret-key-must-be-32b-long"
    os.environ["RATE_LIMIT_PER_MINUTE"] = "0"
    os.environ["INQUIRY_RATE_LIMIT_PER_MINUTE"] = "0"
    os.environ["INQUIRY_RATE_LIMIT_PER_HOUR"] = "0"
    get_settings.cache_clear()
    reset_engine()
    command.upgrade(Config("alembic.ini"), "head")
    yield url
    reset_engine()
    if server is not None:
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

    await seed(get_settings(), with_demo_users=True)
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
