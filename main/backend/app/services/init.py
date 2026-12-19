"""初始化首个管理员：判定、并发保护与共享创建逻辑。"""

from __future__ import annotations

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.core.security import hash_password
from app.db.models import AdminUser, Role, SiteBuilderSettings, SystemVar, UserRole
from app.services.reference_data import install_reference_data
from app.services.repository import ensure_unique

_ADMIN_LOCK_KEY = "dxhub_admin_init"


def _admin_exists():
    return (
        select(AdminUser.id)
        .join(UserRole, UserRole.user_id == AdminUser.id)
        .join(Role, Role.id == UserRole.role_id)
        .where(Role.code == "admin", AdminUser.status == "enabled")
        .exists()
    )


async def has_admin(session: AsyncSession) -> bool:
    return bool((await session.execute(select(_admin_exists()))).scalar_one())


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
    await ensure_unique(session, AdminUser.email, email, message="邮箱已存在")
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


async def initialize(
    session: AsyncSession,
    *,
    email: str,
    password: str,
    display_name: str,
    site_name: str | None = None,
    owner_email: str | None = None,
    enable_public_site: bool = False,
) -> AdminUser:
    """并发安全地创建首个管理员；已有启用管理员时抛 409。"""
    # 事务级 advisory lock：两个并发初始化只能有一个通过判定。
    await session.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": _ADMIN_LOCK_KEY})
    if await has_admin(session):
        raise AppError(409, "系统已初始化")
    # 初始化即安装参考数据（权限、角色、菜单、字典、系统变量），否则后台导航为空。
    await install_reference_data(session)
    user = await create_admin(session, email=email, password=password, display_name=display_name)

    var_updates: dict[str, str] = {}
    if site_name:
        var_updates["site.name"] = site_name.strip()
        var_updates["admin.brand_name"] = site_name.strip()
    if owner_email:
        var_updates["contact.email"] = owner_email
        var_updates["footer.email"] = owner_email
    if var_updates:
        rows = (await session.execute(select(SystemVar).where(SystemVar.code.in_(var_updates)))).scalars().all()
        for row in rows:
            row.value = var_updates[row.code]

    settings_row = (await session.execute(select(SiteBuilderSettings).order_by(SiteBuilderSettings.id).limit(1))).scalar_one_or_none()
    if settings_row is None:
        session.add(SiteBuilderSettings(site_enabled=enable_public_site, schedule_enabled=enable_public_site))
    else:
        settings_row.site_enabled = enable_public_site
        settings_row.schedule_enabled = enable_public_site
    await session.flush()
    return user
