"""操作日志查询。"""

from __future__ import annotations

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.db.models import AdminUser, OperationLog
from app.db.session import get_session
from app.schemas.system import OperationLog as LogOut
from app.schemas.system import OperationLogList

router = APIRouter(prefix="/admin", tags=["System"])

Session = Annotated[AsyncSession, Depends(get_session)]


@router.get("/logs", operation_id="adminListLogs", response_model=OperationLogList)
async def list_logs(
    session: Session,
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=100)] = 20,
    q: str | None = Query(default=None, max_length=100),
    user_id: int | None = None,
    action: str | None = None,
    date_from: Annotated[datetime | None, Query(alias="from")] = None,
    date_to: Annotated[datetime | None, Query(alias="to")] = None,
    _user: AdminUser = Depends(require("log:read")),
) -> OperationLogList:
    statement = select(OperationLog)
    if q:
        statement = statement.where(
            or_(func.lower(OperationLog.user_email).contains(q.lower()), func.lower(OperationLog.summary).contains(q.lower()))
        )
    if user_id is not None:
        statement = statement.where(OperationLog.user_id == user_id)
    if action:
        statement = statement.where(OperationLog.action == action)
    if date_from is not None:
        statement = statement.where(OperationLog.created_at >= date_from)
    if date_to is not None:
        statement = statement.where(OperationLog.created_at <= date_to)
    total = (await session.execute(select(func.count()).select_from(statement.subquery()))).scalar_one()
    rows = (
        (
            await session.execute(
                statement.order_by(OperationLog.created_at.desc(), OperationLog.id.desc()).offset((page - 1) * size).limit(size)
            )
        )
        .scalars()
        .all()
    )
    items = [
        LogOut(
            id=r.id,
            user_id=r.user_id,
            user_email=r.user_email,
            action=r.action,
            target_type=r.target_type,
            target_id=r.target_id,
            summary=r.summary,
            ip=str(r.ip) if r.ip is not None else None,
            user_agent=r.user_agent,
            created_at=r.created_at,
        )
        for r in rows
    ]
    return OperationLogList(items=items, total=total, page=page, size=size)
