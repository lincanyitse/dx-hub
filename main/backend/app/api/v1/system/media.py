"""媒体上传：图片与 PDF，存本地目录并通过 /uploads 静态访问。"""

from __future__ import annotations

import secrets
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, File, Request, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.db.models import AdminUser, Media
from app.db.session import get_session
from app.schemas.system import MediaAsset
from app.services import logs

router = APIRouter(prefix="/admin/media", tags=["Media"])

Session = Annotated[AsyncSession, Depends(get_session)]

IMAGE_TYPES = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif"}
PDF_TYPES = {"application/pdf": ".pdf"}
ALLOWED = {**IMAGE_TYPES, **PDF_TYPES}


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
    upload_path = settings.upload_path
    upload_path.mkdir(parents=True, exist_ok=True)
    (upload_path / stored_name).write_bytes(data)

    asset = Media(
        stored_name=stored_name,
        original_name=file.filename or stored_name,
        mime_type=file.content_type or "application/octet-stream",
        size_bytes=len(data),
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
    return _asset_out(asset, str(request.base_url))


def _asset_out(asset: Media, base_url: str) -> MediaAsset:
    return MediaAsset(
        id=asset.id,
        url=f"{base_url.rstrip('/')}/uploads/{asset.stored_name}",
        mime_type=asset.mime_type,
        size_bytes=asset.size_bytes,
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
    path: Path = settings.upload_path / asset.stored_name
    path.unlink(missing_ok=True)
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
