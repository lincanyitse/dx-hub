"""内容表中的媒体引用登记与旧公开链接重写。"""

from __future__ import annotations

from sqlalchemy import String, cast, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import InstrumentedAttribute

from app.db.models import Media, Post, Resume, Work
from app.schemas.system import MediaReference
from app.services.storage import StorageConfig, private_media_url

# 文章/作品封面、Markdown 正文与简历 PDF 是唯一引用媒体 URL 的字段。
MEDIA_URL_COLUMNS: tuple[tuple[type[Post] | type[Work] | type[Resume], InstrumentedAttribute[str | None]], ...] = (
    (Post, Post.cover_url),
    (Post, Post.body_md),
    (Work, Work.cover_url),
    (Work, Work.body_md),
    (Resume, Resume.pdf_url),
)


async def media_references(session: AsyncSession, asset: Media) -> list[MediaReference]:
    needle = f"/{asset.stored_name}"
    refs: list[MediaReference] = []
    post_stmt = select(Post.id, Post.title).where(or_(Post.cover_url.contains(asset.stored_name), Post.body_md.contains(needle)))
    posts = (await session.execute(post_stmt)).all()
    refs.extend(MediaReference(target_type="post", id=row.id, title=row.title) for row in posts)
    work_stmt = select(Work.id, Work.title).where(
        or_(
            Work.cover_url.contains(asset.stored_name),
            Work.body_md.contains(needle),
            cast(Work.gallery, String).contains(asset.stored_name),
        )
    )
    works = (await session.execute(work_stmt)).all()
    refs.extend(MediaReference(target_type="work", id=row.id, title=row.title) for row in works)
    resume_stmt = select(Resume.id, Resume.full_name).where(Resume.pdf_url.contains(asset.stored_name))
    resumes = (await session.execute(resume_stmt)).all()
    refs.extend(MediaReference(target_type="resume", id=row.id, title=row.full_name) for row in resumes)
    return refs


async def rewrite_public_links(session: AsyncSession, old: StorageConfig, base_url: str) -> int:
    """把内容字段中旧的 S3 公开直链替换为站内 /api/public/media/{id} 跳转地址。

    每列只扫描一次旧公开前缀，在内存中精确替换命中的资产 URL，仅更新有变化的行。
    """
    if not old.s3_configured:
        return 0
    old_prefix = f"{old.s3_public_base()}/{old.s3_prefix}/" if old.s3_prefix else f"{old.s3_public_base()}/"
    assets = (await session.execute(select(Media.id, Media.stored_name).where(Media.storage == "s3"))).all()
    if not assets:
        return 0
    url_map = {f"{old_prefix}{stored_name}": private_media_url(base_url, media_id) for media_id, stored_name in assets}

    changed = 0
    for model, column in MEDIA_URL_COLUMNS:
        rows = (await session.execute(select(model).where(column.contains(old_prefix)))).scalars().all()
        for row in rows:
            text = getattr(row, column.key)
            if not text:
                continue
            updated = text
            for old_url, new_url in url_map.items():
                if old_url in updated:
                    updated = updated.replace(old_url, new_url)
            if updated != text:
                setattr(row, column.key, updated)
                changed += 1
    gallery_rows = (await session.execute(select(Work).where(cast(Work.gallery, String).contains(old_prefix)))).scalars().all()
    for work in gallery_rows:
        next_gallery: list[dict] = []
        dirty = False
        for entry in work.gallery or []:
            url = entry.get("url") if isinstance(entry, dict) else None
            if isinstance(url, str) and old_prefix in url:
                for old_url, new_url in url_map.items():
                    if old_url in url:
                        url = url.replace(old_url, new_url)
                        dirty = True
                next_gallery.append({**entry, "url": url})
            else:
                next_gallery.append(entry)
        if dirty:
            work.gallery = next_gallery
            changed += 1
    await session.flush()
    return changed
