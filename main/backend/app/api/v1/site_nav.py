"""后台公开站导航管理接口（一级平铺、全站统一、每条关联内容模板或自定义链接）。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.errors import AppError
from app.db.models import AdminUser, PageTemplate, SiteNavItem
from app.db.session import get_session
from app.schemas.page_templates import OrderedIdsRequest, SiteNavItemInput, SiteNavItemListOut, SiteNavItemOut, SiteNavItemUpdate
from app.services import logs, site_builder
from app.services import page_layouts as service
from app.services.repository import load_or_404

router = APIRouter(prefix="/admin/site-nav", tags=["SiteNav"])

Session = Annotated[AsyncSession, Depends(get_session)]


async def _validate_target_pair(
    session: AsyncSession, template_id: int | None, url: str | None
) -> tuple[int | None, str | None]:
    if (template_id is None) == (url is None):
        raise AppError(422, "导航需二选一：关联内容模板，或填写自定义链接")
    if template_id is not None:
        tpl = await session.get(PageTemplate, template_id)
        if tpl is None:
            raise AppError(422, "关联的内容模板不存在")
        return template_id, None
    return None, url


async def _find_nav_out(session: AsyncSession, item_id: int) -> SiteNavItemOut:
    for item in await service.list_site_nav_out(session):
        if item.id == item_id:
            return item
    raise AppError(404, "导航项不存在")


@router.get("", operation_id="adminListSiteNav", response_model=SiteNavItemListOut)
async def admin_list_site_nav(
    session: Session,
    _user: AdminUser = Depends(require("page:read")),
) -> SiteNavItemListOut:
    await service.ensure_default_nav_items(session)
    return SiteNavItemListOut(items=await service.list_site_nav_out(session))


@router.post("", operation_id="adminCreateSiteNavItem", response_model=SiteNavItemOut, status_code=201)
async def admin_create_site_nav_item(
    body: SiteNavItemInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> SiteNavItemOut:
    tid, u = await _validate_target_pair(session, body.template_id, body.url)
    max_order = int(
        (await session.execute(select(func.coalesce(func.max(SiteNavItem.sort_order), -1)).select_from(SiteNavItem))).scalar_one()
    )
    row = SiteNavItem(
        label=body.label.strip(),
        template_id=tid,
        url=u,
        target_blank=body.target_blank,
        enabled=body.enabled,
        sort_order=max_order + 1,
    )
    session.add(row)
    await session.flush()
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="site_nav.update",
        summary=f"新增导航项「{row.label}」",
        target_type="site_nav_item",
        target_id=row.id,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    return await _find_nav_out(session, row.id)


@router.post("/order", operation_id="adminOrderSiteNav", response_model=SiteNavItemListOut)
async def admin_order_site_nav(
    body: OrderedIdsRequest,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> SiteNavItemListOut:
    if len(set(body.ids)) != len(body.ids):
        raise AppError(422, "排序列表存在重复项")
    rows = list((await session.execute(select(SiteNavItem).where(SiteNavItem.id.in_(body.ids)))).scalars().all())
    all_ids = set((await session.execute(select(SiteNavItem.id))).scalars().all())
    if len(rows) != len(set(body.ids)) or all_ids != set(body.ids):
        raise AppError(422, "排序列表与当前导航项不一致，请刷新后重试")
    by_id = {r.id: r for r in rows}
    for index, iid in enumerate(body.ids):
        by_id[iid].sort_order = index
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="site_nav.update",
        summary=f"调整导航顺序（{len(rows)} 项）",
        target_type="site_nav_item",
        request=request,
    )
    await site_builder.commit_and_notify(session)
    return SiteNavItemListOut(items=await service.list_site_nav_out(session))


@router.patch("/{item_id}", operation_id="adminUpdateSiteNavItem", response_model=SiteNavItemOut)
async def admin_update_site_nav_item(
    item_id: int,
    body: SiteNavItemUpdate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> SiteNavItemOut:
    row = await load_or_404(session, SiteNavItem, item_id, "导航项")
    fields = body.model_fields_set
    tid = body.template_id if "template_id" in fields else row.template_id
    u = body.url if "url" in fields else row.url
    if "template_id" in fields and "url" not in fields and body.template_id is not None:
        u = None
    elif "url" in fields and "template_id" not in fields and body.url is not None:
        tid = None
    tid, u = await _validate_target_pair(session, tid, u)
    if "label" in fields and body.label is not None:
        row.label = body.label.strip()
    row.template_id = tid
    row.url = u
    if "target_blank" in fields and body.target_blank is not None:
        row.target_blank = body.target_blank
    if "enabled" in fields and body.enabled is not None:
        row.enabled = body.enabled
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="site_nav.update",
        summary=f"编辑导航项「{row.label}」",
        target_type="site_nav_item",
        target_id=row.id,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    return await _find_nav_out(session, row.id)


@router.delete("/{item_id}", operation_id="adminDeleteSiteNavItem", status_code=204)
async def admin_delete_site_nav_item(
    item_id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> Response:
    row = await load_or_404(session, SiteNavItem, item_id, "导航项")
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="site_nav.update",
        summary=f"删除导航项「{row.label}」",
        target_type="site_nav_item",
        target_id=row.id,
        request=request,
    )
    await session.delete(row)
    await site_builder.commit_and_notify(session)
    return Response(status_code=204)
