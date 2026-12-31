"""仓储小工具：加载或 404、唯一性检查。"""

from __future__ import annotations

from typing import Any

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
