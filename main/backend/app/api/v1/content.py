"""后台内容接口：分类、标签、作品、文章。"""

from __future__ import annotations

import re
from datetime import timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.errors import AppError
from app.db.models import AdminUser, Post, PostSeries, Work
from app.db.models import Category as CategoryModel
from app.db.models import Tag as TagModel
from app.db.session import get_session
from app.schemas.common import ContentStatus, Items, PostStatusFilter
from app.schemas.content import Category as CategoryOut
from app.schemas.content import (
    CategoryInput,
    PostBatchUpdateRequest,
    PostBatchUpdateResult,
    PostCreate,
    PostDetail,
    PostImportItem,
    PostImportRequest,
    PostImportResult,
    PostInput,
    PostList,
    PostSeriesInput,
    PostSeriesOut,
    PostSeriesUpdate,
    PostUpdate,
    TagInput,
    WorkCreate,
    WorkDetail,
    WorkList,
    WorkUpdate,
)
from app.schemas.content import Tag as TagOut
from app.services import logs, site_builder
from app.services.authz import effective_permissions, has_permission
from app.services.repository import ensure_unique, load_or_404
from app.services.serialize import (
    category_out,
    post_detail,
    post_summary,
    series_out,
    tag_out,
    utc_now,
    work_detail,
    work_summary,
)

router = APIRouter(prefix="/admin", tags=["Content"])

Session = Annotated[AsyncSession, Depends(get_session)]
PageQuery = Annotated[int, Query(ge=1, description="页码")]
SizeQuery = Annotated[int, Query(ge=1, le=100, description="每页条数")]


async def _tags(session: AsyncSession, ids: list[int]) -> list[TagModel]:
    if not ids:
        return []
    found = (await session.execute(select(TagModel).where(TagModel.id.in_(ids)))).scalars().all()
    return list(found)


def _like(column, q: str):
    return func.lower(column).contains(q.lower())


# ---- categories ----------------------------------------------------------


@router.get("/categories", operation_id="adminListCategories", response_model=Items[CategoryOut])
async def list_categories(session: Session, _user: AdminUser = Depends(require("taxonomy:read"))) -> dict:
    rows = (await session.execute(select(CategoryModel).order_by(CategoryModel.sort_order, CategoryModel.id))).scalars().all()
    return {"items": [category_out(c) for c in rows]}


@router.post("/categories", operation_id="adminCreateCategory", status_code=201, response_model=CategoryOut)
async def create_category(
    body: CategoryInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("taxonomy:write")),
) -> CategoryOut:
    if (await session.execute(select(CategoryModel).where(or_(CategoryModel.slug == body.slug, CategoryModel.name == body.name)))).first():
        raise AppError(409, "分类 slug 或名称已存在")
    category = CategoryModel(slug=body.slug, name=body.name, sort_order=body.sort_order or 0)
    session.add(category)
    await logs.record(session, user=user, user_email=user.email, action="category.create", summary=f"新建分类 {body.name}", request=request)
    await site_builder.commit_and_notify(session)
    await session.refresh(category)
    return category_out(category)


async def _load_category(session: AsyncSession, category_id: int) -> CategoryModel:
    return await load_or_404(session, CategoryModel, category_id, "分类")


@router.patch("/categories/{id}", operation_id="adminUpdateCategory", response_model=CategoryOut)
async def update_category(
    id: int,
    body: CategoryInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("taxonomy:write")),
) -> CategoryOut:
    category = await _load_category(session, id)
    duplicate = (
        await session.execute(
            select(CategoryModel).where(CategoryModel.id != id, or_(CategoryModel.slug == body.slug, CategoryModel.name == body.name))
        )
    ).first()
    if duplicate:
        raise AppError(409, "分类 slug 或名称已存在")
    category.slug, category.name = body.slug, body.name
    if body.sort_order is not None:
        category.sort_order = body.sort_order
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="category.update",
        summary=f"更新分类 {body.name}",
        target_type="category",
        target_id=id,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    return category_out(category)


@router.delete("/categories/{id}", operation_id="adminDeleteCategory", status_code=204)
async def delete_category(
    id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("taxonomy:write")),
) -> Response:
    category = await _load_category(session, id)
    referenced = (await session.execute(select(Post.id).where(Post.category_id == id).limit(1))).first()
    if referenced:
        raise AppError(409, "分类下还有文章，不能删除")
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="category.delete",
        summary=f"删除分类 {category.name}",
        target_type="category",
        target_id=id,
        request=request,
    )
    await session.delete(category)
    await site_builder.commit_and_notify(session)
    return Response(status_code=204)


