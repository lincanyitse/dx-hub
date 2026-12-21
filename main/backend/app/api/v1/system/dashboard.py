"""概览统计：内容数量、浏览统计与最近动态。"""

from __future__ import annotations

from datetime import UTC, datetime, time, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.db.models import AdminUser, Inquiry, OperationLog, PageView, Post, Resume, Work
from app.db.session import get_session
from app.schemas.system import (
    DailyViews,
    DashboardCounts,
    DashboardRecentInquiry,
    DashboardRecentLog,
    DashboardSummary,
    DashboardViews,
    SourceViews,
    TopContent,
)
from app.services.analytics import source_label

router = APIRouter(prefix="/admin", tags=["System"])

Session = Annotated[AsyncSession, Depends(get_session)]


async def _count(session: AsyncSession, model) -> int:
    return (await session.execute(select(func.count()).select_from(model))).scalar_one()


def _day_start(value: datetime) -> datetime:
    return datetime.combine(value.date(), time.min, tzinfo=UTC)


async def _view_stats(
    session: AsyncSession,
) -> tuple[DashboardViews, list[TopContent], list[TopContent], list[SourceViews], list[DailyViews]]:
    now = datetime.now(UTC)
    today_start = _day_start(now)
    week_start = today_start - timedelta(days=6)
    today = (await session.execute(select(func.count()).select_from(PageView).where(PageView.created_at >= today_start))).scalar_one()
    last_7 = (await session.execute(select(func.count()).select_from(PageView).where(PageView.created_at >= week_start))).scalar_one()
    total = (await session.execute(select(func.count()).select_from(PageView))).scalar_one()

    async def top(target_type: str) -> list[TopContent]:
        rows = (
            await session.execute(
                select(PageView.slug, func.max(PageView.title), func.count().label("n"))
                .where(PageView.target_type == target_type, PageView.created_at >= week_start)
                .group_by(PageView.slug)
                .order_by(func.count().desc(), PageView.slug)
                .limit(5)
            )
        ).all()
        return [TopContent(slug=slug, title=title or slug, views=count) for slug, title, count in rows]

    source_rows = (
        await session.execute(
            select(PageView.source, func.count().label("n"))
            .where(PageView.created_at >= week_start)
            .group_by(PageView.source)
            .order_by(func.count().desc(), PageView.source)
            .limit(8)
        )
    ).all()
    top_sources = [SourceViews(source=source, label=source_label(source), views=count) for source, count in source_rows]

    daily_rows = (
        await session.execute(
            select(func.date_trunc("day", PageView.created_at).label("d"), func.count())
            .where(PageView.created_at >= week_start)
            .group_by("d")
        )
    ).all()
    by_day = {d.date().isoformat(): n for d, n in daily_rows}
    daily = []
    for offset in range(6, -1, -1):
        day = (today_start - timedelta(days=offset)).date().isoformat()
        daily.append(DailyViews(date=day, count=by_day.get(day, 0)))
    return DashboardViews(today=today, last_7_days=last_7, total=total), await top("post"), await top("work"), top_sources, daily


@router.get("/dashboard", operation_id="adminDashboard", response_model=DashboardSummary)
async def dashboard(session: Session, _user: AdminUser = Depends(require("dashboard:read"))) -> DashboardSummary:
    works, posts, resumes, inquiries = (
        await _count(session, Work),
        await _count(session, Post),
        await _count(session, Resume),
        await _count(session, Inquiry),
    )
    recent_inquiries = (
        (await session.execute(select(Inquiry).order_by(Inquiry.created_at.desc(), Inquiry.id.desc()).limit(5))).scalars().all()
    )
    recent_logs = (
        (await session.execute(select(OperationLog).order_by(OperationLog.created_at.desc(), OperationLog.id.desc()).limit(5)))
        .scalars()
        .all()
    )
    views, top_posts, top_works, top_sources, daily_views = await _view_stats(session)
    return DashboardSummary(
        counts=DashboardCounts(works=works, posts=posts, resumes=resumes, inquiries=inquiries),
        recent_inquiries=[DashboardRecentInquiry(id=i.id, name=i.name, status=i.status, created_at=i.created_at) for i in recent_inquiries],
        recent_logs=[
            DashboardRecentLog(id=log.id, user_email=log.user_email, action=log.action, summary=log.summary, created_at=log.created_at)
            for log in recent_logs
        ],
        views=views,
        top_posts=top_posts,
        top_works=top_works,
        top_sources=top_sources,
        daily_views=daily_views,
    )
