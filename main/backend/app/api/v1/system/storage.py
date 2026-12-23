"""存储设置：本地 / S3 后端切换、密钥脱敏保存与连接测试。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.db.models import AdminUser
from app.db.session import get_session
from app.schemas.system import StorageSettingsInput, StorageSettingsOut, StorageTestResult
from app.services import logs, site_builder
from app.services.media_refs import rewrite_public_links
from app.services.storage import (
    StorageConfig,
    apply_storage_input,
    config_from_input,
    get_storage_row,
    test_s3_connection,
)

router = APIRouter(prefix="/admin/storage", tags=["System"])

Session = Annotated[AsyncSession, Depends(get_session)]


@router.get("/settings", operation_id="adminGetStorageSettings", response_model=StorageSettingsOut)
async def get_storage_settings(
    session: Session,
    settings: Settings = Depends(get_settings),
    _user: AdminUser = Depends(require("storage:read")),
) -> StorageSettingsOut:
    row = await get_storage_row(session, settings, persist=True)
    return StorageConfig.from_row(row, settings.upload_path).to_out(row.updated_at)


@router.put("/settings", operation_id="adminUpdateStorageSettings", response_model=StorageSettingsOut)
async def update_storage_settings(
    body: StorageSettingsInput,
    request: Request,
    session: Session,
    settings: Settings = Depends(get_settings),
    user: AdminUser = Depends(require("storage:manage")),
) -> StorageSettingsOut:
    row = await get_storage_row(session, settings)
    old = StorageConfig.from_row(row, settings.upload_path)
    candidate = config_from_input(body, row.s3_secret_key, settings.upload_path)
    if candidate.backend == "s3" and not candidate.s3_configured:
        raise AppError(422, "使用 S3 存储时必须填写 Bucket、AccessKey 与 SecretKey")

    apply_storage_input(row, body)
    rewritten = 0
    if body.rewrite_links and body.access_policy == "private":
        rewritten = await rewrite_public_links(session, old, str(request.base_url))

    summary = f"更新存储设置：{row.backend} / {row.access_policy}"
    if body.rewrite_links:
        summary += f"，重写 {rewritten} 处旧公开链接"
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="storage.update",
        summary=summary,
        target_type="storage_settings",
        target_id=row.id,
        request=request,
    )
    await session.commit()
    await session.refresh(row)
    site_builder.notify_content_changed()
    return candidate.to_out(row.updated_at)


@router.post("/test", operation_id="adminTestStorage", response_model=StorageTestResult)
async def test_storage(
    body: StorageSettingsInput,
    request: Request,
    session: Session,
    settings: Settings = Depends(get_settings),
    user: AdminUser = Depends(require("storage:manage")),
) -> StorageTestResult:
    if body.backend != "s3":
        raise AppError(422, "本地磁盘无需测试 S3 连接")
    row = await get_storage_row(session, settings)
    candidate = config_from_input(body, row.s3_secret_key, settings.upload_path)
    result = await test_s3_connection(candidate)
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="storage.test",
        summary=f"测试 S3 连接（{candidate.s3_bucket}）：{'成功' if result.ok else '失败'}",
        target_type="storage_settings",
        request=request,
    )
    await session.commit()
    return result
