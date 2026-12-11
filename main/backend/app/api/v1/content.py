"""后台内容接口：分类、标签、作品、文章。"""

from __future__ import annotations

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
    category = await session.get(CategoryModel, category_id)
    if category is None:
        raise AppError(404, "分类不存在")
    return category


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
    tag = await session.get(TagModel, tag_id)
    if tag is None:
        raise AppError(404, "标签不存在")
    return tag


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
    statement = select(model.id).where(model.slug == slug)
    if exclude_id is not None:
        statement = statement.where(model.id != exclude_id)
    if (await session.execute(statement.limit(1))).first():
        raise AppError(409, "slug 已存在")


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


def _require_publish_permission(user: AdminUser, body: PostUpdate | PostCreate) -> None:
    if body.status == "published" and not has_permission(set(effective_permissions(user.roles)), "post:publish"):
        raise AppError(403, "缺少权限：post:publish")


def _validate_published(post: Post) -> None:
    if post.status == "published":
        if post.category_id is None:
            raise AppError(422, "发布文章前必须选择分类")
        if post.published_at is None:
            raise AppError(422, "发布文章前必须设置发布时间")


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
