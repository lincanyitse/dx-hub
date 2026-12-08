"""健康检查用的数据库探测。"""

from __future__ import annotations

import asyncio
import logging

from sqlalchemy import text

from app.core.config import Settings
from app.db.session import get_engine

logger = logging.getLogger("dxhub.health")


async def probe_database(settings: Settings, timeout_seconds: float = 1.0) -> bool:
    try:
        engine = get_engine(settings)
        async with asyncio.timeout(timeout_seconds):
            async with engine.connect() as connection:
                await connection.execute(text("SELECT 1"))
        return True
    except Exception as exc:
        logger.warning("database health probe failed: %s", exc)
        return False