# ---- tags ----------------------------------------------------------------


@router.get("/tags", operation_id="adminListTags", response_model=Items[TagOut])
async def list_tags(
    session: Session,
    q: str | None = Query(default=None, max_length=100),
    _user: AdminUser = Depends(require("taxonomy:read")),
) -> dict:
    statement = select(TagModel).order_by(TagModel.id)
    if q:
        statement = statement.where(or_(_like(TagModel.name, q), _like(TagModel.slug, q)))
    rows = (await session.execute(statement)).scalars().all()
    return {"items": [tag_out(t) for t in rows]}


@router.post("/tags", operation_id="adminCreateTag", status_code=201, response_model=TagOut)
async def create_tag(
    body: TagInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("taxonomy:write")),
) -> TagOut:
    if (await session.execute(select(TagModel).where(or_(TagModel.slug == body.slug, TagModel.name == body.name)))).first():
        raise AppError(409, "标签 slug 或名称已存在")
    tag = TagModel(slug=body.slug, name=body.name, color=body.color)
    session.add(tag)
    await logs.record(session, user=user, user_email=user.email, action="tag.create", summary=f"新建标签 {body.name}", request=request)
    await site_builder.commit_and_notify(session)
    await session.refresh(tag)
    return tag_out(tag)


async def _load_tag(session: AsyncSession, tag_id: int) -> TagModel:
    return await load_or_404(session, TagModel, tag_id, "标签")


@router.patch("/tags/{id}", operation_id="adminUpdateTag", response_model=TagOut)
async def update_tag(
    id: int,
    body: TagInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("taxonomy:write")),
) -> TagOut:
    tag = await _load_tag(session, id)
    duplicate = (
        await session.execute(select(TagModel).where(TagModel.id != id, or_(TagModel.slug == body.slug, TagModel.name == body.name)))
    ).first()
    if duplicate:
        raise AppError(409, "标签 slug 或名称已存在")
    tag.slug, tag.name, tag.color = body.slug, body.name, body.color
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="tag.update",
        summary=f"更新标签 {body.name}",
        target_type="tag",
        target_id=id,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    return tag_out(tag)


@router.delete("/tags/{id}", operation_id="adminDeleteTag", status_code=204)
async def delete_tag(
    id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("taxonomy:write")),
) -> Response:
    tag = await _load_tag(session, id)
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="tag.delete",
        summary=f"删除标签 {tag.name}",
        target_type="tag",
        target_id=id,
        request=request,
    )
    await session.delete(tag)
    await site_builder.commit_and_notify(session)
    return Response(status_code=204)


# ---- works ---------------------------------------------------------------


def _apply_work(body: WorkUpdate, work: Work) -> None:
    for field in (
        "title",
        "slug",
        "summary",
        "body_md",
        "cover_url",
        "year",
        "role",
        "tech_stack",
        "period",
        "external_url",
        "sort_order",
        "seo_title",
        "seo_description",
    ):
        value = getattr(body, field)
        if value is not None:
            setattr(work, field, value)
    if body.gallery is not None:
        work.gallery = [g.model_dump() for g in body.gallery]
    if body.status is not None:
        work.status = body.status
        if body.status == "published" and work.published_at is None:
            work.published_at = utc_now()
    if body.published_at is not None:
        work.published_at = body.published_at


async def _unique_slug(session: AsyncSession, model, slug: str, exclude_id: int | None = None) -> None:
    await ensure_unique(session, model.slug, slug, exclude_id=exclude_id, model=model, message="slug 已存在")


@router.get("/works", operation_id="adminListWorks", response_model=WorkList)
async def list_works(
    session: Session,
    page: PageQuery = 1,
    size: SizeQuery = 20,
    status: ContentStatus | None = None,
    q: str | None = Query(default=None, max_length=100),
    tag: str | None = None,
    _user: AdminUser = Depends(require("work:read")),
) -> WorkList:
    statement = select(Work)
    if status:
        statement = statement.where(Work.status == status)
    if q:
        statement = statement.where(or_(_like(Work.title, q), _like(Work.summary, q)))
    if tag:
        statement = statement.where(Work.tags.any(TagModel.slug == tag))
    total = (await session.execute(select(func.count()).select_from(statement.subquery()))).scalar_one()
    rows = (await session.execute(statement.order_by(Work.sort_order, Work.id).offset((page - 1) * size).limit(size))).scalars().all()
    return WorkList(items=[work_summary(w) for w in rows], total=total, page=page, size=size)


