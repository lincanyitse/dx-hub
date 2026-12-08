# mypy: ignore-errors
"""后台内容管理。"""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, File, UploadFile
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.v1.deps import require_admin
from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.db.models import (
    Education,
    Experience,
    Inquiry,
    Post,
    PostCategory,
    ResumeFile,
    Skill,
    Tag,
    Work,
)
from app.db.session import get_session  # noqa: F401
from app.services.content import (
    ensure_slug,
    get_or_create_profile,
    list_ordered,
    media_public,
    move_sort,
    replace_work_tags,
    save_row,
    set_current_resume,
    upsert_tag,
)
from app.storage.local import save_upload

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])


def _camel(name: str) -> str:
    parts = name.split("_")
    return parts[0] + "".join(part[:1].upper() + part[1:] for part in parts[1:])


class APIModel(BaseModel):
    model_config = ConfigDict(alias_generator=_camel, populate_by_name=True, from_attributes=True)


class ProfileBody(APIModel):
    name: str = ""
    headline: str = ""
    bio: str = ""
    location: str = ""
    email: str = ""
    avatar_media_id: int | None = None


class SkillBody(APIModel):
    name: str
    group_name: str = ""
    featured: bool = False
    sort_order: int = 0


class ExperienceBody(APIModel):
    company: str
    title: str
    start_date: str
    end_date: str = ""
    summary: str = ""
    sort_order: int = 0


class EducationBody(APIModel):
    school: str
    degree: str
    start_date: str
    end_date: str = ""
    summary: str = ""
    sort_order: int = 0


class LinkItem(APIModel):
    label: str
    url: str


class WorkBody(APIModel):
    slug: str
    title: str
    summary: str = ""
    role: str = ""
    process_md: str = ""
    result_md: str = ""
    links: list[LinkItem] = Field(default_factory=list)
    cover_media_id: int | None = None
    featured: bool = False
    sort_order: int = 0
    status: str = "draft"
    published_at: datetime | None = None
    meta_description: str = ""
    tag_slugs: list[str] = Field(default_factory=list)


class PostBody(APIModel):
    slug: str
    title: str
    summary: str = ""
    meta_description: str = ""
    body_md: str = ""
    cover_media_id: int | None = None
    category_id: int | None = None
    status: str = "draft"
    published_at: datetime | None = None
    tag_slugs: list[str] = Field(default_factory=list)


class CategoryBody(APIModel):
    name: str
    slug: str


class TagBody(APIModel):
    name: str
    slug: str


class MoveBody(APIModel):
    direction: str


class InquiryPatch(APIModel):
    status: str
    note: str = ""


def _require_publishable(slug: str, title: str, meta: str, status: str) -> None:
    if status == "published" and (not slug or not title or not meta):
        raise AppError(422, "validation_error", "发布时必须填写 slug、标题和 Meta 描述")


def _work_out(work: Work) -> dict[str, object]:
    return {
        "id": work.id,
        "slug": work.slug,
        "title": work.title,
        "summary": work.summary,
        "role": work.role,
        "processMd": work.process_md,
        "resultMd": work.result_md,
        "links": work.links or [],
        "cover": media_public(work.cover),
        "featured": work.featured,
        "sortOrder": work.sort_order,
        "status": work.status,
        "publishedAt": work.published_at,
        "metaDescription": work.meta_description,
        "tags": [{"id": tag.id, "name": tag.name, "slug": tag.slug} for tag in work.tags],
    }


def _post_out(post: Post) -> dict[str, object]:
    return {
        "id": post.id,
        "slug": post.slug,
        "title": post.title,
        "summary": post.summary,
        "metaDescription": post.meta_description,
        "bodyMd": post.body_md,
        "cover": media_public(post.cover),
        "category": None
        if post.category is None
        else {"id": post.category.id, "name": post.category.name, "slug": post.category.slug},
        "status": post.status,
        "publishedAt": post.published_at,
        "tags": [{"id": tag.id, "name": tag.name, "slug": tag.slug} for tag in post.tags],
    }


