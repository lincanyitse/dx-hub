"""登录、刷新、登出和改密。"""

from __future__ import annotations

import time
from collections import defaultdict

from fastapi import APIRouter, Cookie, Depends, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import require_admin
from app.core.config import Settings, get_settings
from app.core.cookies import REFRESH_COOKIE, clear_refresh_cookie, set_refresh_cookie
from app.core.errors import AppError
from app.core.security import create_access_token
from app.db.models import AdminUser
from app.db.session import get_session
from app.schemas.auth import AdminProfile, LoginRequest, PasswordChange, TokenResponse
from app.schemas.models import ErrorResponse
from app.services.auth import (
    authenticate,
    change_password,
    issue_refresh,
    revoke_refresh,
    rotate_refresh,
)

public_router = APIRouter(prefix="/admin/auth", tags=["admin"])
protected_router = APIRouter(prefix="/admin/auth", tags=["admin"], dependencies=[Depends(require_admin)])

_attempts: dict[str, list[float]] = defaultdict(list)
_WINDOW = 15 * 60
_LIMIT = 10


def _limit(key: str) -> None:
    now = time.monotonic()
    recent = [stamp for stamp in _attempts[key] if now - stamp < _WINDOW]
    if len(recent) >= _LIMIT:
        raise AppError(429, "rate_limited", "尝试次数过多，请稍后再试")
    recent.append(now)
    _attempts[key] = recent


def _token_body(settings: Settings, user_id: int) -> TokenResponse:
    token, ttl = create_access_token(settings, user_id)
    return TokenResponse(access_token=token, expires_in=ttl)


@public_router.post("/login", operation_id="loginAdmin", responses={401: {"model": ErrorResponse}})
async def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    _limit(f"{request.client.host if request.client else 'unknown'}:{body.email}")
    user = await authenticate(session, str(body.email), body.password)
    refresh = await issue_refresh(session, settings, user)
    set_refresh_cookie(response, settings, refresh)
    return _token_body(settings, user.id)


@public_router.post("/refresh", operation_id="refreshAdminSession", responses={401: {"model": ErrorResponse}})
async def refresh(
    response: Response,
    dxhub_refresh: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    if not dxhub_refresh:
        raise AppError(401, "auth_required", "登录已失效")
    user, fresh = await rotate_refresh(session, settings, dxhub_refresh)
    set_refresh_cookie(response, settings, fresh)
    return _token_body(settings, user.id)


@public_router.post("/logout", operation_id="logoutAdmin", status_code=204)
async def logout(
    response: Response,
    dxhub_refresh: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> None:
    if dxhub_refresh:
        await revoke_refresh(session, dxhub_refresh)
    clear_refresh_cookie(response, settings)


@protected_router.get("/me", operation_id="getAdminMe", responses={401: {"model": ErrorResponse}})
async def me(user: AdminUser = Depends(require_admin)) -> AdminProfile:
    return AdminProfile(id=user.id, email=user.email)


@protected_router.post("/password", operation_id="changeAdminPassword", status_code=204)
async def password(
    body: PasswordChange,
    response: Response,
    user: AdminUser = Depends(require_admin),
    dxhub_refresh: str | None = Cookie(default=None, alias=REFRESH_COOKIE),
    session: AsyncSession = Depends(get_session),
) -> None:
    await change_password(session, user, body.current_password, body.new_password, dxhub_refresh)
    response.status_code = 204