@router.get("/works/{id}", operation_id="adminGetWork", response_model=WorkDetail)
async def get_work(id: int, session: Session, _user: AdminUser = Depends(require("work:read"))) -> WorkDetail:
    work = await session.get(Work, id)
    if work is None:
        raise AppError(404, "作品不存在")
    return work_detail(work)


@router.post("/works", operation_id="adminCreateWork", status_code=201, response_model=WorkDetail)
async def create_work(
    body: WorkCreate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("work:write")),
) -> WorkDetail:
    await _unique_slug(session, Work, body.slug)
    work = Work(slug=body.slug, title=body.title)
    _apply_work(WorkUpdate(**body.model_dump(exclude={"tag_ids"})), work)
    if body.tag_ids:
        work.tags = await _tags(session, body.tag_ids)
    session.add(work)
    await logs.record(session, user=user, user_email=user.email, action="work.create", summary=f"新建作品 {body.title}", request=request)
    await site_builder.commit_and_notify(session)
    await session.refresh(work)
    return work_detail(work)


@router.patch("/works/{id}", operation_id="adminUpdateWork", response_model=WorkDetail)
async def update_work(
    id: int,
    body: WorkUpdate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("work:write")),
) -> WorkDetail:
    work = await session.get(Work, id)
    if work is None:
        raise AppError(404, "作品不存在")
    if body.slug is not None:
        await _unique_slug(session, Work, body.slug, exclude_id=id)
    _apply_work(body, work)
    if body.tag_ids is not None:
        work.tags = await _tags(session, body.tag_ids)
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="work.update",
        summary=f"更新作品 {work.title}",
        target_type="work",
        target_id=id,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    await session.refresh(work)
    return work_detail(work)


@router.delete("/works/{id}", operation_id="adminDeleteWork", status_code=204)
async def delete_work(
    id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("work:write")),
) -> Response:
    work = await session.get(Work, id)
    if work is None:
        raise AppError(404, "作品不存在")
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="work.delete",
        summary=f"删除作品 {work.title}",
        target_type="work",
        target_id=id,
        request=request,
    )
    await session.delete(work)
    await site_builder.commit_and_notify(session)
    return Response(status_code=204)


# ---- post series ---------------------------------------------------------


@router.get("/series", operation_id="adminListSeries", response_model=Items[PostSeriesOut])
async def list_series(session: Session, _user: AdminUser = Depends(require("post:read"))) -> Items[PostSeriesOut]:
    rows = (await session.execute(select(PostSeries).order_by(PostSeries.sort_order, PostSeries.id))).scalars().all()
    count_stmt = select(Post.series_id, func.count(Post.id)).where(Post.series_id.is_not(None)).group_by(Post.series_id)
    counts = dict((await session.execute(count_stmt)).all())
    return Items(items=[series_out(s, counts.get(s.id, 0)) for s in rows])


@router.post("/series", operation_id="adminCreateSeries", status_code=201, response_model=PostSeriesOut)
async def create_series(
    body: PostSeriesInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("post:write")),
) -> PostSeriesOut:
    await ensure_unique(session, PostSeries.slug, body.slug, message="专栏 slug 已存在")
    row = PostSeries(**body.model_dump())
    session.add(row)
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="series.create",
        summary=f"新建专栏 {row.title}",
        target_type="post_series",
        request=request,
    )
    await site_builder.commit_and_notify(session)
    await session.refresh(row)
    return series_out(row)


@router.patch("/series/{id}", operation_id="adminUpdateSeries", response_model=PostSeriesOut)
async def update_series(
    id: int,
    body: PostSeriesUpdate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("post:write")),
) -> PostSeriesOut:
    row = await load_or_404(session, PostSeries, id, "专栏")
    if body.slug is not None and body.slug != row.slug:
        await ensure_unique(session, PostSeries.slug, body.slug, exclude_id=id, message="专栏 slug 已存在")
    for field in ("slug", "title", "summary", "cover_url", "status", "sort_order"):
        if field in body.model_fields_set:
            setattr(row, field, getattr(body, field))
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="series.update",
        summary=f"更新专栏 {row.title}",
        target_type="post_series",
        target_id=id,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    await session.refresh(row)
    count = (await session.execute(select(func.count(Post.id)).where(Post.series_id == id))).scalar_one()
    return series_out(row, count)


