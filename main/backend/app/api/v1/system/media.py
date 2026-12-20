"""媒体库：图片与 PDF 上传、列表、引用查询与删除，支持本地磁盘与 S3 对象存储。"""

from __future__ import annotations

import secrets
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, File, Query, Request, Response, UploadFile
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.db.models import AdminUser, Media
from app.db.session import get_session
from app.schemas.system import MediaAsset, MediaAssetList, MediaDetail
from app.services import logs
from app.services.media_refs import media_references
from app.services.storage import StorageConfig, get_storage, media_url, resolve_storage_config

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
    config = await resolve_storage_config(session, settings)
    return MediaAssetList(
        items=[_asset_out(r, config, str(request.base_url)) for r in rows],
        total=total,
        page=page,
        size=size,
        default_storage=config.backend,
        access_policy=config.access_policy,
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
    config = await resolve_storage_config(session, settings)
    base = _asset_out(asset, config, str(request.base_url))
    return MediaDetail(**base.model_dump(), references=await media_references(session, asset))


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

    config = await resolve_storage_config(session, settings)
    data = await file.read()
    if len(data) > config.max_upload_mb * 1024 * 1024:
        raise AppError(422, f"文件不能超过 {config.max_upload_mb} MB")

    stored_name = f"{secrets.token_hex(16)}{suffix}"
    await get_storage(config).put(stored_name, data, file.content_type or "application/octet-stream")

    asset = Media(
        stored_name=stored_name,
        original_name=file.filename or stored_name,
        mime_type=file.content_type or "application/octet-stream",
        size_bytes=len(data),
        storage=config.backend,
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
    return _asset_out(asset, config, str(request.base_url))


def _asset_out(asset: Media, config: StorageConfig, base_url: str) -> MediaAsset:
    return MediaAsset(
        id=asset.id,
        url=media_url(config, asset, base_url),
        original_name=asset.original_name,
        mime_type=asset.mime_type,
        size_bytes=asset.size_bytes,
        storage="s3" if asset.storage == "s3" else "local",
        created_at=asset.created_at,
    )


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
    config = await resolve_storage_config(session, settings)
    await get_storage(config, asset.storage).delete(asset.stored_name)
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
