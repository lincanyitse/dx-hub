"""权限计算与用户上下文。"""

from __future__ import annotations

from app.core.rbac import ALL_PERMISSION_CODES, manage_implies
from app.db.models import Role


def effective_permissions(roles: list[Role]) -> set[str]:
    """启用的角色取并集；系统角色展开全部权限码；manage 蕴含 read。"""
    codes: set[str] = set()
    for role in roles:
        if role.status != "enabled":
            continue
        if role.is_system:
            codes.update(ALL_PERMISSION_CODES)
        else:
            codes.update(p.code for p in role.permissions)
    codes.update(manage_implies(code) for code in list(codes) if code.endswith(":read") and manage_implies(code) in codes)
    return codes


def has_permission(codes: set[str], code: str) -> bool:
    if code in codes:
        return True
    manage = manage_implies(code)
    return manage != code and manage in codes
