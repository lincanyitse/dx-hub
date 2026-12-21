"""模型 → schema 的转换与通用查询片段。"""

from __future__ import annotations

from datetime import UTC, datetime

from app.db.models import AdminUser, Category, Post, PostSeries, Resume, Role, Tag, Work
from app.schemas.content import Category as CategoryOut
from app.schemas.content import PostDetail as PostDetailOut
from app.schemas.content import PostSeriesOut as PostSeriesOutSchema
from app.schemas.content import PostSummary as PostSummaryOut
from app.schemas.content import ResumeDetail as ResumeDetailOut
from app.schemas.content import ResumeSummary as ResumeSummaryOut
from app.schemas.content import SeriesRef as SeriesRefOut
from app.schemas.content import Tag as TagOut
from app.schemas.content import WorkDetail as WorkDetailOut
from app.schemas.content import WorkGalleryItem as WorkGalleryItemOut
from app.schemas.content import WorkSummary as WorkSummaryOut
from app.schemas.users import RoleRef


def utc_now() -> datetime:
    return datetime.now(UTC)


def tag_out(tag: Tag) -> TagOut:
    return TagOut(id=tag.id, slug=tag.slug, name=tag.name, color=tag.color)


def category_out(category: Category) -> CategoryOut:
    return CategoryOut(id=category.id, slug=category.slug, name=category.name, sort_order=category.sort_order)


def work_summary(w: Work) -> WorkSummaryOut:
    return WorkSummaryOut(
        id=w.id,
        slug=w.slug,
        title=w.title,
        summary=w.summary,
        year=w.year,
        cover_url=w.cover_url,
        status=w.status,
        sort_order=w.sort_order,
        tags=[tag_out(t) for t in w.tags],
        published_at=w.published_at,
        created_at=w.created_at,
        updated_at=w.updated_at,
    )


def work_detail(w: Work) -> WorkDetailOut:
    return WorkDetailOut(
        **work_summary(w).model_dump(),
        body_md=w.body_md,
        role=w.role,
        tech_stack=list(w.tech_stack or []),
        gallery=[WorkGalleryItemOut(**g) for g in (w.gallery or [])],
        period=w.period,
        external_url=w.external_url,
        seo_title=w.seo_title,
        seo_description=w.seo_description,
    )


def series_out(s: PostSeries, post_count: int = 0) -> PostSeriesOutSchema:
    return PostSeriesOutSchema(
        id=s.id,
        slug=s.slug,
        title=s.title,
        summary=s.summary,
        cover_url=s.cover_url,
        status="completed" if s.status == "completed" else "ongoing",
        sort_order=s.sort_order,
        post_count=post_count,
        created_at=s.created_at,
        updated_at=s.updated_at,
    )


def post_summary(p: Post) -> PostSummaryOut:
    return PostSummaryOut(
        id=p.id,
        slug=p.slug,
        title=p.title,
        status=p.status,
        category=category_out(p.category) if p.category else None,
        tags=[tag_out(t) for t in p.tags],
        series_id=p.series_id,
        series_order=p.series_order,
        series=SeriesRefOut(slug=p.series.slug, title=p.series.title) if p.series else None,
        published_at=p.published_at,
        created_at=p.created_at,
        updated_at=p.updated_at,
    )


def post_detail(p: Post) -> PostDetailOut:
    return PostDetailOut(
        **post_summary(p).model_dump(),
        body_md=p.body_md,
        cover_url=p.cover_url,
        seo_title=p.seo_title,
        seo_description=p.seo_description,
    )


def resume_summary(r: Resume) -> ResumeSummaryOut:
    return ResumeSummaryOut(
        id=r.id,
        slug=r.slug,
        name=r.name,
        full_name=r.full_name,
        headline=r.headline,
        language=r.language,
        is_default=r.is_default,
        updated_at=r.updated_at,
    )


def resume_detail(r: Resume) -> ResumeDetailOut:
    return ResumeDetailOut(
        **resume_summary(r).model_dump(),
        email=r.email,
        location=r.location,
        summary=r.summary,
        content=r.content or {},
        pdf_url=r.pdf_url,
        created_at=r.created_at,
    )


def role_ref(role: Role) -> RoleRef:
    return RoleRef(id=role.id, code=role.code, name=role.name)


def user_summary(user: AdminUser) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "display_name": user.display_name,
        "status": user.status,
        "roles": [role_ref(r) for r in user.roles],
        "last_login_at": user.last_login_at,
        "created_at": user.created_at,
        "updated_at": user.updated_at,
    }
