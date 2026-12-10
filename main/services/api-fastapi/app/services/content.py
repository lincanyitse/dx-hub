"""内容读写。公开查询只返回已到发布时间的内容。"""

from __future__ import annotations

import re
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.errors import AppError
from app.db.models import (
    Inquiry,
    Media,
    Post,
    Profile,
    ResumeFile,
    Tag,
    Work,
)

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def ensure_slug(slug: str) -> str:
    if not SLUG_RE.fullmatch(slug):
        raise AppError(422, "validation_error", "slug 只能包含小写字母、数字和连字符")
    return slug


def is_visible(status: str, published_at: datetime | None, now: datetime | None = None) -> bool:
    current = now or datetime.now(UTC)
    if status != "published":
        return False
    if published_at is None:
        return True
    moment = published_at if published_at.tzinfo else published_at.replace(tzinfo=UTC)
    return moment <= current


async def get_or_create_profile(session: AsyncSession) -> Profile:
    profile = await session.get(Profile, 1)
    if profile is None:
        profile = Profile(id=1)
        session.add(profile)
        await session.commit()
        await session.refresh(profile)
    return profile


async def move_sort(session: AsyncSession, model: type[Any], item_id: int, direction: str) -> None:
    item = await session.get(model, item_id)
    if item is None:
        raise AppError(404, "not_found", "记录不存在")
    query = select(model).order_by(model.sort_order, model.id)
    rows = list((await session.scalars(query)).all())
    index = next(i for i, row in enumerate(rows) if row.id == item.id)
    swap = index - 1 if direction == "up" else index + 1
    if swap < 0 or swap >= len(rows):
        return
    rows[index].sort_order, rows[swap].sort_order = rows[swap].sort_order, rows[index].sort_order
    if rows[index].sort_order == rows[swap].sort_order:
        rows[index].sort_order = index
        rows[swap].sort_order = swap
    await session.commit()


async def upsert_tag(session: AsyncSession, name: str, slug: str) -> Tag:
    ensure_slug(slug)
    await session.execute(pg_insert(Tag).values(name=name, slug=slug).on_conflict_do_nothing(index_elements=[Tag.slug]))
    tag = await session.scalar(select(Tag).where(Tag.slug == slug))
    if tag is None:
        raise AppError(500, "internal_error", "标签创建失败")
    return tag


def media_public(media: Media | None) -> dict[str, object] | None:
    if media is None:
        return None
    return {"id": media.id, "url": f"/uploads/{media.stored_name}", "contentType": media.content_type}


async def replace_work_tags(session: AsyncSession, work: Work, slugs: list[str]) -> None:
    tags: list[Tag] = []
    for slug in slugs:
        tag = await session.scalar(select(Tag).where(Tag.slug == slug))
        if tag is None:
            tag = await upsert_tag(session, slug, slug)
        tags.append(tag)
    work.tags = tags


async def public_works(session: AsyncSession) -> list[Work]:
    rows = (
        await session.scalars(
            select(Work).options(selectinload(Work.tags), selectinload(Work.cover)).order_by(Work.sort_order, Work.id)
        )
    ).all()
    return [row for row in rows if is_visible(row.status, row.published_at)]


async def public_posts(session: AsyncSession) -> list[Post]:
    rows = (
        await session.scalars(
            select(Post)
            .options(selectinload(Post.tags), selectinload(Post.category), selectinload(Post.cover))
            .order_by(Post.published_at.desc())
        )
    ).all()
    return [row for row in rows if is_visible(row.status, row.published_at)]


async def save_row(session: AsyncSession, row: object) -> None:
    session.add(row)
    try:
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise AppError(409, "slug_taken", "slug 已被占用") from exc


async def count_inquiries(session: AsyncSession) -> int:
    return int(await session.scalar(select(func.count()).select_from(Inquiry)) or 0)


async def list_ordered(session: AsyncSession, model: type[Any]) -> list[Any]:
    return list((await session.scalars(select(model).order_by(model.sort_order, model.id))).all())


def paginate(rows: list[Any], page: int, page_size: int) -> tuple[list[Any], int]:
    """内存分页：返回当前页记录与总数。数据量增大后应下推到 SQL 的 LIMIT/OFFSET。"""
    start = (page - 1) * page_size
    return rows[start : start + page_size], len(rows)


async def current_resume(session: AsyncSession) -> ResumeFile | None:
    return await session.scalar(
        select(ResumeFile).options(selectinload(ResumeFile.media)).where(ResumeFile.is_current.is_(True))
    )


async def set_current_resume(session: AsyncSession, file_id: int) -> ResumeFile:
    current = await session.get(ResumeFile, file_id)
    if current is None:
        raise AppError(404, "not_found", "简历文件不存在")
    rows = (await session.scalars(select(ResumeFile))).all()
    for row in rows:
        row.is_current = row.id == file_id
    await session.commit()
    return current
