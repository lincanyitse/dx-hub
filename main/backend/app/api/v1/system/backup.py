"""备份导出与导入恢复。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.config import Settings, get_settings
from app.db.models import AdminUser
from app.db.session import get_session
from app.schemas.backup import BackupFile, BackupFileOut, BackupRestoreResult
from app.services import backup as backup_service
from app.services import logs
from app.services.serialize import utc_now

router = APIRouter(prefix="/admin/backup", tags=["System"])

Session = Annotated[AsyncSession, Depends(get_session)]


@router.get("", operation_id="adminExportBackup", response_model=BackupFileOut)
async def export_backup(
    response: Response,
    session: Session,
    settings: Settings = Depends(get_settings),
    _user: AdminUser = Depends(require("backup:read")),
) -> BackupFileOut:
    payload = await backup_service.export_backup(session, settings)
    stamp = utc_now().strftime("%Y%m%d-%H%M%S")
    response.headers["Content-Disposition"] = f'attachment; filename="dxhub-backup-{stamp}.json"'
    return BackupFileOut(
        format=payload.format,
        version=payload.version,
        exported_at=payload.exported_at,
        app_version=payload.app_version,
        data=payload.data.model_dump(mode="json"),
    )


@router.post("/restore", operation_id="adminRestoreBackup", response_model=BackupRestoreResult)
async def restore_backup(
    body: BackupFile,
    request: Request,
    session: Session,
    settings: Settings = Depends(get_settings),
    user: AdminUser = Depends(require("backup:restore")),
) -> BackupRestoreResult:
    if body.version != 1:
        from app.core.errors import AppError

        raise AppError(422, f"不支持的备份版本：{body.version}")
    result = await backup_service.restore_backup(session, settings, body)
    created_total = sum(result.created.model_dump().values())
    updated_total = sum(result.updated.model_dump().values())
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="backup.restore",
        summary=f"导入备份（新建 {created_total}、更新 {updated_total}）",
        request=request,
    )
    await session.commit()
    await backup_service.after_restore(settings, triggered_by=user.email)
    return result
