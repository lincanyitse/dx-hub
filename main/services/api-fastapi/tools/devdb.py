"""启动本机嵌入式 PostgreSQL，供开发和测试使用。不进入生产镜像。

测试用临时库：``start_embedded()``。
长期运行的开发库：``python -m tools.devdb``，连接串写入仓库 ``var/pg/dev/url.txt``。
"""

from __future__ import annotations

import atexit
import shutil
import tempfile
import time
from pathlib import Path

import pixeltable_pgserver as pgserver
import psycopg

EMBEDDED_POSTGRES_MAJOR = 16
_REPO_ROOT = Path(__file__).resolve().parents[4]
_BASE = _REPO_ROOT / "var" / "pg"


def _check_version() -> None:
    if pgserver.TARGET_POSTGRES_VERSION != EMBEDDED_POSTGRES_MAJOR:
        raise RuntimeError(
            f"嵌入式 PostgreSQL 主版本是 {pgserver.TARGET_POSTGRES_VERSION}，"
            f"与 compose 的 {EMBEDDED_POSTGRES_MAJOR} 不一致"
        )


def _sqlalchemy_url(server: pgserver.PostgresServer, database: str) -> str:
    base = server.get_uri().replace("postgresql://", "postgresql+psycopg://", 1)
    return base.rsplit("/", 1)[0] + f"/{database}"


def _ensure_database(server: pgserver.PostgresServer, database: str) -> None:
    admin = server.get_uri()
    with psycopg.connect(admin, autocommit=True) as connection:
        exists = connection.execute("SELECT 1 FROM pg_database WHERE datname = %s", (database,)).fetchone()
        if exists is None:
            connection.execute(f'CREATE DATABASE "{database}"')


def start_embedded(database: str = "dxhub") -> tuple[pgserver.PostgresServer, str]:
    """测试用：每次新建一个临时库，结束时删除。临时目录放在仓库的 var/pg 下，不污染工作目录。"""
    _check_version()
    _BASE.mkdir(parents=True, exist_ok=True)
    root = Path(tempfile.mkdtemp(prefix="test-", dir=_BASE))
    atexit.register(shutil.rmtree, root, True)
    server = pgserver.get_server(
        root / "data",
        cleanup_mode="delete",
        postgres_version=EMBEDDED_POSTGRES_MAJOR,
    )
    _ensure_database(server, database)
    return server, _sqlalchemy_url(server, database)


def main() -> None:
    """开发用：数据放在 var/pg/dev，进程退出时停止服务，数据保留。"""
    _check_version()
    root = _BASE / "dev"
    root.mkdir(parents=True, exist_ok=True)
    server = pgserver.get_server(root / "data", cleanup_mode="stop", postgres_version=EMBEDDED_POSTGRES_MAJOR)
    _ensure_database(server, "dxhub")
    url = _sqlalchemy_url(server, "dxhub")
    (root / "url.txt").write_text(url, encoding="utf-8")
    print(url, flush=True)
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        pass
    finally:
        server.cleanup()


if __name__ == "__main__":
    main()
