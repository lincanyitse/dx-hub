"""公开站管理：状态、手动重建、定时设置与构建历史。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.config import Settings, get_settings
from app.db.models import AdminUser
from app.db.session import get_session
from app.schemas.system import (
    SiteBuilderSettings,
    SiteBuilderSettingsInput,
    SiteBuildRunList,
    SiteBuildStatus,
)
from app.services import logs, site_builder

router = APIRouter(prefix="/admin/site", tags=["System"])

Session = Annotated[AsyncSession, Depends(get_session)]


@router.get("/rebuild", operation_id="adminGetSiteBuildStatus", response_model=SiteBuildStatus)
async def site_build_status(
    settings: Settings = Depends(get_settings),
    _user: AdminUser = Depends(require("site:read")),
) -> SiteBuildStatus:
    return await site_builder.status(settings)


@router.post("/rebuild", operation_id="adminRebuildSite", status_code=202, response_model=SiteBuildStatus)
async def rebuild_site(
    request: Request,
    session: Session,
    settings: Settings = Depends(get_settings),
    user: AdminUser = Depends(require("site:rebuild")),
) -> SiteBuildStatus:
    result = await site_builder.rebuild_now(session, settings, triggered_by=user.email)
    if result.enabled and result.building:
        await logs.record(session, user=user, user_email=user.email, action="site.rebuild", summary="手动重建公开站", request=request)
        await session.commit()
    return result


@router.get("/settings", operation_id="adminGetSiteSettings", response_model=SiteBuilderSettings)
async def get_site_settings(
    session: Session,
    settings: Settings = Depends(get_settings),
    _user: AdminUser = Depends(require("site:read")),
) -> SiteBuilderSettings:
    return await site_builder.get_settings(session, settings)


@router.put("/settings", operation_id="adminUpdateSiteSettings", response_model=SiteBuilderSettings)
async def update_site_settings(
    body: SiteBuilderSettingsInput,
    request: Request,
    session: Session,
    settings: Settings = Depends(get_settings),
    user: AdminUser = Depends(require("site:rebuild")),
) -> SiteBuilderSettings:
    result = await site_builder.update_settings(session, settings, body)
    state = "启用" if body.schedule_enabled else "关闭"
    summary = f"公开站定时构建：{state}，每 {body.interval_minutes} 分钟"
    if body.schedule_enabled:
        summary += f"，时段 {body.schedule_start}–{body.schedule_end}（{body.timezone}）"
    await logs.record(session, user=user, user_email=user.email, action="site.update_settings", summary=summary, request=request)
    await session.commit()
    return result


@router.get("/builds", operation_id="adminListSiteBuilds", response_model=SiteBuildRunList)
async def list_site_builds(
    session: Session,
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=100)] = 20,
    _user: AdminUser = Depends(require("site:read")),
) -> SiteBuildRunList:
    items, total = await site_builder.list_runs(session, page=page, size=size)
    return SiteBuildRunList(items=items, total=total, page=page, size=size)
