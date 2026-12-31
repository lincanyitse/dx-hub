"""后台模板管理接口（模板表格 CRUD、复制、设为当前使用）。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import case, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.errors import AppError
from app.db.models import AdminUser, PageColumn, PageColumnItem, PageTemplate, SiteNavItem
from app.db.session import get_session
from app.schemas.page_templates import (
    OrderedIdsRequest,
    PageTemplateInput,
    PageTemplateListOut,
    PageTemplateOut,
    PageTemplateUpdate,
)
from app.services import logs, site_builder
from app.services import page_layouts as service
from app.services.repository import ensure_unique, load_or_404, next_sort_order

router = APIRouter(prefix="/admin/page-templates", tags=["PageTemplates"])

Session = Annotated[AsyncSession, Depends(get_session)]


async def _column_count(session: AsyncSession, template_id: int) -> int:
    return int(
        (await session.execute(select(func.count()).select_from(PageColumn).where(PageColumn.template_id == template_id))).scalar_one()
    )


async def _list_out(session: AsyncSession) -> PageTemplateListOut:
    rows = list(
        (
            await session.execute(
                select(PageTemplate).order_by(
                    case((PageTemplate.page_key == "home", 0), else_=1),
                    PageTemplate.sort_order,
                    PageTemplate.id,
                )
            )
        )
        .scalars()
        .all()
    )
    count_rows = (await session.execute(select(PageColumn.template_id, func.count()).group_by(PageColumn.template_id))).all()
    counts = {int(tid): int(c) for tid, c in count_rows}
    return PageTemplateListOut(items=[service.template_out(r, counts.get(r.id, 0)) for r in rows])


@router.get("", operation_id="adminListPageTemplates", response_model=PageTemplateListOut)
async def admin_list_page_templates(
    session: Session,
    _user: AdminUser = Depends(require("page:read")),
) -> PageTemplateListOut:
    for page_key in service.PAGE_KEYS:
        await service.ensure_default_template(session, page_key)
    return await _list_out(session)


@router.post("", operation_id="adminCreatePageTemplate", response_model=PageTemplateOut, status_code=201)
async def admin_create_page_template(
    body: PageTemplateInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> PageTemplateOut:
    code = body.code.strip()
    await ensure_unique(session, PageTemplate.code, code, model=PageTemplate, message="模板标识 code 已存在")
    source = None
    if body.copy_from_id is not None:
        source = await load_or_404(session, PageTemplate, body.copy_from_id, "源模板")

    tpl = PageTemplate(
        name=body.name.strip(),
        code=code,
        page_key=body.page_key,
        description=body.description,
        is_active=False,
        sort_order=await next_sort_order(session, PageTemplate, PageTemplate.page_key == body.page_key),
    )
    session.add(tpl)
    await session.flush()

    copied_items = 0
    copied_cols = 0
    if source is not None:
        src_cols = list(
            (
                await session.execute(
                    select(PageColumn).where(PageColumn.template_id == source.id).order_by(PageColumn.sort_order, PageColumn.id)
                )
            )
            .scalars()
            .all()
        )
        col_ids = [c.id for c in src_cols]
        src_items = (
            list(
                (
                    await session.execute(
                        select(PageColumnItem)
                            .where(PageColumnItem.column_id.in_(col_ids))
                            .order_by(PageColumnItem.sort_order, PageColumnItem.id)
                    )
                )
                .scalars()
                .all()
            )
            if col_ids
            else []
        )
        items_by_col: dict[int, list[PageColumnItem]] = {}
        for item in src_items:
            items_by_col.setdefault(item.column_id, []).append(item)
        col_id_map: dict[int, PageColumn] = {}
        for sc in src_cols:
            nc = PageColumn(
                template_id=tpl.id,
                name=sc.name,
                layout_type=sc.layout_type,
                description=sc.description,
                enabled=sc.enabled,
                sort_order=sc.sort_order,
                config=dict(sc.config or {}),
            )
            session.add(nc)
            col_id_map[sc.id] = nc
        await session.flush()
        for sc in src_cols:
            for item in items_by_col.get(sc.id, []):
                session.add(
                    PageColumnItem(
                        column_id=col_id_map[sc.id].id,
                        target_type=item.target_type,
                        target_id=item.target_id,
                        sort_order=item.sort_order,
                        enabled=item.enabled,
                    )
                )
                copied_items += 1

        copied_cols = len(src_cols)
    summary = (
        f"复制模板「{source.name}」新建「{tpl.name}」（{copied_cols} 个栏目，{copied_items} 条关联）"
        if source is not None
        else f"新建模板「{tpl.name}」"
    )
    await logs.record(
        session,
        user=user,
        action="page_modules.update",
        summary=summary,
        target_type="page_template",
        target_id=tpl.id,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    await session.refresh(tpl)
    return service.template_out(tpl, await _column_count(session, tpl.id))


@router.post("/order", operation_id="adminOrderPageTemplates", response_model=PageTemplateListOut)
async def admin_order_page_templates(
    body: OrderedIdsRequest,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> PageTemplateListOut:
    rows = list((await session.execute(select(PageTemplate))).scalars().all())
    all_ids = {row.id for row in rows}
    if len(set(body.ids)) != len(body.ids) or all_ids != set(body.ids):
        raise AppError(422, "排序列表与当前模板不一致，请刷新后重试")
    by_id = {row.id: row for row in rows}
    # 序号按主入口位置分组编号：首页组与博客页组各自从 0 连续计数。
    counters: dict[str, int] = {}
    for template_id in body.ids:
        row = by_id[template_id]
        row.sort_order = counters.get(row.page_key, 0)
        counters[row.page_key] = row.sort_order + 1
    await logs.record(
        session,
        user=user,
        action="page_modules.update",
        summary=f"调整模板展示顺序（{len(body.ids)} 套）",
        target_type="page_template",
        request=request,
    )
    await site_builder.commit_and_notify(session)
    return await _list_out(session)


@router.patch("/{template_id}", operation_id="adminUpdatePageTemplate", response_model=PageTemplateOut)
async def admin_update_page_template(
    template_id: int,
    body: PageTemplateUpdate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> PageTemplateOut:
    tpl = await load_or_404(session, PageTemplate, template_id, "模板")
    fields = body.model_fields_set
    if "name" in fields and body.name is not None:
        tpl.name = body.name.strip()
    if "code" in fields and body.code is not None:
        new_code = body.code.strip()
        await ensure_unique(session, PageTemplate.code, new_code, exclude_id=tpl.id, model=PageTemplate, message="模板标识 code 已存在")
        tpl.code = new_code
    if "description" in fields:
        tpl.description = body.description
    await logs.record(
        session,
        user=user,
        action="page_modules.update",
        summary=f"编辑模板「{tpl.name}」",
        target_type="page_template",
        target_id=tpl.id,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    await session.refresh(tpl)
    return service.template_out(tpl, await _column_count(session, tpl.id))


@router.post("/{template_id}/activate", operation_id="adminActivatePageTemplate", response_model=PageTemplateOut)
async def admin_activate_page_template(
    template_id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> PageTemplateOut:
    tpl = await load_or_404(session, PageTemplate, template_id, "模板")
    if not tpl.is_active:
        await session.execute(
            update(PageTemplate)
            .where(PageTemplate.page_key == tpl.page_key, PageTemplate.id != tpl.id)
            .values(is_active=False)
        )
        await session.flush()
        tpl.is_active = True
    await logs.record(
        session,
        user=user,
        action="page_modules.update",
        summary=f"切换{service.PAGE_LABELS[tpl.page_key]}当前使用模板为「{tpl.name}」",
        target_type="page_template",
        target_id=tpl.id,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    await session.refresh(tpl)
    return service.template_out(tpl, await _column_count(session, tpl.id))


@router.delete("/{template_id}", operation_id="adminDeletePageTemplate", status_code=204)
async def admin_delete_page_template(
    template_id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> Response:
    tpl = await load_or_404(session, PageTemplate, template_id, "模板")
    if tpl.is_active:
        raise AppError(409, "当前使用中的模板不可删除，请先将其他模板设为当前使用")
    nav_count = int(
        (await session.execute(select(func.count()).select_from(SiteNavItem).where(SiteNavItem.template_id == tpl.id))).scalar_one()
    )
    await logs.record(
        session,
        user=user,
        action="page_modules.update",
        summary=f"删除模板「{tpl.name}」（连带清理 {nav_count} 条关联导航项）",
        target_type="page_template",
        target_id=tpl.id,
        request=request,
    )
    await session.delete(tpl)
    await site_builder.commit_and_notify(session)
    return Response(status_code=204)
