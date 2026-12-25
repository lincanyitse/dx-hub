"""后台内容关联接口（栏目侧边栏 + 内容关联表格：按类型严格关联、排序、移除）。"""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.errors import AppError
from app.db.models import AdminUser, PageColumn, PageColumnItem, Post, PostSeries, Work
from app.db.session import get_session
from app.schemas.page_templates import (
    ColumnItemAddRequest,
    ColumnItemListOut,
    OrderedIdsRequest,
    RemovedCountOut,
    RemoveItemsRequest,
)
from app.services import logs, site_builder
from app.services import page_layouts as service
from app.services.repository import load_or_404

router = APIRouter(prefix="/admin/page-column-items", tags=["PageColumnItems"])

Session = Annotated[AsyncSession, Depends(get_session)]

_TARGET_MODELS: dict[str, Any] = {"post": Post, "work": Work, "series": PostSeries}
_TARGET_LABELS = {"post": "文章", "work": "作品", "series": "专栏"}


@router.get("", operation_id="adminListColumnItems", response_model=ColumnItemListOut)
async def admin_list_column_items(
    session: Session,
    column_id: Annotated[int, Query(ge=1)],
    _user: AdminUser = Depends(require("page:read")),
) -> ColumnItemListOut:
    await load_or_404(session, PageColumn, column_id, "子栏目")
    return ColumnItemListOut(items=await service.list_column_items_out(session, column_id))


@router.post("", operation_id="adminAddColumnItems", response_model=ColumnItemListOut)
async def admin_add_column_items(
    body: ColumnItemAddRequest,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> ColumnItemListOut:
    col = await load_or_404(session, PageColumn, body.column_id, "子栏目")
    if col.layout_type not in service.CONTENT_LAYOUTS:
        raise AppError(422, "原生栏目由系统自动取数，无需添加内容关联")

    dedup_ids = list(dict.fromkeys(body.target_ids))
    model = _TARGET_MODELS[body.target_type]
    found_ids = set((await session.execute(select(model.id).where(model.id.in_(dedup_ids)))).scalars().all())
    if len(found_ids) != len(dedup_ids):
        missing = [i for i in dedup_ids if i not in found_ids]
        raise AppError(422, f"所选内容不存在或不属于所选「{_TARGET_LABELS[body.target_type]}」类型：{missing[:5]}")

    existing_targets = set(
        (
            await session.execute(
                select(PageColumnItem.target_id).where(
                    PageColumnItem.column_id == col.id, PageColumnItem.target_type == body.target_type
                )
            )
        )
        .scalars()
        .all()
    )
    to_add = [tid for tid in dedup_ids if tid not in existing_targets]
    if to_add:
        max_order = int(
            (
                await session.execute(
                    select(func.coalesce(func.max(PageColumnItem.sort_order), -1)).where(PageColumnItem.column_id == col.id)
                )
            ).scalar_one()
        )
        for offset, tid in enumerate(to_add, start=1):
            session.add(
                PageColumnItem(
                    column_id=col.id, target_type=body.target_type, target_id=tid, sort_order=max_order + offset
                )
            )
        await session.flush()

    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="column_items.update",
        summary=f"向栏目「{col.name}」添加{_TARGET_LABELS[body.target_type]}关联 {len(to_add)} 条",
        target_type="page_column",
        target_id=col.id,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    return ColumnItemListOut(items=await service.list_column_items_out(session, col.id))


@router.post("/order", operation_id="adminOrderColumnItems", response_model=ColumnItemListOut)
async def admin_order_column_items(
    body: OrderedIdsRequest,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> ColumnItemListOut:
    if len(set(body.ids)) != len(body.ids):
        raise AppError(422, "排序列表存在重复项")
    rows = list((await session.execute(select(PageColumnItem).where(PageColumnItem.id.in_(body.ids)))).scalars().all())
    if len(rows) != len(set(body.ids)):
        raise AppError(422, "排序列表包含不存在的关联记录，请刷新后重试")
    col_ids = {r.column_id for r in rows}
    if len(col_ids) != 1:
        raise AppError(422, "排序列表必须属于同一子栏目")
    column_id = next(iter(col_ids))
    all_ids = set(
        (await session.execute(select(PageColumnItem.id).where(PageColumnItem.column_id == column_id))).scalars().all()
    )
    if all_ids != set(body.ids):
        raise AppError(422, "排序列表与当前内容关联不一致，请刷新后重试")
    by_id = {r.id: r for r in rows}
    for index, iid in enumerate(body.ids):
        by_id[iid].sort_order = index
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="column_items.update",
        summary=f"调整栏目 #{column_id} 的内容关联顺序（{len(rows)} 条）",
        target_type="page_column",
        target_id=column_id,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    return ColumnItemListOut(items=await service.list_column_items_out(session, column_id))


@router.post("/remove", operation_id="adminRemoveColumnItems", response_model=RemovedCountOut)
async def admin_remove_column_items(
    body: RemoveItemsRequest,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("page:manage")),
) -> RemovedCountOut:
    ids = list(set(body.ids))
    rows = list((await session.execute(select(PageColumnItem).where(PageColumnItem.id.in_(ids)))).scalars().all())
    removed = len(rows)
    if rows:
        await session.execute(delete(PageColumnItem).where(PageColumnItem.id.in_([r.id for r in rows])))
        await session.flush()
        first_col_id = rows[0].column_id
        await logs.record(
            session,
            user=user,
            user_email=user.email,
            action="column_items.update",
            summary=f"移除内容关联记录 {removed} 条",
            target_type="page_column",
            target_id=first_col_id,
            request=request,
        )
    await site_builder.commit_and_notify(session)
    return RemovedCountOut(removed=removed)
