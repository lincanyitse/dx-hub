"""后台询盘接口。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.errors import AppError
from app.db.models import AdminUser, Inquiry, InquiryNote
from app.db.session import get_session
from app.schemas.common import InquiryStatus
from app.schemas.content import (
    InquiryCounts,
    InquiryDetail,
    InquiryList,
    InquiryNoteCreate,
    InquiryUpdate,
)
from app.schemas.content import InquiryNote as InquiryNoteOut
from app.services import logs

router = APIRouter(prefix="/admin/inquiries", tags=["Inquiries"])

Session = Annotated[AsyncSession, Depends(get_session)]


def _summary(inquiry: Inquiry) -> dict:
    return {
        "id": inquiry.id,
        "name": inquiry.name,
        "email": inquiry.email,
        "project_type": inquiry.project_type,
        "budget": inquiry.budget,
        "status": inquiry.status,
        "created_at": inquiry.created_at,
    }


def _detail(inquiry: Inquiry) -> InquiryDetail:
    return InquiryDetail(
        **_summary(inquiry),
        message=inquiry.message,
        notes=[InquiryNoteOut(id=n.id, body=n.body, created_at=n.created_at) for n in inquiry.notes],
    )


async def _load(session: AsyncSession, inquiry_id: int) -> Inquiry:
    inquiry = await session.get(Inquiry, inquiry_id)
    if inquiry is None:
        raise AppError(404, "询盘不存在")
    return inquiry


@router.get("", operation_id="adminListInquiries", response_model=InquiryList)
async def list_inquiries(
    session: Session,
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=100)] = 20,
    status: InquiryStatus | None = None,
    q: str | None = Query(default=None, max_length=100),
    _user: AdminUser = Depends(require("inquiry:read")),
) -> InquiryList:
    base = select(Inquiry)
    if q:
        base = base.where(or_(func.lower(Inquiry.name).contains(q.lower()), func.lower(Inquiry.email).contains(q.lower())))

    counts_statement = base.with_only_columns(Inquiry.status, func.count()).group_by(Inquiry.status)
    status_counts = dict((await session.execute(counts_statement)).all())
    counts = InquiryCounts(
        all=sum(status_counts.values()),
        new=status_counts.get("new", 0),
        following=status_counts.get("following", 0),
        won=status_counts.get("won", 0),
        closed=status_counts.get("closed", 0),
    )

    statement = base
    if status:
        statement = statement.where(Inquiry.status == status)
    total = (await session.execute(select(func.count()).select_from(statement.subquery()))).scalar_one()
    rows = (
        (await session.execute(statement.order_by(Inquiry.created_at.desc(), Inquiry.id.desc()).offset((page - 1) * size).limit(size)))
        .scalars()
        .all()
    )
    return InquiryList(items=[_summary(i) for i in rows], total=total, page=page, size=size, counts=counts)


@router.get("/{id}", operation_id="adminGetInquiry", response_model=InquiryDetail)
async def get_inquiry(id: int, session: Session, _user: AdminUser = Depends(require("inquiry:read"))) -> InquiryDetail:
    return _detail(await _load(session, id))


@router.patch("/{id}", operation_id="adminUpdateInquiry", response_model=InquiryDetail)
async def update_inquiry(
    id: int,
    body: InquiryUpdate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("inquiry:update")),
) -> InquiryDetail:
    inquiry = await _load(session, id)
    inquiry.status = body.status
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="inquiry.update_status",
        summary=f"询盘状态改为 {body.status}",
        target_type="inquiry",
        target_id=id,
        request=request,
    )
    await session.commit()
    await session.refresh(inquiry)
    return _detail(inquiry)


@router.post("/{id}/notes", operation_id="adminAddInquiryNote", status_code=201, response_model=InquiryNoteOut)
async def add_note(
    id: int,
    body: InquiryNoteCreate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("inquiry:update")),
) -> InquiryNoteOut:
    await _load(session, id)
    note = InquiryNote(inquiry_id=id, body=body.body)
    session.add(note)
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="inquiry.add_note",
        summary="添加询盘备注",
        target_type="inquiry",
        target_id=id,
        request=request,
    )
    await session.commit()
    await session.refresh(note)
    return InquiryNoteOut(id=note.id, body=note.body, created_at=note.created_at)
