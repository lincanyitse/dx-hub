"""健康检查，供本地与部署探测。不属于契约。"""

from __future__ import annotations

from fastapi import APIRouter
from sqlalchemy import text

from app.db.session import get_sessionmaker

router = APIRouter(tags=["Health"])


@router.get("/health", operation_id="getHealth")
async def health() -> dict:
    database = "up"
    try:
        async with get_sessionmaker()() as session:
            await session.execute(text("SELECT 1"))
    except Exception:  # noqa: BLE001
        database = "down"
    return {"status": "ok" if database == "up" else "degraded", "database": database}
