"""媒体库：图片与 PDF 上传、列表、引用查询与删除，支持本地磁盘与 S3 对象存储。"""

from __future__ import annotations

import secrets
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Query, Request, Response, UploadFile
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.db.models import AdminUser, Media, Post, Resume, Work
from app.db.session import get_session
from app.schemas.system import MediaAsset, MediaAssetList, MediaDetail, MediaReference
from app.services import logs
from app.services.storage import get_storage

router = APIRouter(prefix="/admin/media", tags=["Media"])

Session = Annotated[AsyncSession, Depends(get_session)]

IMAGE_TYPES = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif"}
PDF_TYPES = {"application/pdf": ".pdf"}
ALLOWED = {**IMAGE_TYPES, **PDF_TYPES}


@router.get("", operation_id="adminListMedia", response_model=MediaAssetList)
async def list_media(
    request: Request,
    session: Session,
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=100)] = 20,
    q: str | None = Query(default=None, max_length=100),
    kind: Literal["image", "pdf"] | None = None,
    settings: Settings = Depends(get_settings),
    _user: AdminUser = Depends(require("media:read")),
) -> MediaAssetList:
    statement = select(Media)
    if q:
        statement = statement.where(func.lower(Media.original_name).contains(q.lower()))
    if kind == "image":
        statement = statement.where(Media.mime_type.like("image/%"))
    elif kind == "pdf":
        statement = statement.where(Media.mime_type == "application/pdf")
    total = (await session.execute(select(func.count()).select_from(statement.subquery()))).scalar_one()
    rows = (
        (await session.execute(statement.order_by(Media.created_at.desc(), Media.id.desc()).offset((page - 1) * size).limit(size)))
        .scalars()
        .all()
    )
    return MediaAssetList(
        items=[_asset_out(r, settings, str(request.base_url)) for r in rows],
        total=total,
        page=page,
        size=size,
        default_storage=settings.storage_backend,
    )


@router.get("/{id}", operation_id="adminGetMedia", response_model=MediaDetail)
async def get_media(
    id: int,
    request: Request,
    session: Session,
    settings: Settings = Depends(get_settings),
    _user: AdminUser = Depends(require("media:read")),
) -> MediaDetail:
    asset = await session.get(Media, id)
    if asset is None:
        raise AppError(404, "媒体不存在")
    base = _asset_out(asset, settings, str(request.base_url))
    return MediaDetail(**base.model_dump(), references=await _media_references(session, asset))


@router.post("", operation_id="adminUploadMedia", status_code=201, response_model=MediaAsset)
async def upload_media(
    request: Request,
    file: Annotated[UploadFile, File()],
    session: Session,
    settings: Settings = Depends(get_settings),
    user: AdminUser = Depends(require("media:write")),
) -> MediaAsset:
    suffix = ALLOWED.get(file.content_type or "")
    if suffix is None:
        raise AppError(422, "只支持 PNG/JPEG/WebP/GIF 图片与 PDF")

    data = await file.read()
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise AppError(422, f"文件不能超过 {settings.max_upload_mb} MB")

    stored_name = f"{secrets.token_hex(16)}{suffix}"
    await get_storage(settings).put(stored_name, data, file.content_type or "application/octet-stream")

    asset = Media(
        stored_name=stored_name,
        original_name=file.filename or stored_name,
        mime_type=file.content_type or "application/octet-stream",
        size_bytes=len(data),
        storage=settings.storage_backend,
    )
    session.add(asset)
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="media.create",
        summary=f"上传媒体 {asset.original_name}",
        target_type="media",
        request=request,
    )
    await session.commit()
    await session.refresh(asset)
    return _asset_out(asset, settings, str(request.base_url))


def _asset_out(asset: Media, settings: Settings, base_url: str) -> MediaAsset:
    storage = get_storage(settings, asset.storage)
    return MediaAsset(
        id=asset.id,
        url=storage.url(asset.stored_name, base_url),
        original_name=asset.original_name,
        mime_type=asset.mime_type,
        size_bytes=asset.size_bytes,
        storage="s3" if asset.storage == "s3" else "local",
        created_at=asset.created_at,
    )


async def _media_references(session: AsyncSession, asset: Media) -> list[MediaReference]:
    needle = f"/{asset.stored_name}"
    refs: list[MediaReference] = []
    post_stmt = select(Post.id, Post.title).where(or_(Post.cover_url.contains(asset.stored_name), Post.body_md.contains(needle)))
    posts = (await session.execute(post_stmt)).all()
    refs.extend(MediaReference(target_type="post", id=row.id, title=row.title) for row in posts)
    work_stmt = select(Work.id, Work.title).where(or_(Work.cover_url.contains(asset.stored_name), Work.body_md.contains(needle)))
    works = (await session.execute(work_stmt)).all()
    refs.extend(MediaReference(target_type="work", id=row.id, title=row.title) for row in works)
    resume_stmt = select(Resume.id, Resume.full_name).where(Resume.pdf_url.contains(asset.stored_name))
    resumes = (await session.execute(resume_stmt)).all()
    refs.extend(MediaReference(target_type="resume", id=row.id, title=row.full_name) for row in resumes)
    return refs


@router.delete("/{id}", operation_id="adminDeleteMedia", status_code=204)
async def delete_media(
    id: int,
    request: Request,
    session: Session,
    settings: Settings = Depends(get_settings),
    user: AdminUser = Depends(require("media:write")),
) -> Response:
    asset = await session.get(Media, id)
    if asset is None:
        raise AppError(404, "媒体不存在")
    await get_storage(settings, asset.storage).delete(asset.stored_name)
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="media.delete",
        summary=f"删除媒体 {asset.original_name}",
        target_type="media",
        target_id=id,
        request=request,
    )
    await session.delete(asset)
    await session.commit()
    return Response(status_code=204)
