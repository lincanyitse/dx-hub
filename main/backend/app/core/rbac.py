"""RBAC 权限码与常量。"""

from __future__ import annotations

PERMISSION_CODES: dict[str, tuple[str, str, str, int]] = {
    # code: (name, group_code, group_name, sort_order)
    "dashboard:read": ("查看仪表盘", "dashboard", "仪表盘", 1),
    "work:read": ("查看作品", "content", "内容", 10),
    "work:write": ("维护作品", "content", "内容", 11),
    "post:read": ("查看文章", "content", "内容", 12),
    "post:write": ("维护文章", "content", "内容", 13),
    "post:publish": ("发布文章", "content", "内容", 14),
    "taxonomy:read": ("查看分类与标签", "content", "内容", 15),
    "taxonomy:write": ("维护分类与标签", "content", "内容", 16),
    "page:read": ("查看页面模板", "content", "内容", 17),
    "page:manage": ("维护页面模板", "content", "内容", 18),
    "resume:read": ("查看简历", "resume", "简历", 20),
    "resume:write": ("维护简历", "resume", "简历", 21),
    "inquiry:read": ("查看询盘", "inquiry", "询盘", 30),
    "inquiry:update": ("处理询盘", "inquiry", "询盘", 31),
    "user:read": ("查看用户", "system", "系统", 40),
    "user:manage": ("维护用户", "system", "系统", 41),
    "role:read": ("查看角色", "system", "系统", 42),
    "role:manage": ("维护角色", "system", "系统", 43),
    "menu:read": ("查看菜单", "system", "系统", 44),
    "menu:manage": ("维护菜单", "system", "系统", 45),
    "dict:read": ("查看字典", "system", "系统", 46),
    "dict:manage": ("维护字典", "system", "系统", 47),
    "log:read": ("查看操作日志", "system", "系统", 48),
    "site:read": ("查看公开站状态", "system", "系统", 50),
    "site:rebuild": ("重建公开站", "system", "系统", 51),
    "backup:read": ("导出备份", "system", "系统", 52),
    "backup:restore": ("导入备份", "system", "系统", 53),
    "media:read": ("查看媒体库", "system", "系统", 56),
    "media:write": ("维护媒体", "system", "系统", 49),
    "sysvar:read": ("查看系统变量", "system", "系统", 54),
    "sysvar:manage": ("维护系统变量", "system", "系统", 55),
    "storage:read": ("查看存储设置", "system", "系统", 57),
    "storage:manage": ("维护存储设置", "system", "系统", 58),
}

ALL_PERMISSION_CODES = tuple(PERMISSION_CODES)

EDITOR_PERMISSION_CODES = (
    "work:read",
    "work:write",
    "post:read",
    "post:write",
    "post:publish",
    "taxonomy:read",
    "taxonomy:write",
    "resume:read",
    "resume:write",
    "inquiry:read",
    "inquiry:update",
    "dashboard:read",
    "media:read",
    "media:write",
)

VIEWER_PERMISSION_CODES = ("dashboard:read", "work:read", "post:read", "inquiry:read")


def manage_implies(code: str) -> str:
    """`x:manage` 满足对应的 `x:read` 检查。"""
    return code.replace(":read", ":manage")
