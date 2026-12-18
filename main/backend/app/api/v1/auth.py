"""登录、当前用户、登出、改密。"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user
from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.core.security import create_access_token, hash_password, verify_password
from app.db.models import AdminUser
from app.db.session import get_session
from app.schemas.users import ChangePasswordRequest, CurrentUser, InitRequest, InitStatus, LoginRequest, LoginResponse
from app.services import init as init_service
from app.services import logs
from app.services.authz import effective_permissions
from app.services.serialize import role_ref, utc_now

router = APIRouter(prefix="/admin/auth", tags=["Auth"])


def current_user_out(user: AdminUser) -> CurrentUser:
    return CurrentUser(
        id=user.id,
        email=user.email,
        display_name=user.display_name,
        last_login_at=user.last_login_at,
        status=user.status,
        roles=[role_ref(r) for r in user.roles],
        permissions=effective_permissions(user.roles),
    )


async def _finish_login(
    session: AsyncSession,
    *,
    user: AdminUser,
    request: Request,
    settings: Settings,
    action: str,
    summary: str,
) -> LoginResponse:
    user.last_login_at = utc_now()
    await logs.record(session, user=user, user_email=user.email, action=action, summary=summary, request=request)
    await session.commit()
    token = create_access_token(settings, user.id)
    return LoginResponse(token=token, user=current_user_out(user))


@router.get("/init-status", operation_id="adminInitStatus", response_model=InitStatus)
async def init_status(session: AsyncSession = Depends(get_session)) -> InitStatus:
    return InitStatus(initialized=await init_service.has_admin(session))


@router.post("/init", operation_id="adminInit", response_model=LoginResponse)
async def init_first_admin(
    body: InitRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> LoginResponse:
    user = await init_service.initialize(
        session,
        email=str(body.email),
        password=body.password,
        display_name=body.display_name,
        site_name=body.site_name,
        owner_email=str(body.owner_email) if body.owner_email else None,
        enable_public_site=body.enable_public_site,
    )
    return await _finish_login(session, user=user, request=request, settings=settings, action="auth.init", summary="初始化管理员")


@router.post("/login", operation_id="adminLogin", response_model=LoginResponse)
async def login(
    body: LoginRequest,
    request: Request,
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> LoginResponse:
    user = (await session.execute(select(AdminUser).where(AdminUser.email == str(body.email).lower()))).scalar_one_or_none()
    if user is None or not verify_password(body.password, user.password_hash):
        raise AppError(401, "邮箱或密码不正确")
    if user.status != "enabled":
        raise AppError(401, "账号已停用")
    return await _finish_login(session, user=user, request=request, settings=settings, action="auth.login", summary="登录后台")


@router.get("/me", operation_id="adminMe", response_model=CurrentUser)
async def me(user: AdminUser = Depends(current_user)) -> CurrentUser:
    return current_user_out(user)


@router.post("/logout", operation_id="adminLogout", status_code=204)
async def logout(_user: AdminUser = Depends(current_user)) -> Response:
    return Response(status_code=204)


@router.put("/password", operation_id="changePassword", status_code=204)
async def change_password(
    body: ChangePasswordRequest,
    session: AsyncSession = Depends(get_session),
    user: AdminUser = Depends(current_user),
) -> Response:
    if not verify_password(body.current_password, user.password_hash):
        raise AppError(422, "当前密码不正确")
    user.password_hash = hash_password(body.new_password)
    await session.commit()
    return Response(status_code=204)
