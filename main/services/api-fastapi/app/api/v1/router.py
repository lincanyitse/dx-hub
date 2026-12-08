"""v1 路由汇总。"""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.admin.router import router as admin_router
from app.api.v1.health import router as health_router
from app.api.v1.public.router import router as public_router

router = APIRouter(prefix="/api/v1")
router.include_router(health_router)
router.include_router(public_router)
router.include_router(admin_router)
