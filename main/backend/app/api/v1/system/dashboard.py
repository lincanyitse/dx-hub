"""概览统计：内容数量与最近动态。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.db.models import AdminUser, Inquiry, OperationLog, Post, Resume, Work
from app.db.session import get_session
from app.schemas.system import (
    DashboardCounts,
    DashboardRecentInquiry,
    DashboardRecentLog,
    DashboardSummary,
)

router = APIRouter(prefix="/admin", tags=["System"])

Session = Annotated[AsyncSession, Depends(get_session)]


async def _count(session: AsyncSession, model) -> int:
    return (await session.execute(select(func.count()).select_from(model))).scalar_one()


@router.get("/dashboard", operation_id="adminDashboard", response_model=DashboardSummary)
async def dashboard(session: Session, _user: AdminUser = Depends(require("dashboard:read"))) -> DashboardSummary:
    works, posts, resumes, inquiries = (
        await _count(session, Work),
        await _count(session, Post),
        await _count(session, Resume),
        await _count(session, Inquiry),
    )
    recent_inquiries = (
        (await session.execute(select(Inquiry).order_by(Inquiry.created_at.desc(), Inquiry.id.desc()).limit(5)))
        .scalars()
        .all()
    )
    recent_logs = (
        (await session.execute(select(OperationLog).order_by(OperationLog.created_at.desc(), OperationLog.id.desc()).limit(5)))
        .scalars()
        .all()
    )
    return DashboardSummary(
        counts=DashboardCounts(works=works, posts=posts, resumes=resumes, inquiries=inquiries),
        recent_inquiries=[
            DashboardRecentInquiry(id=i.id, name=i.name, status=i.status, created_at=i.created_at) for i in recent_inquiries
        ],
        recent_logs=[
            DashboardRecentLog(id=log.id, user_email=log.user_email, action=log.action, summary=log.summary, created_at=log.created_at)
            for log in recent_logs
        ],
    )
