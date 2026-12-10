"""公开只读接口与询盘提交。"""

from __future__ import annotations

import time
from collections import defaultdict
from typing import Any

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.db.models import Inquiry, PostCategory, Tag
from app.schemas.content import (
    OkResponse,
    PublicCategory,
    PublicEducation,
    PublicExperience,
    PublicHome,
    PublicHomeItem,
    PublicImage,
    PublicPostDetail,
    PublicPostPage,
    PublicPostSummary,
    PublicProfile,
    PublicResume,
    PublicResumePdf,
    PublicSkill,
    PublicTag,
    PublicWorkDetail,
    PublicWorkPage,
    PublicWorkSummary,
)
from app.db.session import get_session
from app.services.content import (
    current_resume,
    paginate,
    get_or_create_profile,
    is_visible,
    list_ordered,
    media_public,
    public_posts,
    public_works,
)
from app.services.notify import InquiryNotifier, NullInquiryNotifier

router = APIRouter(prefix="/public", tags=["public"])
_hits: dict[str, list[float]] = defaultdict(list)
notifier: InquiryNotifier = NullInquiryNotifier()


class InquiryBody(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    project_type: str = Field(alias="projectType")
    budget: str
    message: str = Field(min_length=1, max_length=4000)
    website: str = ""

    model_config = {"populate_by_name": True}


def _skill_out(skill: Any) -> PublicSkill:
    return PublicSkill(id=skill.id, name=skill.name, group_name=skill.group_name, featured=skill.featured)


def _profile_out(profile: Any, skills: list[Any]) -> PublicProfile:
    return PublicProfile(
        name=profile.name,
        headline=profile.headline,
        bio=profile.bio,
        location=profile.location,
        email=profile.email,
        skills=[_skill_out(skill) for skill in skills],
    )


def _tag_out(tag: Any) -> PublicTag:
    return PublicTag(slug=tag.slug, name=tag.name)


def _category_out(category: Any) -> PublicCategory | None:
    return None if category is None else PublicCategory(slug=category.slug, name=category.name)


def _image_out(media: Any) -> PublicImage | None:
    data = media_public(media)
    return None if data is None else PublicImage(id=data["id"], url=str(data["url"]), content_type=str(data["contentType"]))


@router.get("/resume", operation_id="getPublicResume", response_model=PublicResume)
async def resume(session: AsyncSession = Depends(get_session)) -> PublicResume:
    profile = await get_or_create_profile(session)
    from app.db.models import Education, Experience, Skill

    skills = await list_ordered(session, Skill)
    experiences = await list_ordered(session, Experience)
    educations = await list_ordered(session, Education)
    pdf = await current_resume(session)
    return PublicResume(
        profile=_profile_out(profile, [skill for skill in skills if skill.featured]),
        skills=[_skill_out(skill) for skill in skills],
        experiences=[
            PublicExperience(
                id=item.id,
                company=item.company,
                title=item.title,
                start_date=item.start_date,
                end_date=item.end_date,
                summary=item.summary,
            )
            for item in experiences
        ],
        educations=[
            PublicEducation(
                id=item.id,
                school=item.school,
                degree=item.degree,
                start_date=item.start_date,
                end_date=item.end_date,
                summary=item.summary,
            )
            for item in educations
        ],
        pdf=None if pdf is None else PublicResumePdf(label=pdf.label, url=f"/uploads/{pdf.media.stored_name}"),
    )


@router.get("/works", operation_id="listPublicWorks", response_model=PublicWorkPage)
async def works(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100, alias="pageSize"),
    session: AsyncSession = Depends(get_session),
) -> PublicWorkPage:
    rows, total = paginate(await public_works(session), page, page_size)
    items = [
        PublicWorkSummary(
            slug=row.slug,
            title=row.title,
            summary=row.summary,
            featured=row.featured,
            cover=_image_out(row.cover),
            tags=[_tag_out(tag) for tag in row.tags],
        )
        for row in rows
    ]
    return PublicWorkPage(items=items, total=total, page=page, page_size=page_size)


