"""后台用户管理。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, require
from app.core.errors import AppError
from app.core.security import hash_password
from app.db.models import AdminUser, Role
from app.db.session import get_session
from app.schemas.users import ResetPasswordRequest, UserCreate, UserDetail, UserList, UserUpdate
from app.services import logs
from app.services.serialize import user_summary

router = APIRouter(prefix="/admin/users", tags=["System"])

Session = Annotated[AsyncSession, Depends(get_session)]


async def _load(session: AsyncSession, user_id: int) -> AdminUser:
    user = await session.get(AdminUser, user_id)
    if user is None:
        raise AppError(404, "用户不存在")
    return user


async def _roles_for(session: AsyncSession, role_ids: list[int]) -> list[Role]:
    if not role_ids:
        return []
    rows = (await session.execute(select(Role).where(Role.id.in_(role_ids)))).scalars().all()
    if len(rows) != len(set(role_ids)):
        raise AppError(422, "角色不存在")
    return list(rows)


async def _enabled_admin_count(session: AsyncSession) -> int:
    return (await session.execute(select(func.count()).select_from(AdminUser).where(AdminUser.status == "enabled"))).scalar_one()


@router.get("", operation_id="adminListUsers", response_model=UserList)
async def list_users(
    session: Session,
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=100)] = 20,
    q: str | None = Query(default=None, max_length=100),
    status: str | None = None,
    role_id: int | None = None,
    _user: AdminUser = Depends(require("user:read")),
) -> UserList:
    statement = select(AdminUser)
    if q:
        statement = statement.where(
            or_(func.lower(AdminUser.display_name).contains(q.lower()), func.lower(AdminUser.email).contains(q.lower()))
        )
    if status:
        statement = statement.where(AdminUser.status == status)
    if role_id:
        statement = statement.where(AdminUser.roles.any(Role.id == role_id))
    total = (await session.execute(select(func.count()).select_from(statement.subquery()))).scalar_one()
    rows = (await session.execute(statement.order_by(AdminUser.id).offset((page - 1) * size).limit(size))).scalars().all()
    return UserList(items=[user_summary(u) for u in rows], total=total, page=page, size=size)


@router.get("/{id}", operation_id="adminGetUser", response_model=UserDetail)
async def get_user(id: int, session: Session, _user: AdminUser = Depends(require("user:read"))) -> UserDetail:
    return UserDetail(**user_summary(await _load(session, id)))


@router.post("", operation_id="adminCreateUser", status_code=201, response_model=UserDetail)
async def create_user(
    body: UserCreate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("user:manage")),
) -> UserDetail:
    email = str(body.email).lower()
    if (await session.execute(select(AdminUser.id).where(AdminUser.email == email).limit(1))).first():
        raise AppError(409, "邮箱已存在")
    created = AdminUser(
        email=email,
        display_name=body.display_name,
        password_hash=hash_password(body.password),
        status=body.status,
        roles=await _roles_for(session, body.role_ids),
    )
    session.add(created)
    await logs.record(session, user=user, user_email=user.email, action="user.create", summary=f"新建用户 {email}", request=request)
    await session.commit()
    await session.refresh(created)
    return UserDetail(**user_summary(created))


@router.patch("/{id}", operation_id="adminUpdateUser", response_model=UserDetail)
async def update_user(
    id: int,
    body: UserUpdate,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("user:manage")),
) -> UserDetail:
    target = await _load(session, id)
    if body.status is not None and body.status != "enabled":
        if target.id == user.id:
            raise AppError(409, "不能停用自己")
        if target.status == "enabled" and await _enabled_admin_count(session) <= 1:
            raise AppError(409, "不能停用最后一个启用的管理员")
    if body.display_name is not None:
        target.display_name = body.display_name
    if body.status is not None:
        target.status = body.status
    if body.role_ids is not None:
        target.roles = await _roles_for(session, body.role_ids)
    action = "user.change_status" if body.status is not None else "user.update"
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action=action,
        summary=f"更新用户 {target.email}",
        target_type="user",
        target_id=id,
        request=request,
    )
    await session.commit()
    await session.refresh(target)
    return UserDetail(**user_summary(target))


@router.put("/{id}/password", operation_id="adminResetUserPassword", status_code=204)
async def reset_password(
    id: int,
    body: ResetPasswordRequest,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("user:manage")),
) -> Response:
    target = await _load(session, id)
    target.password_hash = hash_password(body.new_password)
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="user.reset_password",
        summary=f"重置密码 {target.email}",
        target_type="user",
        target_id=id,
        request=request,
    )
    await session.commit()
    return Response(status_code=204)


__all__ = ["router", "current_user"]