@router.delete("/series/{id}", operation_id="adminDeleteSeries", status_code=204)
async def delete_series(
    id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("post:write")),
) -> Response:
    row = await load_or_404(session, PostSeries, id, "专栏")
    # 仅解除文章关联，不删除文章；FK ON DELETE SET NULL 在数据库层兜底。
    await session.execute(update(Post).where(Post.series_id == id).values(series_id=None, series_order=None))
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="series.delete",
        summary=f"删除专栏 {row.title}",
        target_type="post_series",
        target_id=id,
        request=request,
    )
    await session.delete(row)
    await site_builder.commit_and_notify(session)
    return Response(status_code=204)


# ---- posts ---------------------------------------------------------------


async def _load_category_for(session: AsyncSession, category_id: int | None) -> None:
    if category_id is not None and await session.get(CategoryModel, category_id) is None:
        raise AppError(422, "分类不存在")


async def _load_series_for(session: AsyncSession, series_id: int | None) -> None:
    if series_id is not None and await session.get(PostSeries, series_id) is None:
        raise AppError(422, "专栏不存在")


def _apply_series(body: PostInput, post: Post) -> None:
    if "series_id" in body.model_fields_set:
        post.series_id = body.series_id
        if body.series_id is None and "series_order" not in body.model_fields_set:
            post.series_order = None
    if "series_order" in body.model_fields_set:
        post.series_order = body.series_order


def _apply_post(body: PostUpdate, post: Post) -> None:
    for field in ("title", "slug", "body_md", "cover_url", "category_id", "seo_title", "seo_description"):
        value = getattr(body, field)
        if value is not None:
            setattr(post, field, value)
    if body.published_at is not None:
        post.published_at = body.published_at
    if body.status is not None:
        post.status = body.status
        if body.status == "published" and post.published_at is None:
            post.published_at = utc_now()


def _require_publish_permission(user: AdminUser, body: PostUpdate | PostCreate | PostImportRequest) -> None:
    if body.status == "published" and not has_permission(set(effective_permissions(user.roles)), "post:publish"):
        raise AppError(403, "缺少权限：post:publish")


def _validate_published(post: Post) -> None:
    if post.status == "published":
        if post.category_id is None:
            raise AppError(422, "发布文章前必须选择分类")
        if post.published_at is None:
            raise AppError(422, "发布文章前必须设置发布时间")


# ---- 批量导入（小说章节） --------------------------------------------------

_CHAPTER_RE = re.compile(r"第\s*(\d+)\s*章")
_VOLUME_RE = re.compile(r"卷\s*([一二三四五六七八九十]+)")
_HEADING_RE = re.compile(r"^#\s+(.+?)\s*$", re.MULTILINE)
_CN_DIGITS = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}


def _cn_number(text: str) -> int:
    """支持 一…九十九（章节卷号够用）。"""
    if not text:
        return 0
    if text == "十":
        return 10
    if "十" in text:
        tens, _, ones = text.partition("十")
        return (_CN_DIGITS.get(tens, 1) if tens else 1) * 10 + (_CN_DIGITS.get(ones, 0) if ones else 0)
    return _CN_DIGITS.get(text, 0)


def _chapter_meta(item: PostImportItem, index: int) -> tuple[str, str]:
    """从路径/文件名解析卷号与章号，返回 (slug, 标题)。"""
    source = item.path or item.filename
    volume = _VOLUME_RE.search(source)
    chapter = _CHAPTER_RE.search(item.filename) or _CHAPTER_RE.search(item.body_md[:200])
    if chapter:
        prefix = f"v{_cn_number(volume.group(1))}-" if volume else ""
        slug = f"{prefix}c{int(chapter.group(1)):02d}"
    else:
        slug = f"chapter-{index + 1:03d}"
    heading = _HEADING_RE.search(item.body_md)
    title = heading.group(1) if heading else item.filename.rsplit(".", 1)[0].replace("_", " ")
    return slug, title[:200]


async def _category_for_import(session: AsyncSession, slug: str, name: str) -> CategoryModel:
    category = (await session.execute(select(CategoryModel).where(CategoryModel.slug == slug))).scalar_one_or_none()
    if category is not None:
        return category
    same_name = (await session.execute(select(CategoryModel).where(CategoryModel.name == name))).scalar_one_or_none()
    if same_name is not None:
        raise AppError(422, f"分类名称「{name}」已被 slug「{same_name.slug}」占用")
    category = CategoryModel(slug=slug, name=name)
    session.add(category)
    await session.flush()
    return category


