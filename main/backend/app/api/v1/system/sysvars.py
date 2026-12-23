"""系统变量：站点文案与全局键值配置。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.errors import AppError
from app.db.models import AdminUser, SystemVar
from app.db.session import get_session
from app.schemas.system import SystemVar as SystemVarOut
from app.schemas.system import (
    SystemVarCreate,
    SystemVarList,
    SystemVarUpdate,
    validate_var_value,
)
from app.services import logs, site_builder
from app.services.repository import ensure_unique, load_or_404

router = APIRouter(prefix="/admin/sysvars", tags=["System"])

Session = Annotated[AsyncSession, Depends(get_session)]


def _out(row: SystemVar) -> SystemVarOut:
    return SystemVarOut(
        id=row.id,
        code=row.code,
        name=row.name,
        value=row.value,
        value_type=row.value_type,  # type: ignore[arg-type]
        group_code=row.group_code,
        description=row.description,
        is_public=row.is_public,
        is_system=row.is_system,
        status=row.status,  # type: ignore[arg-type]
        sort_order=row.sort_order,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


@router.get("", operation_id="adminListSystemVars", response_model=SystemVarList)
async def list_sysvars(
    session: Session,
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=100)] = 20,
    q: str | None = Query(default=None, max_length=100),
    group_code: str | None = Query(default=None, max_length=32),
    status: str | None = None,
    _user: AdminUser = Depends(require("sysvar:read")),
) -> SystemVarList:
    statement = select(SystemVar)
    if q:
        statement = statement.where(or_(func.lower(SystemVar.code).contains(q.lower()), func.lower(SystemVar.name).contains(q.lower())))
    if group_code:
        statement = statement.where(SystemVar.group_code == group_code)
    if status:
        statement = statement.where(SystemVar.status == status)
    total = (await session.execute(select(func.count()).select_from(statement.subquery()))).scalar_one()
    rows = (
        (await session.execute(statement.order_by(SystemVar.sort_order, SystemVar.id).offset((page - 1) * size).limit(size)))
        .scalars()
        .all()
    )
    return SystemVarList(items=[_out(r) for r in rows], total=total, page=page, size=size)


@router.post("", operation_id="adminCreateSystemVar", status_code=201, response_model=SystemVarOut)
async def create_sysvar(
    body: SystemVarCreate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("sysvar:manage")),
) -> SystemVarOut:
    await ensure_unique(session, SystemVar.code, body.code, message="变量 code 已存在")
    row = SystemVar(**body.model_dump())
    session.add(row)
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="sysvar.create",
        summary=f"新建系统变量 {row.code}（{row.name}）",
        target_type="system_var",
        target_id=row.code,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    await session.refresh(row)
    return _out(row)


@router.patch("/{id}", operation_id="adminUpdateSystemVar", response_model=SystemVarOut)
async def update_sysvar(
    id: int,
    body: SystemVarUpdate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("sysvar:manage")),
) -> SystemVarOut:
    row = await load_or_404(session, SystemVar, id, "系统变量")
    if body.code is not None and body.code != row.code:
        if row.is_system:
            raise AppError(409, "系统变量 code 不可修改")
        await ensure_unique(session, SystemVar.code, body.code, exclude_id=id, message="变量 code 已存在")
        row.code = body.code
    if body.value is not None or body.value_type is not None:
        value = body.value if body.value is not None else row.value
        value_type = body.value_type or row.value_type  # type: ignore[assignment]
        row.value = validate_var_value(value, value_type)  # type: ignore[arg-type]
        row.value_type = value_type
    for field in ("name", "group_code", "description", "is_public", "status", "sort_order"):
        value = getattr(body, field)
        if value is not None:
            setattr(row, field, value)
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="sysvar.update",
        summary=f"更新系统变量 {row.code}（{row.name}）",
        target_type="system_var",
        target_id=row.code,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    await session.refresh(row)
    return _out(row)


@router.delete("/{id}", operation_id="adminDeleteSystemVar", status_code=204)
async def delete_sysvar(
    id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("sysvar:manage")),
) -> Response:
    row = await load_or_404(session, SystemVar, id, "系统变量")
    if row.is_system:
        raise AppError(409, "系统变量不可删除")
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="sysvar.delete",
        summary=f"删除系统变量 {row.code}（{row.name}）",
        target_type="system_var",
        target_id=row.code,
        request=request,
    )
    await session.delete(row)
    await site_builder.commit_and_notify(session)
    return Response(status_code=204)
