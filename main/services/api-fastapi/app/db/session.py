"""数据库引擎。第一次探测时才创建，避免没有数据库时无法启动。"""

from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from app.core.config import Settings

_engine: AsyncEngine | None = None


def get_engine(settings: Settings) -> AsyncEngine:
    global _engine
    if _engine is None:
        _engine = create_async_engine(
            settings.database_url,
            pool_pre_ping=True,
            connect_args={"connect_timeout": 1},
        )
    return _engine


def reset_engine() -> None:
    global _engine
    _engine = None