@router.get("/works/{slug}", operation_id="getPublicWork", response_model=PublicWorkDetail)
async def work_detail(slug: str, session: AsyncSession = Depends(get_session)) -> PublicWorkDetail:
    rows = await public_works(session)
    found = next((row for row in rows if row.slug == slug), None)
    if found is None or not is_visible(found.status, found.published_at):
        raise AppError(404, "not_found", "作品不存在")
    return PublicWorkDetail(
        slug=found.slug,
        title=found.title,
        summary=found.summary,
        role=found.role,
        process_md=found.process_md,
        result_md=found.result_md,
        links=found.links or [],
        meta_description=found.meta_description,
        cover=_image_out(found.cover),
        tags=[_tag_out(tag) for tag in found.tags],
    )


@router.get("/tags", operation_id="listPublicTags", response_model=list[PublicTag])
async def tags(session: AsyncSession = Depends(get_session)) -> list[PublicTag]:
    rows = (await session.scalars(select_tags())).all()
    return [PublicTag(slug=row.slug, name=row.name) for row in rows]


def select_tags() -> Any:
    return select(Tag).order_by(Tag.name)


@router.get("/posts", operation_id="listPublicPosts", response_model=PublicPostPage)
async def posts(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100, alias="pageSize"),
    session: AsyncSession = Depends(get_session),
) -> PublicPostPage:
    rows, total = paginate(await public_posts(session), page, page_size)
    items = [
        PublicPostSummary(
            slug=row.slug,
            title=row.title,
            summary=row.summary,
            published_at=row.published_at,
            category=_category_out(row.category),
            tags=[_tag_out(tag) for tag in row.tags],
        )
        for row in rows
    ]
    return PublicPostPage(items=items, total=total, page=page, page_size=page_size)


@router.get("/posts/{slug}", operation_id="getPublicPost", response_model=PublicPostDetail)
async def post_detail(slug: str, session: AsyncSession = Depends(get_session)) -> PublicPostDetail:
    rows = await public_posts(session)
    found = next((row for row in rows if row.slug == slug), None)
    if found is None:
        raise AppError(404, "not_found", "文章不存在")
    return PublicPostDetail(
        slug=found.slug,
        title=found.title,
        summary=found.summary,
        meta_description=found.meta_description,
        body_md=found.body_md,
        published_at=found.published_at,
        cover=_image_out(found.cover),
        category=_category_out(found.category),
        tags=[_tag_out(tag) for tag in found.tags],
    )


@router.get("/categories", operation_id="listPublicCategories", response_model=list[PublicCategory])
async def categories(session: AsyncSession = Depends(get_session)) -> list[PublicCategory]:
    rows = (await session.scalars(select(PostCategory).order_by(PostCategory.name))).all()
    return [PublicCategory(slug=row.slug, name=row.name) for row in rows]


@router.get("/home", operation_id="getPublicHome", response_model=PublicHome)
async def home(session: AsyncSession = Depends(get_session)) -> PublicHome:
    profile = await get_or_create_profile(session)
    from app.db.models import Skill

    skills = [skill for skill in await list_ordered(session, Skill) if skill.featured][:8]
    works = [row for row in await public_works(session) if row.featured][:3]
    posts = (await public_posts(session))[:3]
    return PublicHome(
        profile=_profile_out(profile, skills),
        works=[PublicHomeItem(slug=row.slug, title=row.title, summary=row.summary) for row in works],
        posts=[PublicHomeItem(slug=row.slug, title=row.title, summary=row.summary) for row in posts],
    )


@router.post("/inquiries", operation_id="createPublicInquiry", status_code=201, response_model=OkResponse)
async def create_inquiry(
    body: InquiryBody,
    request: Request,
    session: AsyncSession = Depends(get_session),
) -> OkResponse:
    if body.website.strip():
        return OkResponse(ok=True)
    key = request.client.host if request.client else "unknown"
    now = time.monotonic()
    recent = [stamp for stamp in _hits[key] if now - stamp < 3600]
    if len(recent) >= 5:
        raise AppError(429, "rate_limited", "提交过于频繁")
    recent.append(now)
    _hits[key] = recent
    row = Inquiry(
        name=body.name,
        email=str(body.email),
        project_type=body.project_type,
        budget=body.budget,
        message=body.message,
        status="new",
    )
    session.add(row)
    await session.commit()
    await notifier.notify(row.id)
    return OkResponse(ok=True)