@router.post("/uploads", operation_id="createAdminUpload")
async def create_upload(
    file: UploadFile = File(...),
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, object]:
    media = await save_upload(settings, file)
    session.add(media)
    await session.commit()
    await session.refresh(media)
    return {"id": media.id, "url": f"/uploads/{media.stored_name}", "contentType": media.content_type}


@router.get("/profile", operation_id="getAdminProfile")
async def get_profile(session: AsyncSession = Depends(get_session)) -> dict[str, object]:
    profile = await get_or_create_profile(session)
    return ProfileBody.model_validate(profile).model_dump(by_alias=True)


@router.put("/profile", operation_id="updateAdminProfile")
async def update_profile(body: ProfileBody, session: AsyncSession = Depends(get_session)) -> dict[str, object]:
    profile = await get_or_create_profile(session)
    for key, value in body.model_dump().items():
        setattr(profile, key, value)
    await session.commit()
    return ProfileBody.model_validate(profile).model_dump(by_alias=True)


def _crud(model: type, body_type: type[APIModel], name: str) -> None:
    async def index(session: AsyncSession = Depends(get_session)) -> list[dict[str, object]]:
        rows = await list_ordered(session, model)
        return [body_type.model_validate(row).model_dump(by_alias=True) | {"id": row.id} for row in rows]

    async def create(body: body_type, session: AsyncSession = Depends(get_session)) -> dict[str, object]:
        row = model(**body.model_dump())
        await save_row(session, row)
        await session.refresh(row)
        return body_type.model_validate(row).model_dump(by_alias=True) | {"id": row.id}

    async def update(item_id: int, body: body_type, session: AsyncSession = Depends(get_session)) -> dict[str, object]:
        row = await session.get(model, item_id)
        if row is None:
            raise AppError(404, "not_found", "记录不存在")
        for key, value in body.model_dump().items():
            setattr(row, key, value)
        await session.commit()
        return body_type.model_validate(row).model_dump(by_alias=True) | {"id": row.id}

    async def delete(item_id: int, session: AsyncSession = Depends(get_session)) -> None:
        row = await session.get(model, item_id)
        if row is None:
            raise AppError(404, "not_found", "记录不存在")
        await session.delete(row)
        await session.commit()

    async def move(item_id: int, body: MoveBody, session: AsyncSession = Depends(get_session)) -> None:
        await move_sort(session, model, item_id, body.direction)

    index.__name__ = f"list_admin_{name}"
    create.__annotations__["body"] = body_type
    update.__annotations__["body"] = body_type
    router.add_api_route(f"/{name}", index, methods=["GET"], operation_id=f"listAdmin{name.title()}")
    router.add_api_route(f"/{name}", create, methods=["POST"], operation_id=f"createAdmin{name.title()}")
    router.add_api_route(f"/{name}/{{item_id}}", update, methods=["PUT"], operation_id=f"updateAdmin{name.title()}")
    router.add_api_route(f"/{name}/{{item_id}}", delete, methods=["DELETE"], operation_id=f"deleteAdmin{name.title()}")
    router.add_api_route(f"/{name}/{{item_id}}/move", move, methods=["POST"], operation_id=f"moveAdmin{name.title()}")


_crud(Skill, SkillBody, "skills")
_crud(Experience, ExperienceBody, "experiences")
_crud(Education, EducationBody, "educations")


@router.get("/resume-files", operation_id="listAdminResumeFiles")
async def list_resume_files(session: AsyncSession = Depends(get_session)) -> list[dict[str, object]]:
    rows = (
        await session.scalars(select(ResumeFile).options(selectinload(ResumeFile.media)).order_by(ResumeFile.id))
    ).all()
    return [
        {"id": row.id, "label": row.label, "isCurrent": row.is_current, "file": media_public(row.media)}
        for row in rows
    ]


