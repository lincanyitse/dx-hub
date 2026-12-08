"""后台鉴权依赖。挂在后台路由上，登录相关入口除外。"""

from __future__ import annotations

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import decode_access_token
from app.db.models import AdminUser
from app.db.session import get_session

bearer = HTTPBearer(auto_error=False, scheme_name="bearerAuth")


async def require_admin(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    session: AsyncSession = Depends(get_session),
) -> AdminUser:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise AppError(401, "auth_required", "需要登录")
    try:
        user_id = decode_access_token(get_settings(), credentials.credentials)
    except PermissionError as exc:
        raise AppError(401, "auth_required", "登录已失效") from exc
    user = await session.get(AdminUser, user_id)
    if user is None:
        raise AppError(401, "auth_required", "需要登录")
    return user
