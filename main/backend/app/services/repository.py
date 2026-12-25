"""仓储小工具：加载或 404、唯一性检查。"""

from __future__ import annotations

from typing import Any, overload

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError


async def load_or_404[T](session: AsyncSession, model: type[T], row_id: int, label: str) -> T:
    row = await session.get(model, row_id)
    if row is None:
        raise AppError(404, f"{label}不存在")
    return row


async def ensure_unique(
    session: AsyncSession,
    column: Any,
    value: Any,
    *,
    exclude_id: int | None = None,
    model: Any | None = None,
    message: str = "已存在",
) -> None:
    """列值唯一性检查；exclude_id 用于更新时排除自身。"""
    owner = model if model is not None else column.class_
    statement = select(owner.id).where(column == value)
    if exclude_id is not None:
        statement = statement.where(owner.id != exclude_id)
    if (await session.execute(statement.limit(1))).first():
        raise AppError(409, message)


async def next_sort_order(session: AsyncSession, model: Any, *criteria: Any) -> int:
    """返回满足条件的下一排序值 `max(sort_order) + 1`（无记录时为 0）。"""
    stmt = select(func.coalesce(func.max(model.sort_order), -1)).select_from(model).where(*criteria)
    return int((await session.execute(stmt)).scalar_one()) + 1


@overload
async def apply_sort_order(
    session: AsyncSession,
    model: Any,
    ids: list[int],
    *,
    label: str,
    scope_field: str,
    scope_label: str = "",
) -> int: ...


@overload
async def apply_sort_order(
    session: AsyncSession,
    model: Any,
    ids: list[int],
    *,
    label: str,
    scope_field: None = None,
    scope_label: str = "",
) -> None: ...


async def apply_sort_order(
    session: AsyncSession,
    model: Any,
    ids: list[int],
    *,
    label: str,
    scope_field: str | None = None,
    scope_label: str = "",
) -> int | None:
    """校验排序 ids 无重复、完整且同属一个归属范围，按数组顺序重编 sort_order；返回归属 id。"""
    if len(set(ids)) != len(ids):
        raise AppError(422, "排序列表存在重复项")
    rows = list((await session.execute(select(model).where(model.id.in_(ids)))).scalars().all())
    scope_id: int | None = None
    if scope_field is not None:
        scope_ids = {getattr(r, scope_field) for r in rows}
        if len(scope_ids) != 1:
            raise AppError(422, f"排序列表必须属于同一{scope_label}")
        scope_id = next(iter(scope_ids))
        all_ids = set(
            (await session.execute(select(model.id).where(getattr(model, scope_field) == scope_id))).scalars().all()
        )
    else:
        all_ids = set((await session.execute(select(model.id))).scalars().all())
    if len(rows) != len(ids) or all_ids != set(ids):
        raise AppError(422, f"排序列表与当前{label}不一致，请刷新后重试")
    by_id = {r.id: r for r in rows}
    for index, row_id in enumerate(ids):
        by_id[row_id].sort_order = index
    return scope_id