@router.post("/resume-files", operation_id="createAdminResumeFile")
async def create_resume_file(
    label: str,
    file: UploadFile = File(...),
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> dict[str, object]:
    media = await save_upload(settings, file)
    if media.kind != "pdf":
        raise AppError(422, "validation_error", "简历文件必须是 PDF")
    session.add(media)
    await session.flush()
    row = ResumeFile(media_id=media.id, label=label, is_current=False)
    session.add(row)
    await session.commit()
    return {"id": row.id}


@router.post("/resume-files/{item_id}/current", operation_id="setCurrentAdminResumeFile")
async def current_resume_file(item_id: int, session: AsyncSession = Depends(get_session)) -> dict[str, bool]:
    await set_current_resume(session, item_id)
    return {"ok": True}


@router.post("/tags", operation_id="createAdminTag")
async def create_tag(body: TagBody, session: AsyncSession = Depends(get_session)) -> dict[str, object]:
    tag = await upsert_tag(session, body.name, ensure_slug(body.slug))
    await session.commit()
    return {"id": tag.id, "name": tag.name, "slug": tag.slug}


@router.get("/works", operation_id="listAdminWorks")
async def list_works(session: AsyncSession = Depends(get_session)) -> list[dict[str, object]]:
    rows = (await session.scalars(select(Work).options(selectinload(Work.tags), selectinload(Work.cover)))).all()
    return [_work_out(row) for row in rows]


_WORK_LOAD = (selectinload(Work.tags), selectinload(Work.cover))
_POST_LOAD = (selectinload(Post.tags), selectinload(Post.category), selectinload(Post.cover))


async def _reload_work(session: AsyncSession, work_id: int) -> Work:
    """异步会话里不能懒加载关系，写入之后要连同关系一起重新查出来再返回。"""
    work = await session.scalar(
        select(Work).options(*_WORK_LOAD).where(Work.id == work_id).execution_options(populate_existing=True)
    )
    if work is None:
        raise AppError(404, "not_found", "作品不存在")
    return work


async def _reload_post(session: AsyncSession, post_id: int) -> Post:
    post = await session.scalar(
        select(Post).options(*_POST_LOAD).where(Post.id == post_id).execution_options(populate_existing=True)
    )
    if post is None:
        raise AppError(404, "not_found", "文章不存在")
    return post


@router.post("/works", operation_id="createAdminWork")
async def create_work(body: WorkBody, session: AsyncSession = Depends(get_session)) -> dict[str, object]:
    ensure_slug(body.slug)
    _require_publishable(body.slug, body.title, body.meta_description, body.status)
    work = Work(**body.model_dump(exclude={"tag_slugs", "links"}), links=[item.model_dump() for item in body.links])
    if body.status == "published" and work.published_at is None:
        work.published_at = datetime.now(UTC)
    await replace_work_tags(session, work, body.tag_slugs)
    await save_row(session, work)
    return _work_out(await _reload_work(session, work.id))


@router.put("/works/{item_id}", operation_id="updateAdminWork")
async def update_work(item_id: int, body: WorkBody, session: AsyncSession = Depends(get_session)) -> dict[str, object]:
    work = await session.get(Work, item_id, options=[selectinload(Work.tags)])
    if work is None:
        raise AppError(404, "not_found", "作品不存在")
    ensure_slug(body.slug)
    _require_publishable(body.slug, body.title, body.meta_description, body.status)
    for key, value in body.model_dump(exclude={"tag_slugs", "links"}).items():
        setattr(work, key, value)
    work.links = [item.model_dump() for item in body.links]
    if work.status == "published" and work.published_at is None:
        work.published_at = datetime.now(UTC)
    await replace_work_tags(session, work, body.tag_slugs)
    await save_row(session, work)
    return _work_out(await _reload_work(session, item_id))


@router.delete("/works/{item_id}", operation_id="deleteAdminWork", status_code=204)
async def delete_work(item_id: int, session: AsyncSession = Depends(get_session)) -> None:
    # 用 Core 删除，work_tags 由外键的 ON DELETE CASCADE 清理，避免在异步会话里懒加载关系。
    result = await session.execute(delete(Work).where(Work.id == item_id))
    if result.rowcount == 0:
        raise AppError(404, "not_found", "作品不存在")
    await session.commit()


@router.post("/categories", operation_id="createAdminCategory")
async def create_category(body: CategoryBody, session: AsyncSession = Depends(get_session)) -> dict[str, object]:
    row = PostCategory(name=body.name, slug=ensure_slug(body.slug))
    await save_row(session, row)
    return {"id": row.id, "name": row.name, "slug": row.slug}


@router.get("/posts", operation_id="listAdminPosts")
async def list_posts(session: AsyncSession = Depends(get_session)) -> list[dict[str, object]]:
    rows = (
        await session.scalars(
            select(Post).options(selectinload(Post.tags), selectinload(Post.category), selectinload(Post.cover))
        )
    ).all()
    return [_post_out(row) for row in rows]


@router.post("/posts", operation_id="createAdminPost")
async def create_post(body: PostBody, session: AsyncSession = Depends(get_session)) -> dict[str, object]:
    ensure_slug(body.slug)
    _require_publishable(body.slug, body.title, body.meta_description, body.status)
    post = Post(**body.model_dump(exclude={"tag_slugs"}))
    if post.status == "published" and post.published_at is None:
        post.published_at = datetime.now(UTC)
    await replace_post_tags(session, post, body.tag_slugs)
    await save_row(session, post)
    return _post_out(await _reload_post(session, post.id))


@router.put("/posts/{item_id}", operation_id="updateAdminPost")
async def update_post(item_id: int, body: PostBody, session: AsyncSession = Depends(get_session)) -> dict[str, object]:
    post = await session.get(Post, item_id, options=[selectinload(Post.tags)])
    if post is None:
        raise AppError(404, "not_found", "文章不存在")
    ensure_slug(body.slug)
    _require_publishable(body.slug, body.title, body.meta_description, body.status)
    for key, value in body.model_dump(exclude={"tag_slugs"}).items():
        setattr(post, key, value)
    if post.status == "published" and post.published_at is None:
        post.published_at = datetime.now(UTC)
    await replace_post_tags(session, post, body.tag_slugs)
    await save_row(session, post)
    return _post_out(await _reload_post(session, item_id))


@router.delete("/posts/{item_id}", operation_id="deleteAdminPost", status_code=204)
async def delete_post(item_id: int, session: AsyncSession = Depends(get_session)) -> None:
    result = await session.execute(delete(Post).where(Post.id == item_id))
    if result.rowcount == 0:
        raise AppError(404, "not_found", "文章不存在")
    await session.commit()


@router.get("/categories", operation_id="listAdminCategories")
async def list_categories(session: AsyncSession = Depends(get_session)) -> list[dict[str, object]]:
    rows = (await session.scalars(select(PostCategory).order_by(PostCategory.name))).all()
    return [{"id": row.id, "name": row.name, "slug": row.slug} for row in rows]


async def replace_post_tags(session: AsyncSession, post: Post, slugs: list[str]) -> None:
    tags = []
    for slug in slugs:
        tag = await session.scalar(select(Tag).where(Tag.slug == slug))
        if tag is None:
            tag = await upsert_tag(session, slug, slug)
        tags.append(tag)
    post.tags = tags


@router.get("/inquiries", operation_id="listAdminInquiries")
async def list_inquiries(session: AsyncSession = Depends(get_session)) -> dict[str, object]:
    rows = (await session.scalars(select(Inquiry).order_by(Inquiry.id.desc()))).all()
    items = [
        {
            "id": row.id,
            "name": row.name,
            "email": row.email,
            "projectType": row.project_type,
            "budget": row.budget,
            "message": row.message,
            "status": row.status,
            "note": row.note,
            "createdAt": row.created_at,
        }
        for row in rows
    ]
    return {"items": items, "total": len(items), "page": 1, "pageSize": 20}


@router.patch("/inquiries/{item_id}", operation_id="updateAdminInquiry")
async def update_inquiry(
    item_id: int,
    body: InquiryPatch,
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    row = await session.get(Inquiry, item_id)
    if row is None:
        raise AppError(404, "not_found", "询盘不存在")
    row.status = body.status
    row.note = body.note
    await session.commit()
    return {"id": row.id, "status": row.status, "note": row.note}
