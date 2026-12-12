"""初始化首个管理员：判定、并发保护与共享创建逻辑。"""

from __future__ import annotations

from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.security import hash_password
from app.db.models import AdminUser, Role, UserRole

_ADMIN_LOCK_KEY = "dxhub_admin_init"


async def has_admin(session: AsyncSession) -> bool:
    statement = (
        select(AdminUser.id)
        .join(UserRole, UserRole.user_id == AdminUser.id)
        .join(Role, Role.id == UserRole.role_id)
        .where(Role.code == "admin", AdminUser.status == "enabled")
        .limit(1)
    )
    return (await session.execute(statement)).first() is not None


async def ensure_admin_role(session: AsyncSession) -> Role:
    role = (await session.execute(select(Role).where(Role.code == "admin"))).scalar_one_or_none()
    if role is None:
        role = Role(code="admin", name="管理员", description="拥有全部权限", is_system=True, status="enabled")
        session.add(role)
        await session.flush()
    return role


async def create_admin(
    session: AsyncSession,
    *,
    email: str,
    password: str,
    display_name: str | None = None,
) -> AdminUser:
    email = email.strip().lower()
    exists = (await session.execute(select(AdminUser.id).where(AdminUser.email == email).limit(1))).first()
    if exists:
        raise AppError(409, "邮箱已存在")
    user = AdminUser(
        email=email,
        display_name=display_name or email.split("@")[0],
        password_hash=hash_password(password),
        status="enabled",
        roles=[await ensure_admin_role(session)],
    )
    session.add(user)
    await session.flush()
    return user


async def initialize(session: AsyncSession, *, email: str, password: str, display_name: str) -> AdminUser:
    """并发安全地创建首个管理员；已初始化或状态异常时抛 409。"""
    # 事务级 advisory lock：两个并发初始化只能有一个通过判定。
    await session.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": _ADMIN_LOCK_KEY})
    if await has_admin(session):
        raise AppError(409, "系统已初始化")
    total = (await session.execute(select(func.count()).select_from(AdminUser))).scalar_one()
    if total:
        raise AppError(409, "已存在用户但没有启用的管理员，请用 CLI 修复")
    return await create_admin(session, email=email, password=password, display_name=display_name)
