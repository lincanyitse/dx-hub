"""管理员会话。"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError
from app.core.security import (
    hash_password,
    hash_token,
    new_token,
    verify_password,
)
from app.db.models import AdminUser, RefreshToken


async def create_admin(session: AsyncSession, email: str, password: str) -> AdminUser:
    existing = await session.scalar(select(AdminUser).where(AdminUser.email == email))
    if existing is not None:
        raise AppError(409, "email_taken", "这个邮箱已经是管理员")
    user = AdminUser(email=email, password_hash=hash_password(password))
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


async def authenticate(session: AsyncSession, email: str, password: str) -> AdminUser:
    user = await session.scalar(select(AdminUser).where(AdminUser.email == email))
    if user is None or not verify_password(password, user.password_hash):
        raise AppError(401, "auth_invalid_credentials", "邮箱或密码不正确")
    return user


async def issue_refresh(session: AsyncSession, settings: Settings, user: AdminUser) -> str:
    token = new_token()
    row = RefreshToken(
        user_id=user.id,
        token_hash=hash_token(token),
        family_id=str(uuid.uuid4()),
        expires_at=datetime.now(UTC) + timedelta(days=settings.refresh_token_ttl_days),
    )
    session.add(row)
    await session.commit()
    return token


async def rotate_refresh(session: AsyncSession, settings: Settings, raw_token: str) -> tuple[AdminUser, str]:
    row = await session.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(raw_token)))
    if row is None:
        raise AppError(401, "auth_required", "登录已失效")
    if row.revoked_at is not None:
        await session.execute(
            update(RefreshToken)
            .where(RefreshToken.family_id == row.family_id)
            .values(revoked_at=datetime.now(UTC))
        )
        await session.commit()
        raise AppError(401, "auth_required", "登录已失效")
    if row.expires_at < datetime.now(UTC):
        raise AppError(401, "auth_required", "登录已失效")
    user = await session.get(AdminUser, row.user_id)
    if user is None:
        raise AppError(401, "auth_required", "登录已失效")
    row.revoked_at = datetime.now(UTC)
    fresh = new_token()
    session.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_token(fresh),
            family_id=row.family_id,
            expires_at=datetime.now(UTC) + timedelta(days=settings.refresh_token_ttl_days),
        )
    )
    await session.commit()
    return user, fresh


async def revoke_refresh(session: AsyncSession, raw_token: str) -> None:
    row = await session.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(raw_token)))
    if row is not None and row.revoked_at is None:
        row.revoked_at = datetime.now(UTC)
        await session.commit()


async def change_password(
    session: AsyncSession,
    user: AdminUser,
    current_password: str,
    new_password: str,
    current_refresh: str | None,
) -> None:
    if not verify_password(current_password, user.password_hash):
        raise AppError(401, "auth_invalid_credentials", "当前密码不正确")
    user.password_hash = hash_password(new_password)
    keep_hash = hash_token(current_refresh) if current_refresh else None
    rows = (
        await session.scalars(
            select(RefreshToken).where(
                RefreshToken.user_id == user.id,
                RefreshToken.revoked_at.is_(None),
            )
        )
    ).all()
    now = datetime.now(UTC)
    for row in rows:
        if keep_hash is None or row.token_hash != keep_hash:
            row.revoked_at = now
    await session.commit()
