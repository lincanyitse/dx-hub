"""嵌入式 PostgreSQL，供本地开发与测试使用。

- 测试：start_embedded()，临时库，结束时清理。
- 开发：python -m tools.devdb，数据留在 var/pg/dev，连接串写到 var/pg/dev/url.txt。
设置了 DATABASE_URL 时不启动嵌入式实例。
"""

from __future__ import annotations

import atexit
import os
import shutil
import tempfile
import time
from pathlib import Path

import pixeltable_pgserver as pgserver
import psycopg

EMBEDDED_POSTGRES_MAJOR = 16
_BACKEND_ROOT = Path(__file__).resolve().parents[1]
_REPO_ROOT = _BACKEND_ROOT.parents[1]
_DEV_ROOT = _REPO_ROOT / "var" / "pg" / "dev"


def _check_version() -> None:
    if pgserver.TARGET_POSTGRES_VERSION != EMBEDDED_POSTGRES_MAJOR:
        raise RuntimeError(f"嵌入式 PostgreSQL 主版本是 {pgserver.TARGET_POSTGRES_VERSION}，预期 {EMBEDDED_POSTGRES_MAJOR}")


def _sqlalchemy_url(server: pgserver.PostgresServer, database: str) -> str:
    base = server.get_uri().replace("postgresql://", "postgresql+psycopg://", 1)
    return base.rsplit("/", 1)[0] + f"/{database}"


def _ensure_database(server: pgserver.PostgresServer, database: str) -> None:
    with psycopg.connect(server.get_uri(), autocommit=True) as connection:
        exists = connection.execute("SELECT 1 FROM pg_database WHERE datname = %s", (database,)).fetchone()
        if exists is None:
            connection.execute(f'CREATE DATABASE "{database}"')


def start_embedded(database: str = "dxhub") -> tuple[pgserver.PostgresServer, str]:
    _check_version()
    _DEV_ROOT.parent.mkdir(parents=True, exist_ok=True)
    root = Path(tempfile.mkdtemp(prefix="test-", dir=_DEV_ROOT.parent))
    atexit.register(shutil.rmtree, root, True)
    server = pgserver.get_server(root / "data", cleanup_mode="delete", postgres_version=EMBEDDED_POSTGRES_MAJOR)
    _ensure_database(server, database)
    return server, _sqlalchemy_url(server, database)


def main() -> None:
    if os.environ.get("DATABASE_URL"):
        print("DATABASE_URL 已设置，跳过嵌入式数据库。")
        return

    _check_version()
    _DEV_ROOT.mkdir(parents=True, exist_ok=True)
    server = pgserver.get_server(_DEV_ROOT / "data", cleanup_mode="stop", postgres_version=EMBEDDED_POSTGRES_MAJOR)
    server.ensure_postgres_running()
    _ensure_database(server, "dxhub")
    url = _sqlalchemy_url(server, "dxhub")
    (_DEV_ROOT / "url.txt").write_text(url, encoding="utf-8")
    print(f"嵌入式 PostgreSQL 运行中：{url}")
    print(f"连接串已写入 {_DEV_ROOT / 'url.txt'}；Ctrl+C 停止（数据保留）。")
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        server.stop()


if __name__ == "__main__":
    main()
