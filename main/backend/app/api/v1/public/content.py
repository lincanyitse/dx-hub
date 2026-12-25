"""公开站只读接口与询盘提交。"""

from __future__ import annotations

import logging
import time
from collections import defaultdict
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import RedirectResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.db.models import (
    Category,
    DictItem,
    DictType,
    Inquiry,
    Media,
    PageTemplate,
    PageView,
    Post,
    PostSeries,
    Resume,
    SiteBuilderSettings,
    SystemVar,
    Tag,
    Work,
)
from app.db.session import get_session
from app.schemas.common import Items
from app.schemas.content import Category as CategoryOut
from app.schemas.content import (
    InquiryCreate,
    InquiryCreated,
    Neighbor,
    PostList,
    PublicPostDetail,
    PublicResume,
    PublicSeriesDetail,
    PublicWorkDetail,
    WorkList,
)
from app.schemas.content import Tag as TagOut
from app.schemas.page_templates import (
    PublicNavigationOut,
    PublicNavItem,
    PublicPageLayoutOut,
    PublicTemplateBrief,
    PublicTemplateBriefList,
)
from app.schemas.system import (
    PageViewCreate,
    PublicDictGroup,
    PublicDictItem,
    PublicDicts,
    PublicSiteInfo,
    PublicSystemVar,
    PublicSystemVars,
)
from app.services import page_layouts as page_layout_service
from app.services.analytics import normalize_source
from app.services.notify import notify_inquiry
from app.services.rate_limit import client_ip, limit_inquiry, limit_public
from app.services.serialize import (
    category_out,
    post_detail,
    post_summary,
    resume_detail,
    series_out,
    tag_out,
    utc_now,
    work_detail,
    work_summary,
)
from app.services.storage import resolve_storage_config, s3_private_redirect

router = APIRouter(prefix="/public", tags=["Public"])
logger = logging.getLogger(__name__)

Session = Annotated[AsyncSession, Depends(get_session)]
PageQuery = Annotated[int, Query(ge=1)]
SizeQuery = Annotated[int, Query(ge=1, le=100)]


def _public_works_statement():
    now = utc_now()
    return select(Work).where(Work.status == "published", Work.published_at <= now)


def _public_posts_statement():
    now = utc_now()
    return select(Post).where(Post.status == "published", Post.published_at <= now)


# ---- works ---------------------------------------------------------------


@router.get("/works", operation_id="publicListWorks", response_model=WorkList)
async def list_works(
    request: Request,
    session: Session,
    page: PageQuery = 1,
    size: SizeQuery = 100,
    tag: str | None = None,
) -> WorkList:
    limit_public(request)
    statement = _public_works_statement()
    if tag:
        statement = statement.where(Work.tags.any(Tag.slug == tag))
    total = (await session.execute(select(func.count()).select_from(statement.subquery()))).scalar_one()
    rows = (await session.execute(statement.order_by(Work.sort_order, Work.id).offset((page - 1) * size).limit(size))).scalars().all()
    return WorkList(items=[work_summary(w) for w in rows], total=total, page=page, size=size)


@router.get("/works/{slug}", operation_id="publicGetWork", response_model=PublicWorkDetail)
async def get_work(slug: str, session: Session) -> PublicWorkDetail:
    visible = list((await session.execute(_public_works_statement().order_by(Work.sort_order, Work.id))).scalars().all())
    index = next((i for i, w in enumerate(visible) if w.slug == slug), None)
    if index is None:
        raise AppError(404, "作品不存在")

    def neighbor(i: int) -> Neighbor | None:
        if 0 <= i < len(visible):
            return Neighbor(slug=visible[i].slug, title=visible[i].title)
        return None

    detail = work_detail(visible[index])
    return PublicWorkDetail(**detail.model_dump(), prev=neighbor(index - 1), next=neighbor(index + 1))


# ---- post series ---------------------------------------------------------


def _chapter_order():
    # 未填章节序号的排最后，再按发布时间与 id 正序，保证「左旧右新」。
    return (func.coalesce(Post.series_order, 2147483647), Post.published_at, Post.id)


def _series_posts_stmt(series_id: int):
    return _public_posts_statement().where(Post.series_id == series_id).order_by(*_chapter_order())