@router.post("/posts/import", operation_id="adminImportPosts", response_model=PostImportResult)
async def import_posts(
    body: PostImportRequest,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("post:write")),
) -> PostImportResult:
    _require_publish_permission(user, body)
    category = await _category_for_import(session, body.category_slug, body.category_name)
    await _load_series_for(session, body.series_id)
    created = 0
    updated = 0
    imported: list[Post] = []
    seen: set[str] = set()
    for index, item in enumerate(body.items):
        slug, title = _chapter_meta(item, index)
        if slug in seen:
            raise AppError(422, f"导入内容含重复章节：{slug}")
        seen.add(slug)
        scheduled_at = body.schedule_start + timedelta(minutes=body.interval_minutes * index)
        post = (await session.execute(select(Post).where(Post.slug == slug))).scalar_one_or_none()
        if post is None:
            post = Post(
                slug=slug, title=title, category_id=category.id, status=body.status, published_at=scheduled_at, body_md=item.body_md
            )
            session.add(post)
            created += 1
        else:
            post.title = title
            post.body_md = item.body_md
            post.category_id = category.id
            if body.reschedule:
                post.status = body.status
                post.published_at = scheduled_at
            updated += 1
        if body.series_id is not None:
            post.series_id = body.series_id
            post.series_order = body.start_order + index
        imported.append(post)
    await session.flush()
    summary = f"批量导入 {len(body.items)} 章（新建 {created}、更新 {updated}）"
    await logs.record(session, user=user, user_email=user.email, action="post.import", summary=summary, request=request)
    await site_builder.commit_and_notify(session)
    for post in imported:
        await session.refresh(post)
    return PostImportResult(created=created, updated=updated, items=[post_summary(p) for p in imported])


@router.get("/posts", operation_id="adminListPosts", response_model=PostList)
async def list_posts(
    session: Session,
    page: PageQuery = 1,
    size: SizeQuery = 20,
    status: PostStatusFilter | None = None,
    q: str | None = Query(default=None, max_length=100),
    category: str | None = None,
    tag: str | None = None,
    series: str | None = None,
    ungrouped: bool = False,
    order: Literal["published_desc", "chapter"] = "published_desc",
    _user: AdminUser = Depends(require("post:read")),
) -> PostList:
    statement = select(Post)
    now = utc_now()
    if status == "draft":
        statement = statement.where(Post.status == "draft")
    elif status == "published":
        statement = statement.where(Post.status == "published", Post.published_at <= now)
    elif status == "scheduled":
        statement = statement.where(Post.status == "published", Post.published_at > now)
    if q:
        statement = statement.where(_like(Post.title, q))
    if category:
        statement = statement.where(Post.category.has(CategoryModel.slug == category))
    if tag:
        statement = statement.where(Post.tags.any(TagModel.slug == tag))
    if series:
        statement = statement.where(Post.series.has(PostSeries.slug == series))
    elif ungrouped:
        statement = statement.where(Post.series_id.is_(None))
    total = (await session.execute(select(func.count()).select_from(statement.subquery()))).scalar_one()
    order_by: tuple[object, ...]
    if order == "chapter":
        # 与公开站章节阅读顺序一致：series_order 升序（未编号排最后）、发布时间升序。
        order_by = (func.coalesce(Post.series_order, 2147483647), Post.published_at.asc().nullslast(), Post.id.asc())
    else:
        order_by = (Post.published_at.desc().nullslast(), Post.id.desc())
    rows = (
        (await session.execute(statement.order_by(*order_by).offset((page - 1) * size).limit(size))).scalars().all()
    )
    return PostList(items=[post_summary(p) for p in rows], total=total, page=page, size=size)


