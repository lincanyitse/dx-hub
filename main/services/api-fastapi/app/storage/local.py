"""本地文件存储。文件名不含用户输入，避免路径穿越。"""

from __future__ import annotations

import uuid
from pathlib import Path

from fastapi import UploadFile

from app.core.config import Settings
from app.core.errors import AppError
from app.db.models import Media

_LIMITS = {"image": 5 * 1024 * 1024, "pdf": 10 * 1024 * 1024}


def _detect(data: bytes) -> tuple[str, str, str] | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", "jpg", "image"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", "png", "image"
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return "image/webp", "webp", "image"
    if data.startswith(b"%PDF"):
        return "application/pdf", "pdf", "pdf"
    return None


async def save_upload(settings: Settings, upload: UploadFile) -> Media:
    data = await upload.read()
    detected = _detect(data)
    if detected is None:
        raise AppError(422, "validation_error", "只接受 JPEG、PNG、WebP 或 PDF")
    content_type, extension, kind = detected
    if len(data) > _LIMITS[kind]:
        raise AppError(422, "validation_error", "文件超过大小限制")
    if not data:
        raise AppError(422, "validation_error", "文件是空的")
    root = settings.upload_path.resolve()
    root.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid.uuid4().hex}.{extension}"
    destination = (root / stored_name).resolve()
    if destination.parent != root:
        raise AppError(422, "validation_error", "文件名不合法")
    destination.write_bytes(data)
    original = Path(upload.filename or "file").name
    return Media(
        kind=kind,
        stored_name=stored_name,
        original_name=original[:255],
        content_type=content_type,
        size_bytes=len(data),
    )
