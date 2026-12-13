"""公开站构建状态与手动触发：转发到 builder 容器。"""

from __future__ import annotations

import httpx
from fastapi import APIRouter, Depends

from app.api.deps import require
from app.core.config import Settings, get_settings
from app.db.models import AdminUser
from app.schemas.system import SiteBuildStatus

router = APIRouter(prefix="/admin/site", tags=["System"])

_TIMEOUT = httpx.Timeout(5.0)


def _url(settings: Settings, path: str) -> str:
    return settings.site_builder_url.rstrip("/") + path


def _headers(settings: Settings) -> dict[str, str]:
    return {"Authorization": f"Bearer {settings.site_builder_token}"} if settings.site_builder_token else {}


def _disabled() -> SiteBuildStatus:
    return SiteBuildStatus(enabled=False, building=False)


async def _status(settings: Settings) -> SiteBuildStatus:
    if not settings.site_builder_url:
        return _disabled()
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            res = await client.get(_url(settings, "/status"))
            res.raise_for_status()
            return SiteBuildStatus(**res.json())
    except Exception:  # noqa: BLE001
        # 构建器未启动或不可达时仍返回可用结构，前端据此显示状态。
        return SiteBuildStatus(enabled=True, building=False, last_result="failed", last_error="builder unreachable")


@router.get("/rebuild", operation_id="adminGetSiteBuildStatus", response_model=SiteBuildStatus)
async def site_build_status(
    settings: Settings = Depends(get_settings),
    _user: AdminUser = Depends(require("menu:read")),
) -> SiteBuildStatus:
    return await _status(settings)


@router.post("/rebuild", operation_id="adminRebuildSite", status_code=202, response_model=SiteBuildStatus)
async def rebuild_site(
    settings: Settings = Depends(get_settings),
    _user: AdminUser = Depends(require("menu:read")),
) -> SiteBuildStatus:
    if not settings.site_builder_url:
        return _disabled()
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            res = await client.post(_url(settings, "/rebuild"), headers=_headers(settings))
            if res.status_code == 409:
                return await _status(settings)
            res.raise_for_status()
            return SiteBuildStatus(**res.json())
    except Exception:  # noqa: BLE001
        return SiteBuildStatus(enabled=True, building=False, last_result="failed", last_error="builder unreachable")
