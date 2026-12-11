"""后台简历接口：多份、单默认。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.errors import AppError
from app.db.models import AdminUser, Resume
from app.db.session import get_session
from app.schemas.content import ResumeCreate, ResumeDetail, ResumeList, ResumeUpdate
from app.services import logs
from app.services.serialize import resume_detail, resume_summary

router = APIRouter(prefix="/admin/resumes", tags=["Resumes"])

Session = Annotated[AsyncSession, Depends(get_session)]


async def _load(session: AsyncSession, resume_id: int) -> Resume:
    resume = await session.get(Resume, resume_id)
    if resume is None:
        raise AppError(404, "简历不存在")
    return resume


@router.get("", operation_id="adminListResumes", response_model=ResumeList)
async def list_resumes(session: Session, _user: AdminUser = Depends(require("resume:read"))) -> ResumeList:
    rows = (await session.execute(select(Resume).order_by(Resume.is_default.desc(), Resume.updated_at.desc()))).scalars().all()
    return ResumeList(items=[resume_summary(r) for r in rows])


@router.get("/{id}", operation_id="adminGetResume", response_model=ResumeDetail)
async def get_resume(id: int, session: Session, _user: AdminUser = Depends(require("resume:read"))) -> ResumeDetail:
    return resume_detail(await _load(session, id))


@router.post("", operation_id="adminCreateResume", status_code=201, response_model=ResumeDetail)
async def create_resume(
    body: ResumeCreate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("resume:write")),
) -> ResumeDetail:
    if (await session.execute(select(Resume.id).where(Resume.slug == body.slug).limit(1))).first():
        raise AppError(409, "slug 已存在")
    has_any = (await session.execute(select(func.count()).select_from(Resume))).scalar_one() > 0
    resume = Resume(**body.model_dump(), is_default=not has_any)
    session.add(resume)
    await logs.record(session, user=user, user_email=user.email, action="resume.create", summary=f"新建简历 {body.name}", request=request)
    await session.commit()
    await session.refresh(resume)
    return resume_detail(resume)


@router.patch("/{id}", operation_id="adminUpdateResume", response_model=ResumeDetail)
async def update_resume(
    id: int,
    body: ResumeUpdate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("resume:write")),
) -> ResumeDetail:
    resume = await _load(session, id)
    if body.slug is not None and body.slug != resume.slug:
        if (await session.execute(select(Resume.id).where(Resume.slug == body.slug, Resume.id != id).limit(1))).first():
            raise AppError(409, "slug 已存在")
    for field, value in body.model_dump(exclude_unset=True).items():
        if value is not None:
            setattr(resume, field, value.model_dump() if hasattr(value, "model_dump") else value)
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="resume.update",
        summary=f"更新简历 {resume.name}",
        target_type="resume",
        target_id=id,
        request=request,
    )
    await session.commit()
    await session.refresh(resume)
    return resume_detail(resume)


@router.delete("/{id}", operation_id="adminDeleteResume", status_code=204)
async def delete_resume(
    id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("resume:write")),
) -> Response:
    resume = await _load(session, id)
    if resume.is_default:
        others = (await session.execute(select(func.count()).select_from(Resume).where(Resume.id != id))).scalar_one()
        if others > 0:
            raise AppError(409, "默认简历不能直接删除，请先切换默认版本")
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="resume.delete",
        summary=f"删除简历 {resume.name}",
        target_type="resume",
        target_id=id,
        request=request,
    )
    await session.delete(resume)
    await session.commit()
    return Response(status_code=204)


@router.post("/{id}/default", operation_id="adminSetDefaultResume", response_model=ResumeDetail)
async def set_default(
    id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("resume:write")),
) -> ResumeDetail:
    resume = await _load(session, id)
    await session.execute(update(Resume).where(Resume.is_default.is_(True), Resume.id != id).values(is_default=False))
    resume.is_default = True
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="resume.set_default",
        summary=f"设为默认简历 {resume.name}",
        target_type="resume",
        target_id=id,
        request=request,
    )
    await session.commit()
    await session.refresh(resume)
    return resume_detail(resume)
