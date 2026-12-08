"""v1 路由汇总。"""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.admin.auth import protected_router as auth_protected_router
from app.api.v1.admin.auth import public_router as auth_public_router
from app.api.v1.admin.content import router as admin_content_router
from app.api.v1.health import router as health_router
from app.api.v1.public.content import router as public_content_router

router = APIRouter(prefix="/api/v1")
router.include_router(health_router)
router.include_router(public_content_router)
router.include_router(auth_public_router)
router.include_router(auth_protected_router)
router.include_router(admin_content_router)
