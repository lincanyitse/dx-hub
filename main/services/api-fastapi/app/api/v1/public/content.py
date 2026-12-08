"""公开只读接口与询盘提交。"""

from __future__ import annotations

import time
from collections import defaultdict
from typing import Any

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.db.models import Inquiry, PostCategory, Tag
from app.db.session import get_session
from app.services.content import (
    current_resume,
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


def _profile_out(profile: Any, skills: list[Any]) -> dict[str, object]:
    return {
        "name": profile.name,
        "headline": profile.headline,
        "bio": profile.bio,
        "location": profile.location,
        "email": profile.email,
        "skills": [
            {"id": skill.id, "name": skill.name, "groupName": skill.group_name, "featured": skill.featured}
            for skill in skills
        ],
    }


@router.get("/resume", operation_id="getPublicResume")
async def resume(session: AsyncSession = Depends(get_session)) -> dict[str, object]:
    profile = await get_or_create_profile(session)
    from app.db.models import Education, Experience, Skill

    skills = await list_ordered(session, Skill)
    experiences = await list_ordered(session, Experience)
    educations = await list_ordered(session, Education)
    pdf = await current_resume(session)
    return {
        "profile": _profile_out(profile, [skill for skill in skills if skill.featured]),
        "skills": [
            {"id": skill.id, "name": skill.name, "groupName": skill.group_name, "featured": skill.featured}
            for skill in skills
        ],
        "experiences": [
            {
                "id": item.id,
                "company": item.company,
                "title": item.title,
                "startDate": item.start_date,
                "endDate": item.end_date,
                "summary": item.summary,
            }
            for item in experiences
        ],
        "educations": [
            {
                "id": item.id,
                "school": item.school,
                "degree": item.degree,
                "startDate": item.start_date,
                "endDate": item.end_date,
                "summary": item.summary,
            }
            for item in educations
        ],
        "pdf": None if pdf is None else {"label": pdf.label, "url": f"/uploads/{pdf.media.stored_name}"},
    }


@router.get("/works", operation_id="listPublicWorks")
async def works(session: AsyncSession = Depends(get_session)) -> dict[str, object]:
    rows = await public_works(session)
    items = [
        {
            "slug": row.slug,
            "title": row.title,
            "summary": row.summary,
            "featured": row.featured,
            "cover": media_public(row.cover),
            "tags": [{"slug": tag.slug, "name": tag.name} for tag in row.tags],
        }
        for row in rows
    ]
    return {"items": items, "total": len(items), "page": 1, "pageSize": 100}


@router.get("/works/{slug}", operation_id="getPublicWork")
async def work_detail(slug: str, session: AsyncSession = Depends(get_session)) -> dict[str, object]:
    rows = await public_works(session)
    found = next((row for row in rows if row.slug == slug), None)
    if found is None or not is_visible(found.status, found.published_at):
        raise AppError(404, "not_found", "作品不存在")
    return {
        "slug": found.slug,
        "title": found.title,
        "summary": found.summary,
        "role": found.role,
        "processMd": found.process_md,
        "resultMd": found.result_md,
        "links": found.links or [],
        "metaDescription": found.meta_description,
        "cover": media_public(found.cover),
        "tags": [{"slug": tag.slug, "name": tag.name} for tag in found.tags],
    }


@router.get("/tags", operation_id="listPublicTags")
async def tags(session: AsyncSession = Depends(get_session)) -> list[dict[str, object]]:
    rows = (await session.scalars(select_tags())).all()
    return [{"slug": row.slug, "name": row.name} for row in rows]


def select_tags() -> Any:
    return select(Tag).order_by(Tag.name)


@router.get("/posts", operation_id="listPublicPosts")
async def posts(session: AsyncSession = Depends(get_session)) -> dict[str, object]:
    rows = await public_posts(session)
    items = [
        {
            "slug": row.slug,
            "title": row.title,
            "summary": row.summary,
            "publishedAt": row.published_at,
            "category": None if row.category is None else {"slug": row.category.slug, "name": row.category.name},
            "tags": [{"slug": tag.slug, "name": tag.name} for tag in row.tags],
        }
        for row in rows
    ]
    return {"items": items, "total": len(items), "page": 1, "pageSize": 20}


@router.get("/posts/{slug}", operation_id="getPublicPost")
async def post_detail(slug: str, session: AsyncSession = Depends(get_session)) -> dict[str, object]:
    rows = await public_posts(session)
    found = next((row for row in rows if row.slug == slug), None)
    if found is None:
        raise AppError(404, "not_found", "文章不存在")
    return {
        "slug": found.slug,
        "title": found.title,
        "summary": found.summary,
        "metaDescription": found.meta_description,
        "bodyMd": found.body_md,
        "publishedAt": found.published_at,
        "cover": media_public(found.cover),
        "category": None if found.category is None else {"slug": found.category.slug, "name": found.category.name},
        "tags": [{"slug": tag.slug, "name": tag.name} for tag in found.tags],
    }


@router.get("/categories", operation_id="listPublicCategories")
async def categories(session: AsyncSession = Depends(get_session)) -> list[dict[str, object]]:
    rows = (await session.scalars(select(PostCategory).order_by(PostCategory.name))).all()
    return [{"slug": row.slug, "name": row.name} for row in rows]


@router.get("/home", operation_id="getPublicHome")
async def home(session: AsyncSession = Depends(get_session)) -> dict[str, object]:
    profile = await get_or_create_profile(session)
    from app.db.models import Skill

    skills = [skill for skill in await list_ordered(session, Skill) if skill.featured][:8]
    works = [row for row in await public_works(session) if row.featured][:3]
    posts = (await public_posts(session))[:3]
    return {
        "profile": _profile_out(profile, skills),
        "works": [{"slug": row.slug, "title": row.title, "summary": row.summary} for row in works],
        "posts": [{"slug": row.slug, "title": row.title, "summary": row.summary} for row in posts],
    }


@router.post("/inquiries", operation_id="createPublicInquiry", status_code=201)
async def create_inquiry(
    body: InquiryBody,
    request: Request,
    session: AsyncSession = Depends(get_session),
) -> dict[str, bool]:
    if body.website.strip():
        return {"ok": True}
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
    return {"ok": True}
