"""后台角色与权限码。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.errors import AppError
from app.core.rbac import ALL_PERMISSION_CODES
from app.db.models import AdminUser, Permission, Role, RolePermission, UserRole
from app.db.session import get_session
from app.schemas.users import (
    PermissionList,
    PermissionOut,
    RoleDetail,
    RoleInput,
    RoleList,
    RoleSummary,
    SetRolePermissions,
)
from app.services import logs

router = APIRouter(prefix="/admin", tags=["System"])

Session = Annotated[AsyncSession, Depends(get_session)]


def _codes(role: Role) -> list[str]:
    if role.is_system:
        return list(ALL_PERMISSION_CODES)
    return sorted(p.code for p in role.permissions)


async def _role_detail(session: AsyncSession, role: Role) -> RoleDetail:
    user_count = (await session.execute(select(func.count()).select_from(UserRole).where(UserRole.role_id == role.id))).scalar_one()
    codes = _codes(role)
    return RoleDetail(
        id=role.id,
        code=role.code,
        name=role.name,
        description=role.description,
        is_system=role.is_system,
        status=role.status,
        user_count=user_count,
        permission_count=len(codes),
        created_at=role.created_at,
        permission_codes=codes,
    )


async def _load(session: AsyncSession, role_id: int) -> Role:
    role = await session.get(Role, role_id)
    if role is None:
        raise AppError(404, "角色不存在")
    return role


@router.get("/roles", operation_id="adminListRoles", response_model=RoleList)
async def list_roles(session: Session, _user: AdminUser = Depends(require("role:read"))) -> RoleList:
    roles = (await session.execute(select(Role).order_by(Role.id))).scalars().all()
    counts = dict((await session.execute(select(UserRole.role_id, func.count()).group_by(UserRole.role_id))).all())
    items = [
        RoleSummary(
            id=r.id,
            code=r.code,
            name=r.name,
            description=r.description,
            is_system=r.is_system,
            status=r.status,
            user_count=counts.get(r.id, 0),
            permission_count=len(_codes(r)),
            created_at=r.created_at,
        )
        for r in roles
    ]
    return RoleList(items=items)


@router.get("/roles/{id}", operation_id="adminGetRole", response_model=RoleDetail)
async def get_role(id: int, session: Session, _user: AdminUser = Depends(require("role:read"))) -> RoleDetail:
    return await _role_detail(session, await _load(session, id))


@router.post("/roles", operation_id="adminCreateRole", status_code=201, response_model=RoleDetail)
async def create_role(
    body: RoleInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("role:manage")),
) -> RoleDetail:
    if not body.code or not body.name:
        raise AppError(422, "code 与 name 必填")
    if (await session.execute(select(Role.id).where(Role.code == body.code).limit(1))).first():
        raise AppError(409, "角色 code 已存在")
    role = Role(code=body.code, name=body.name, description=body.description, status=body.status or "enabled")
    session.add(role)
    await logs.record(session, user=user, user_email=user.email, action="role.create", summary=f"新建角色 {role.name}", request=request)
    await session.commit()
    await session.refresh(role)
    return await _role_detail(session, role)


@router.patch("/roles/{id}", operation_id="adminUpdateRole", response_model=RoleDetail)
async def update_role(
    id: int,
    body: RoleInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("role:manage")),
) -> RoleDetail:
    role = await _load(session, id)
    if role.is_system:
        raise AppError(409, "系统角色不能修改")
    if body.code is not None and body.code != role.code:
        raise AppError(409, "角色 code 不可修改")
    if body.name is not None:
        role.name = body.name
    if body.description is not None:
        role.description = body.description
    if body.status is not None:
        role.status = body.status
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="role.update",
        summary=f"更新角色 {role.name}",
        target_type="role",
        target_id=id,
        request=request,
    )
    await session.commit()
    await session.refresh(role)
    return await _role_detail(session, role)


@router.delete("/roles/{id}", operation_id="adminDeleteRole", status_code=204)
async def delete_role(
    id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("role:manage")),
) -> Response:
    role = await _load(session, id)
    if role.is_system:
        raise AppError(409, "系统角色不能删除")
    if (await session.execute(select(UserRole.user_id).where(UserRole.role_id == id).limit(1))).first():
        raise AppError(409, "角色仍被用户引用")
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="role.delete",
        summary=f"删除角色 {role.name}",
        target_type="role",
        target_id=id,
        request=request,
    )
    await session.delete(role)
    await session.commit()
    return Response(status_code=204)


@router.put("/roles/{id}/permissions", operation_id="adminSetRolePermissions", response_model=RoleDetail)
async def set_permissions(
    id: int,
    body: SetRolePermissions,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("role:manage")),
) -> RoleDetail:
    role = await _load(session, id)
    if role.is_system:
        raise AppError(409, "系统角色权限不可修改")
    unknown = set(body.permission_codes) - set(ALL_PERMISSION_CODES)
    if unknown:
        raise AppError(422, f"未知权限码：{', '.join(sorted(unknown))}")
    await session.execute(delete(RolePermission).where(RolePermission.role_id == id))
    for code in sorted(set(body.permission_codes)):
        session.add(RolePermission(role_id=id, permission_code=code))
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="role.set_permissions",
        summary=f"更新角色权限 {role.name}",
        target_type="role",
        target_id=id,
        request=request,
    )
    await session.commit()
    await session.refresh(role)
    return await _role_detail(session, role)


@router.get("/permissions", operation_id="adminListPermissions", response_model=PermissionList)
async def list_permissions(session: Session, _user: AdminUser = Depends(require("role:read"))) -> PermissionList:
    rows = (await session.execute(select(Permission).order_by(Permission.sort_order, Permission.code))).scalars().all()
    return PermissionList(
        items=[
            PermissionOut(code=p.code, name=p.name, group_code=p.group_code, group_name=p.group_name, sort_order=p.sort_order) for p in rows
        ]
    )