@router.get("/series", operation_id="publicListSeries", response_model=Items[PublicSeriesDetail])
async def list_series(request: Request, session: Session) -> Items[PublicSeriesDetail]:
    limit_public(request)
    series_rows = (await session.execute(select(PostSeries).order_by(PostSeries.sort_order, PostSeries.id))).scalars().all()
    items: list[PublicSeriesDetail] = []
    for s in series_rows:
        chapters = list((await session.execute(_series_posts_stmt(s.id))).scalars().all())
        if not chapters:
            continue
        latest = chapters[-1]
        items.append(
            PublicSeriesDetail(
                **series_out(s, len(chapters)).model_dump(),
                chapters=[post_summary(p) for p in chapters],
                latest=Neighbor(slug=latest.slug, title=latest.title),
            )
        )
    return Items(items=items)


@router.get("/series/{slug}", operation_id="publicGetSeries", response_model=PublicSeriesDetail)
async def get_series(slug: str, session: Session) -> PublicSeriesDetail:
    series = (await session.execute(select(PostSeries).where(PostSeries.slug == slug))).scalar_one_or_none()
    if series is None:
        raise AppError(404, "专栏不存在")
    chapters = list((await session.execute(_series_posts_stmt(series.id))).scalars().all())
    latest = chapters[-1] if chapters else None
    return PublicSeriesDetail(
        **series_out(series, len(chapters)).model_dump(),
        chapters=[post_summary(p) for p in chapters],
        latest=Neighbor(slug=latest.slug, title=latest.title) if latest else None,
    )


# ---- posts ---------------------------------------------------------------


@router.get("/posts", operation_id="publicListPosts", response_model=PostList)
async def list_posts(
    request: Request,
    session: Session,
    page: PageQuery = 1,
    size: SizeQuery = 100,
    category: str | None = None,
    tag: str | None = None,
    series: str | None = None,
) -> PostList:
    limit_public(request)
    statement = _public_posts_statement()
    if category:
        statement = statement.where(Post.category.has(Category.slug == category))
    if tag:
        statement = statement.where(Post.tags.any(Tag.slug == tag))
    if series:
        statement = statement.where(Post.series.has(PostSeries.slug == series))
    total = (await session.execute(select(func.count()).select_from(statement.subquery()))).scalar_one()
    rows = (
        (await session.execute(statement.order_by(Post.published_at.desc(), Post.id.desc()).offset((page - 1) * size).limit(size)))
        .scalars()
        .all()
    )
    return PostList(items=[post_summary(p) for p in rows], total=total, page=page, size=size)


@router.get("/posts/{slug}", operation_id="publicGetPost", response_model=PublicPostDetail)
async def get_post(slug: str, session: Session) -> PublicPostDetail:
    post = (await session.execute(_public_posts_statement().where(Post.slug == slug))).scalar_one_or_none()
    if post is None:
        raise AppError(404, "文章不存在")

    if post.series_id is not None:
        # 专栏/小说：严格按章节顺序正序切换，并返回同专栏完整目录。
        stmt = _series_posts_stmt(post.series_id)
    else:
        # 普通文章：左侧上一篇（较早发布），右侧下一篇（较晚发布）。
        stmt = _public_posts_statement().order_by(Post.published_at, Post.id)
    siblings = list((await session.execute(stmt)).scalars().all())

    index = next(i for i, p in enumerate(siblings) if p.id == post.id)

    def neighbor(i: int) -> Neighbor | None:
        if 0 <= i < len(siblings):
            return Neighbor(slug=siblings[i].slug, title=siblings[i].title)
        return None

    chapters = [Neighbor(slug=p.slug, title=p.title) for p in siblings] if post.series_id is not None else []
    detail = post_detail(post)
    return PublicPostDetail(**detail.model_dump(), prev=neighbor(index - 1), next=neighbor(index + 1), chapters=chapters)


# ---- resumes -------------------------------------------------------------


def _public_resume(resume: Resume, site_default: bool) -> PublicResume:
    return PublicResume(**resume_detail(resume).model_dump(), is_site_default=site_default)


@router.get("/resume", operation_id="publicGetDefaultResume", response_model=PublicResume)
async def get_default_resume(session: Session) -> PublicResume:
    resume = (await session.execute(select(Resume).where(Resume.is_default.is_(True)).limit(1))).scalar_one_or_none()
    if resume is None:
        raise AppError(404, "尚未设置默认简历")
    return _public_resume(resume, True)


@router.get("/resumes/{slug}", operation_id="publicGetResumeBySlug", response_model=PublicResume)
async def get_resume(slug: str, session: Session) -> PublicResume:
    resume = (await session.execute(select(Resume).where(Resume.slug == slug).limit(1))).scalar_one_or_none()
    if resume is None:
        raise AppError(404, "简历不存在")
    return _public_resume(resume, resume.is_default)


