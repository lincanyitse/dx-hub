"""后台页面模块模板接口：整页读取与整页保存。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.db.models import AdminUser
from app.db.session import get_session
from app.schemas.page_modules import AdminPageModuleList, PageModulesSaveRequest
from app.services import page_modules as service

router = APIRouter(prefix="/admin/page-modules", tags=["PageModules"])

Session = Annotated[AsyncSession, Depends(get_session)]
PageQuery = Annotated[str, Query(min_length=2, max_length=16)]


@router.get("", operation_id="adminListPageModules", response_model=AdminPageModuleList)
async def admin_list_page_modules(
    page: PageQuery,
    session: Session,
    _user: AdminUser = Depends(require("page:read")),
) -> AdminPageModuleList:
    await service.ensure_default_page_modules(session, page)
    rows = await service.list_modules(session, page, public=False)
    return service.to_admin_list(rows)


@router.put("", operation_id="adminSavePageModules", response_model=AdminPageModuleList)
async def admin_save_page_modules(
    body: PageModulesSaveRequest,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> AdminPageModuleList:
    return await service.save_page_modules(session, user, body, request)
