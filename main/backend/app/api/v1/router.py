"""路由汇总。"""

from __future__ import annotations

from fastapi import APIRouter

from app.api.v1 import (
    auth,
    content,
    health,
    inquiries,
    page_column_items,
    page_columns,
    page_templates,
    resumes,
    site_nav,
)
from app.api.v1.public import content as public_content
from app.api.v1.system import backup, dashboard, dicts, logs, media, menus, roles, site, storage, sysvars, users

router = APIRouter(prefix="/api")
router.include_router(health.router)
router.include_router(auth.router)
router.include_router(content.router)
router.include_router(page_templates.router)
router.include_router(page_columns.router)
router.include_router(page_column_items.router)
router.include_router(site_nav.router)
router.include_router(resumes.router)
router.include_router(inquiries.router)
router.include_router(users.router)
router.include_router(roles.router)
router.include_router(menus.router)
router.include_router(dicts.router)
router.include_router(media.router)
router.include_router(dashboard.router)
router.include_router(site.router)
router.include_router(backup.router)
router.include_router(sysvars.router)
router.include_router(storage.router)
router.include_router(logs.router)
router.include_router(public_content.router)