@router.get("/navigation", operation_id="publicGetNavigation", response_model=PublicNavigationOut)
async def get_navigation(request: Request, session: Session) -> PublicNavigationOut:
    limit_public(request)
    await page_layout_service.ensure_default_nav_items(session)
    admin_items = await page_layout_service.list_site_nav_out(session)

    return PublicNavigationOut(
        items=[
            PublicNavItem(label=item.label, url=item.url, target_blank=item.target_blank)
            for item in admin_items
            if item.enabled
        ]
    )


@router.get("/page-templates", operation_id="publicListPageTemplates", response_model=PublicTemplateBriefList)
async def list_page_templates(request: Request, session: Session) -> PublicTemplateBriefList:
    limit_public(request)
    for page_key in page_layout_service.PAGE_KEYS:
        await page_layout_service.ensure_default_template(session, page_key)
    rows = (await session.execute(select(PageTemplate).order_by(PageTemplate.id))).scalars().all()
    return PublicTemplateBriefList(items=[PublicTemplateBrief(code=t.code, name=t.name) for t in rows])


@router.get("/page-layout", operation_id="publicGetPageLayout", response_model=PublicPageLayoutOut)
async def get_page_layout(
    request: Request,
    session: Session,
    page: Literal["home", "blog"] | None = None,
    code: str | None = None,
) -> PublicPageLayoutOut:
    limit_public(request)
    if (page is None) == (code is None):
        raise AppError(422, "page 与 code 需二选一传入")
    if page is not None:
        await page_layout_service.ensure_default_template(session, page)
        tpl = (
            await session.execute(
                select(PageTemplate).where(PageTemplate.page_key == page, PageTemplate.is_active.is_(True))
            )
        ).scalar_one_or_none()
        if tpl is None:
            raise AppError(404, "未找到当前启用的模板")
    else:
        tpl = (
            await session.execute(select(PageTemplate).where(PageTemplate.code == code))
        ).scalar_one_or_none()
        if tpl is None:
            raise AppError(404, "模板不存在")
    return await page_layout_service.build_public_layout(session, tpl)


# ---- taxonomy ------------------------------------------------------------


@router.get("/categories", operation_id="publicListCategories", response_model=Items[CategoryOut])
async def list_categories(request: Request, session: Session) -> dict:
    limit_public(request)
    rows = (await session.execute(select(Category).order_by(Category.sort_order, Category.id))).scalars().all()
    return {"items": [category_out(c) for c in rows]}


@router.get("/tags", operation_id="publicListTags", response_model=Items[TagOut])
async def list_tags(request: Request, session: Session) -> dict:
    limit_public(request)
    rows = (await session.execute(select(Tag).order_by(Tag.id))).scalars().all()
    return {"items": [tag_out(t) for t in rows]}


# ---- dicts ---------------------------------------------------------------


@router.get("/dicts", operation_id="publicListDicts", response_model=PublicDicts)
async def list_dicts(request: Request, session: Session) -> PublicDicts:
    limit_public(request)
    types = (await session.execute(select(DictType).where(DictType.status == "enabled").order_by(DictType.id))).scalars().all()
    groups: list[PublicDictGroup] = []
    for dict_type in types:
        items = (
            (
                await session.execute(
                    select(DictItem)
                    .where(DictItem.type_id == dict_type.id, DictItem.status == "enabled")
                    .order_by(DictItem.sort_order, DictItem.id)
                )
            )
            .scalars()
            .all()
        )
        groups.append(
            PublicDictGroup(
                code=dict_type.code,
                name=dict_type.name,
                items=[PublicDictItem(value=i.value, label=i.label, is_default=i.is_default) for i in items],
            )
        )
    return PublicDicts(items=groups)


@router.get("/system-vars", operation_id="publicListSystemVars", response_model=PublicSystemVars)
async def list_system_vars(request: Request, session: Session) -> PublicSystemVars:
    limit_public(request)
    rows = (
        (
            await session.execute(
                select(SystemVar)
                .where(SystemVar.status == "enabled", SystemVar.is_public.is_(True))
                .order_by(SystemVar.sort_order, SystemVar.id)
            )
        )
        .scalars()
        .all()
    )
    return PublicSystemVars(items=[PublicSystemVar(code=r.code, value=r.value) for r in rows])