@router.post("/posts/batch-update", operation_id="adminBatchUpdatePosts", response_model=PostBatchUpdateResult)
async def batch_update_posts(
    body: PostBatchUpdateRequest,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("post:write")),
) -> PostBatchUpdateResult:
    ids: list[int] = []
    seen: set[int] = set()
    for item in body.items:
        if item.id not in seen:
            seen.add(item.id)
            ids.append(item.id)
    posts = list((await session.execute(select(Post).where(Post.id.in_(ids)))).scalars().all())
    if len(posts) != len(ids):
        raise AppError(404, "部分文章不存在或已被删除")
    post_by_id = {p.id: p for p in posts}

    target_series_ids = {item.series_id for item in body.items if "series_id" in item.model_fields_set and item.series_id is not None}
    for sid in sorted(target_series_ids):
        await _load_series_for(session, sid)

    # 在修改前查询各目标专栏当前最大序号，用于自动追加编号。
    next_order_by_series: dict[int, int] = {}
    for sid in sorted(target_series_ids):
        max_order = (await session.execute(select(func.max(Post.series_order)).where(Post.series_id == sid))).scalar_one()
        next_order_by_series[sid] = (max_order or 0) + 1

    for item in body.items:
        post = post_by_id[item.id]
        has_series = "series_id" in item.model_fields_set
        has_order = "series_order" in item.model_fields_set
        if has_series:
            post.series_id = item.series_id
            if item.series_id is None:
                post.series_order = None
            elif has_order:
                post.series_order = item.series_order
            else:
                post.series_order = next_order_by_series[item.series_id]
                next_order_by_series[item.series_id] += 1
        elif has_order:
            post.series_order = item.series_order

    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="post.batch_update",
        summary=f"批量更新 {len(ids)} 篇文章的专栏关联或章节序号",
        target_type="post",
        request=request,
    )
    await site_builder.commit_and_notify(session)
    ordered_posts = [post_by_id[i] for i in ids]
    for post in ordered_posts:
        await session.refresh(post)
    return PostBatchUpdateResult(updated=len(ordered_posts), items=[post_summary(p) for p in ordered_posts])


@router.get("/posts/{id}", operation_id="adminGetPost", response_model=PostDetail)
async def get_post(id: int, session: Session, _user: AdminUser = Depends(require("post:read"))) -> PostDetail:
    post = await session.get(Post, id)
    if post is None:
        raise AppError(404, "文章不存在")
    return post_detail(post)


@router.post("/posts", operation_id="adminCreatePost", status_code=201, response_model=PostDetail)
async def create_post(
    body: PostCreate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("post:write")),
) -> PostDetail:
    _require_publish_permission(user, body)
    await _unique_slug(session, Post, body.slug)
    await _load_category_for(session, body.category_id)
    await _load_series_for(session, body.series_id)
    post = Post(slug=body.slug, title=body.title)
    _apply_post(PostUpdate(**body.model_dump(exclude={"tag_ids"})), post)
    _apply_series(body, post)
    if post.series_id is not None and "series_order" not in body.model_fields_set:
        # 传了专栏但未指定序号时自动追加到专栏末尾；显式传 null 表示未编号番外。
        max_order = (await session.execute(select(func.max(Post.series_order)).where(Post.series_id == post.series_id))).scalar_one()
        post.series_order = (max_order or 0) + 1
    _validate_published(post)
    if body.tag_ids:
        post.tags = await _tags(session, body.tag_ids)
    session.add(post)
    await logs.record(session, user=user, user_email=user.email, action="post.create", summary=f"新建文章 {body.title}", request=request)
    await site_builder.commit_and_notify(session)
    await session.refresh(post)
    return post_detail(post)


@router.patch("/posts/{id}", operation_id="adminUpdatePost", response_model=PostDetail)
async def update_post(
    id: int,
    body: PostUpdate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("post:write")),
) -> PostDetail:
    _require_publish_permission(user, body)
    post = await session.get(Post, id)
    if post is None:
        raise AppError(404, "文章不存在")
    if body.slug is not None:
        await _unique_slug(session, Post, body.slug, exclude_id=id)
    await _load_category_for(session, body.category_id)
    if "series_id" in body.model_fields_set:
        await _load_series_for(session, body.series_id)
    _apply_post(body, post)
    _apply_series(body, post)
    _validate_published(post)
    if body.tag_ids is not None:
        post.tags = await _tags(session, body.tag_ids)
    action = "post.publish" if body.status == "published" else "post.update"
    summary = f"发布文章 {post.title}" if action == "post.publish" else f"更新文章 {post.title}"
    await logs.record(
        session, user=user, user_email=user.email, action=action, summary=summary, target_type="post", target_id=id, request=request
    )
    await site_builder.commit_and_notify(session)
    await session.refresh(post)
    return post_detail(post)


@router.delete("/posts/{id}", operation_id="adminDeletePost", status_code=204)
async def delete_post(
    id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("post:write")),
) -> Response:
    post = await session.get(Post, id)
    if post is None:
        raise AppError(404, "文章不存在")
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="post.delete",
        summary=f"删除文章 {post.title}",
        target_type="post",
        target_id=id,
        request=request,
    )
    await session.delete(post)
    await site_builder.commit_and_notify(session)
    return Response(status_code=204)
