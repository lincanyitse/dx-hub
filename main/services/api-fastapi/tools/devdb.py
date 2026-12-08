"""启动本机嵌入式 PostgreSQL，供开发和测试使用。不进入生产镜像。"""

from __future__ import annotations

import tempfile
from pathlib import Path

import pixeltable_pgserver as pgserver
import psycopg

EMBEDDED_POSTGRES_MAJOR = 16


def _admin_dsn(sqlalchemy_url: str) -> str:
    return sqlalchemy_url.replace("postgresql+psycopg://", "postgresql://", 1)


def start_embedded(database: str = "dxhub") -> tuple[pgserver.PostgresServer, str]:
    if pgserver.TARGET_POSTGRES_VERSION != EMBEDDED_POSTGRES_MAJOR:
        raise RuntimeError(
            f"嵌入式 PostgreSQL 主版本是 {pgserver.TARGET_POSTGRES_VERSION}，"
            f"与 compose 的 {EMBEDDED_POSTGRES_MAJOR} 不一致"
        )
    root = Path(tempfile.mkdtemp(prefix="dxhub-pg-"))
    server = pgserver.get_server(
        root / "data",
        cleanup_mode="delete",
        postgres_version=EMBEDDED_POSTGRES_MAJOR,
    )
    admin_url = _admin_dsn(server.get_uri().replace("postgresql://", "postgresql+psycopg://", 1))
    with psycopg.connect(admin_url, autocommit=True) as connection:
        connection.execute(f'CREATE DATABASE "{database}"')
    app_url = admin_url.rsplit("/", 1)[0] + f"/{database}"
    return server, app_url