@router.get("/site-info", operation_id="publicGetSiteInfo", response_model=PublicSiteInfo)
async def get_site_info(request: Request, session: Session) -> PublicSiteInfo:
    limit_public(request)
    row = (await session.execute(select(SiteBuilderSettings).order_by(SiteBuilderSettings.id).limit(1))).scalar_one_or_none()
    enabled = row.site_enabled if row is not None else get_settings().public_site_enabled
    return PublicSiteInfo(site_enabled=enabled)


# ---- page views ----------------------------------------------------------

_VIEW_DEDUPE_SECONDS = 60
_view_seen: dict[tuple[str, str, str], float] = defaultdict(float)


def _record_view_seen(ip: str, target_type: str, slug: str, now: float) -> bool:
    """同一 IP 对同一内容 60 秒内只计一次；返回是否应记录。"""
    key = (ip, target_type, slug)
    if now - _view_seen.get(key, 0.0) < _VIEW_DEDUPE_SECONDS:
        return False
    _view_seen[key] = now
    if len(_view_seen) > 20_000:
        for stale in [k for k, ts in _view_seen.items() if now - ts >= _VIEW_DEDUPE_SECONDS]:
            del _view_seen[stale]
    return True


def reset_view_dedupe() -> None:
    _view_seen.clear()


@router.post("/pageviews", operation_id="publicTrackPageView", status_code=204)
async def track_page_view(
    body: PageViewCreate,
    request: Request,
    session: Session,
) -> Response:
    limit_public(request)
    ip = client_ip(request) or "unknown"
    if not _record_view_seen(ip, body.target_type, body.slug, time.monotonic()):
        return Response(status_code=204)
    now = utc_now()
    if body.target_type == "post":
        post = (
            await session.execute(select(Post).where(Post.slug == body.slug, Post.status == "published", Post.published_at <= now))
        ).scalar_one_or_none()
        target_id, title, path = (post.id, post.title, f"/blog/{body.slug}/") if post is not None else (None, None, None)
    else:
        work = (
            await session.execute(select(Work).where(Work.slug == body.slug, Work.status == "published", Work.published_at <= now))
        ).scalar_one_or_none()
        target_id, title, path = (work.id, work.title, f"/works/{body.slug}/") if work is not None else (None, None, None)
    if target_id is None or title is None or path is None:
        # 草稿或不存在的内容静默忽略，不暴露存在性。
        return Response(status_code=204)
    source, referrer = normalize_source(body.referrer, body.utm_source, request.headers.get("host"))
    session.add(
        PageView(
            target_type=body.target_type,
            target_id=target_id,
            slug=body.slug,
            title=title,
            path=path,
            source=source,
            referrer=referrer,
        )
    )
    await session.commit()
    return Response(status_code=204)


# ---- media redirect ------------------------------------------------------


@router.get("/media/{id}", operation_id="publicGetMediaRedirect", status_code=302)
async def get_media_redirect(
    id: int,
    session: Session,
    settings: Settings = Depends(get_settings),
) -> RedirectResponse:
    """私有 S3 媒体实时签发短效预签名 URL 并 302 跳转；签名纯本地计算，不套用询盘限流。"""
    asset = await session.get(Media, id)
    if asset is None:
        raise AppError(404, "媒体不存在")
    if asset.storage == "s3":
        config = await resolve_storage_config(session, settings)
        url, cache_control = s3_private_redirect(config, asset.stored_name)
        return RedirectResponse(url=url, status_code=302, headers={"Cache-Control": cache_control})
    return RedirectResponse(url=f"/uploads/{asset.stored_name}", status_code=302)


# ---- inquiry -------------------------------------------------------------


@router.post("/inquiries", operation_id="publicCreateInquiry", status_code=201, response_model=InquiryCreated)
async def create_inquiry(request: Request, body: InquiryCreate, session: Session) -> InquiryCreated:
    limit_inquiry(request)
    if body.website.strip():
        logger.info("inquiry honeypot triggered, dropping silently")
        return InquiryCreated(id=0, created_at=utc_now())
    inquiry = Inquiry(**body.model_dump(exclude={"website"}))
    session.add(inquiry)
    await session.commit()
    await session.refresh(inquiry)
    site_name = (
        await session.execute(select(SystemVar.value).where(SystemVar.code == "site.name", SystemVar.status == "enabled"))
    ).scalar_one_or_none() or "dx-hub"
    await notify_inquiry(get_settings(), inquiry, site_name=site_name)
    return InquiryCreated(id=inquiry.id, created_at=inquiry.created_at)
