"""后台栏目管理接口（模板侧边栏 + 子栏目表格 CRUD 与排序）。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.db.models import AdminUser, PageColumn, PageColumnItem, PageTemplate
from app.db.session import get_session
from app.schemas.page_templates import (
    OrderedIdsRequest,
    PageColumnInput,
    PageColumnListOut,
    PageColumnOut,
    PageColumnUpdate,
)
from app.services import logs, site_builder
from app.services import page_layouts as service
from app.services.repository import apply_sort_order, load_or_404

router = APIRouter(prefix="/admin/page-columns", tags=["PageColumns"])

Session = Annotated[AsyncSession, Depends(get_session)]


@router.get("", operation_id="adminListPageColumns", response_model=PageColumnListOut)
async def admin_list_page_columns(
    session: Session,
    template_id: Annotated[int | None, Query(ge=1)] = None,
    _user: AdminUser = Depends(require("page:read")),
) -> PageColumnListOut:
    if template_id is None:
        for page_key in service.PAGE_KEYS:
            await service.ensure_default_template(session, page_key)
    else:
        await load_or_404(session, PageTemplate, template_id, "模板")
    return PageColumnListOut(items=await service.list_columns_out(session, template_id))


@router.post("", operation_id="adminCreatePageColumn", response_model=PageColumnOut, status_code=201)
async def admin_create_page_column(
    body: PageColumnInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> PageColumnOut:
    tpl = await load_or_404(session, PageTemplate, body.template_id, "模板")
    siblings = await service.load_template_siblings(session, tpl.id)
    service.validate_layout_type(body.layout_type, tpl.page_key, siblings)
    max_order = max((c.sort_order for c in siblings), default=-1)
    row = PageColumn(
        template_id=tpl.id,
        name=body.name.strip(),
        layout_type=body.layout_type,
        description=body.description,
        enabled=body.enabled,
        sort_order=max_order + 1,
        config=body.config.model_dump(),
    )
    session.add(row)
    await session.flush()
    await logs.record(
        session,
        user=user,
        action="page_modules.update",
        summary=f"在模板「{tpl.name}」新建子栏目「{row.name}」",
        target_type="page_column",
        target_id=row.id,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    await session.refresh(row)
    return service.column_out(row, tpl, 0)


@router.post("/order", operation_id="adminOrderPageColumns", response_model=PageColumnListOut)
async def admin_order_page_columns(
    body: OrderedIdsRequest,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> PageColumnListOut:
    template_id = await apply_sort_order(
        session, PageColumn, body.ids, label="子栏目", scope_field="template_id", scope_label="套模板"
    )
    await logs.record(
        session,
        user=user,
        action="page_modules.update",
        summary=f"调整模板 #{template_id} 的子栏目顺序（{len(body.ids)} 个）",
        target_type="page_template",
        target_id=template_id,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    return PageColumnListOut(items=await service.list_columns_out(session, template_id))


@router.patch("/{column_id}", operation_id="adminUpdatePageColumn", response_model=PageColumnOut)
async def admin_update_page_column(
    column_id: int,
    body: PageColumnUpdate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> PageColumnOut:
    row = await load_or_404(session, PageColumn, column_id, "子栏目")
    tpl = await load_or_404(session, PageTemplate, row.template_id, "模板")
    fields = body.model_fields_set
    if "layout_type" in fields and body.layout_type is not None and body.layout_type != row.layout_type:
        siblings = await service.load_template_siblings(session, tpl.id)
        service.validate_layout_type(body.layout_type, tpl.page_key, siblings, exclude_id=row.id)
        row.layout_type = body.layout_type
    if "name" in fields and body.name is not None:
        row.name = body.name.strip()
    if "description" in fields:
        row.description = body.description
    if "enabled" in fields and body.enabled is not None:
        row.enabled = body.enabled
    if "config" in fields and body.config is not None:
        row.config = body.config.model_dump()
    await logs.record(
        session,
        user=user,
        action="page_modules.update",
        summary=f"编辑子栏目「{row.name}」",
        target_type="page_column",
        target_id=row.id,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    await session.refresh(row)
    count = int(
        (await session.execute(select(func.count()).select_from(PageColumnItem).where(PageColumnItem.column_id == row.id))).scalar_one()
    )
    return service.column_out(row, tpl, count)


@router.delete("/{column_id}", operation_id="adminDeletePageColumn", status_code=204)
async def admin_delete_page_column(
    column_id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> Response:
    row = await load_or_404(session, PageColumn, column_id, "子栏目")
    await logs.record(
        session,
        user=user,
        action="page_modules.update",
        summary=f"删除子栏目「{row.name}」及其内容关联记录",
        target_type="page_column",
        target_id=row.id,
        request=request,
    )
    await session.delete(row)
    await site_builder.commit_and_notify(session)
    return Response(status_code=204)
