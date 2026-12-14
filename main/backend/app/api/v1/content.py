"""后台内容接口：分类、标签、作品、文章。"""

from __future__ import annotations

import re
from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.errors import AppError
from app.db.models import AdminUser, Post, Work
from app.db.models import Category as CategoryModel
from app.db.models import Tag as TagModel
from app.db.session import get_session
from app.schemas.common import ContentStatus, Items, PostStatusFilter
from app.schemas.content import Category as CategoryOut
from app.schemas.content import (
    CategoryInput,
    PostCreate,
    PostDetail,
    PostImportItem,
    PostImportRequest,
    PostImportResult,
    PostList,
    PostUpdate,
    TagInput,
    WorkCreate,
    WorkDetail,
    WorkList,
    WorkUpdate,
)
from app.schemas.content import Tag as TagOut
from app.services import logs
from app.services.authz import effective_permissions, has_permission
from app.services.repository import ensure_unique, load_or_404
from app.services.serialize import (
    category_out,
    estimate_reading_minutes,
    post_detail,
    post_summary,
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
    await session.commit()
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
    await session.commit()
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
    await session.commit()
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
    await session.commit()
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
    await session.commit()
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
    await session.commit()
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
    await session.commit()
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
    await session.commit()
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
    await session.commit()
    return Response(status_code=204)


# ---- posts ---------------------------------------------------------------


async def _load_category_for(session: AsyncSession, category_id: int | None) -> None:
    if category_id is not None and await session.get(CategoryModel, category_id) is None:
        raise AppError(422, "分类不存在")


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
        post.reading_minutes = estimate_reading_minutes(post.body_md)
        imported.append(post)
    await session.flush()
    summary = f"批量导入 {len(body.items)} 章（新建 {created}、更新 {updated}）"
    await logs.record(session, user=user, user_email=user.email, action="post.import", summary=summary, request=request)
    await session.commit()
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
    total = (await session.execute(select(func.count()).select_from(statement.subquery()))).scalar_one()
    rows = (
        (
            await session.execute(
                statement.order_by(Post.published_at.desc().nullslast(), Post.id.desc()).offset((page - 1) * size).limit(size)
            )
        )
        .scalars()
        .all()
    )
    return PostList(items=[post_summary(p) for p in rows], total=total, page=page, size=size)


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
    post = Post(slug=body.slug, title=body.title)
    _apply_post(PostUpdate(**body.model_dump(exclude={"tag_ids"})), post)
    _validate_published(post)
    if body.tag_ids:
        post.tags = await _tags(session, body.tag_ids)
    post.reading_minutes = estimate_reading_minutes(post.body_md)
    session.add(post)
    await logs.record(session, user=user, user_email=user.email, action="post.create", summary=f"新建文章 {body.title}", request=request)
    await session.commit()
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
    _apply_post(body, post)
    _validate_published(post)
    if body.tag_ids is not None:
        post.tags = await _tags(session, body.tag_ids)
    post.reading_minutes = estimate_reading_minutes(post.body_md)
    action = "post.publish" if body.status == "published" else "post.update"
    summary = f"发布文章 {post.title}" if action == "post.publish" else f"更新文章 {post.title}"
    await logs.record(
        session, user=user, user_email=user.email, action=action, summary=summary, target_type="post", target_id=id, request=request
    )
    await session.commit()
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
    await session.commit()
    return Response(status_code=204)
