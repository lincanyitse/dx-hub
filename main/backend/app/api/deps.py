"""路由依赖：会话、当前用户、权限校验。"""

from __future__ import annotations

from collections.abc import AsyncIterator, Awaitable, Callable

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.core.security import decode_access_token
from app.db.models import AdminUser
from app.db.session import get_session
from app.services.authz import effective_permissions, has_permission

bearer = HTTPBearer(auto_error=False, scheme_name="bearerAuth")

SessionDep = AsyncIterator[AsyncSession]

CurrentUser = AdminUser


async def current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    session: AsyncSession = Depends(get_session),
    settings: Settings = Depends(get_settings),
) -> AdminUser:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise AppError(401, "需要登录")
    try:
        user_id = decode_access_token(settings, credentials.credentials)
    except PermissionError as exc:
        raise AppError(401, "登录已失效") from exc
    user = await session.get(AdminUser, user_id)
    if user is None or user.status != "enabled":
        raise AppError(401, "需要登录")
    return user


def require(code: str) -> Callable[..., Awaitable[AdminUser]]:
    async def dependency(user: AdminUser = Depends(current_user)) -> AdminUser:
        if not has_permission(set(effective_permissions(user.roles)), code):
            raise AppError(403, f"缺少权限：{code}")
        return user

    return dependency


async def request_context(request: Request) -> Request:
    return request
