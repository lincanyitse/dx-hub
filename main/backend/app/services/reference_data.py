"""参考数据：系统运行所需的权限、角色、菜单与字典。

这些数据在初始化首个管理员时自动安装，CLI 的 seed 命令也复用它；
与演示内容（分类、标签、作品、文章等）分开。
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rbac import EDITOR_PERMISSION_CODES, PERMISSION_CODES, VIEWER_PERMISSION_CODES
from app.db.models import DictItem, DictType, Menu, Permission, Role, RolePermission, SystemVar
from app.services.system_vars_data import DEFAULT_SYSTEM_VARS

MENUS: list[dict] = [
    {"code": "workbench", "menu_type": "module", "label": "工作台", "sort_order": 1},
    {
        "code": "grp-daily",
        "menu_type": "group",
        "label": "日常工作",
        "parent": "workbench",
        "sort_order": 1,
    },
    {
        "code": "dashboard-view",
        "menu_type": "service",
        "label": "仪表盘",
        "path": "dashboard.html",
        "parent": "grp-daily",
        "sort_order": 1,
    },
    {
        "code": "inquiry-list",
        "menu_type": "service",
        "label": "询盘管理",
        "path": "inquiries.html",
        "parent": "grp-daily",
        "sort_order": 2,
        "permission_code": "inquiry:read",
    },
    {
        "code": "inquiry-update",
        "menu_type": "button",
        "label": "处理询盘",
        "parent": "inquiry-list",
        "sort_order": 1,
        "permission_code": "inquiry:update",
    },
    {"code": "content", "menu_type": "module", "label": "内容", "sort_order": 2},
    {
        "code": "grp-showcase",
        "menu_type": "group",
        "label": "个人展示",
        "parent": "content",
        "sort_order": 1,
    },
    {
        "code": "works",
        "menu_type": "service",
        "label": "作品",
        "path": "works.html",
        "parent": "grp-showcase",
        "sort_order": 1,
        "permission_code": "work:read",
    },
    {
        "code": "works-create",
        "menu_type": "button",
        "label": "新建作品",
        "parent": "works",
        "sort_order": 1,
        "permission_code": "work:write",
    },
    {
        "code": "works-update",
        "menu_type": "button",
        "label": "编辑作品",
        "parent": "works",
        "sort_order": 2,
        "permission_code": "work:write",
    },
    {
        "code": "works-delete",
        "menu_type": "button",
        "label": "删除作品",
        "parent": "works",
        "sort_order": 3,
        "permission_code": "work:write",
    },
    {
        "code": "resume-list",
        "menu_type": "service",
        "label": "简历",
        "path": "resume-list.html",
        "parent": "grp-showcase",
        "sort_order": 2,
        "permission_code": "resume:read",
    },
    {
        "code": "resumes-create",
        "menu_type": "button",
        "label": "新建简历",
        "parent": "resume-list",
        "sort_order": 1,
        "permission_code": "resume:write",
    },
    {
        "code": "resumes-update",
        "menu_type": "button",
        "label": "保存简历",
        "parent": "resume-list",
        "sort_order": 2,
        "permission_code": "resume:write",
    },
    {
        "code": "resumes-set-default",
        "menu_type": "button",
        "label": "设为默认简历",
        "parent": "resume-list",
        "sort_order": 3,
        "permission_code": "resume:write",
    },
    {
        "code": "resumes-delete",
        "menu_type": "button",
        "label": "删除简历",
        "parent": "resume-list",
        "sort_order": 4,
        "permission_code": "resume:write",
    },
    {
        "code": "grp-blog",
        "menu_type": "group",
        "label": "博客",
        "parent": "content",
        "sort_order": 2,
    },
    {
        "code": "blog",
        "menu_type": "service",
        "label": "文章",
        "path": "blog.html",
        "parent": "grp-blog",
        "sort_order": 1,
        "permission_code": "post:read",
    },
    {
        "code": "blog-create",
        "menu_type": "button",
        "label": "新建文章",
        "parent": "blog",
        "sort_order": 1,
        "permission_code": "post:write",
    },
    {
        "code": "blog-publish",
        "menu_type": "button",
        "label": "发布文章",
        "parent": "blog",
        "sort_order": 2,
        "permission_code": "post:publish",
    },
    {
        "code": "blog-import",
        "menu_type": "button",
        "label": "批量导入文章",
        "parent": "blog",
        "sort_order": 3,
        "permission_code": "post:write",
    },
    {
        "code": "blog-save",
        "menu_type": "button",
        "label": "保存文章",
        "parent": "blog",
        "sort_order": 4,
        "permission_code": "post:write",
    },
    {
        "code": "blog-retract",
        "menu_type": "button",
        "label": "撤回/删除文章",
        "parent": "blog",
        "sort_order": 5,
        "permission_code": "post:write",
    },
    {
        "code": "blog-preview",
        "menu_type": "button",
        "label": "预览文章",
        "parent": "blog",
        "sort_order": 6,
        "permission_code": "post:write",
    },
    {
        "code": "grp-media",
        "menu_type": "group",
        "label": "多媒体",
        "parent": "content",
        "sort_order": 3,
    },
    {
        "code": "media",
        "menu_type": "service",
        "label": "媒体库",
        "path": "media.html",
        "parent": "grp-media",
        "sort_order": 1,
        "permission_code": "media:read",
    },
    {
        "code": "media-upload",
        "menu_type": "button",
        "label": "上传媒体",
        "parent": "media",
        "sort_order": 1,
        "permission_code": "media:write",
    },
    {
        "code": "media-delete",
        "menu_type": "button",
        "label": "删除媒体",
        "parent": "media",
        "sort_order": 2,
        "permission_code": "media:write",
    },
    {"code": "website", "menu_type": "module", "label": "公开站", "sort_order": 3},
    {
        "code": "grp-templates",
        "menu_type": "group",
        "label": "模板管理",
        "parent": "website",
        "sort_order": 1,
    },
    {
        "code": "page-templates",
        "menu_type": "service",
        "label": "模板管理",
        "path": "page-templates.html",
        "parent": "grp-templates",
        "sort_order": 1,
        "permission_code": "page:read",
    },
    {
        "code": "templates-edit",
        "menu_type": "button",
        "label": "维护模板",
        "parent": "page-templates",
        "sort_order": 1,
        "permission_code": "page:manage",
    },
    {
        "code": "page-columns",
        "menu_type": "service",
        "label": "栏目管理",
        "path": "page-columns.html",
        "parent": "grp-templates",
        "sort_order": 2,
        "permission_code": "page:read",
    },
    {
        "code": "columns-edit",
        "menu_type": "button",
        "label": "维护栏目",
        "parent": "page-columns",
        "sort_order": 1,
        "permission_code": "page:manage",
    },
    {
        "code": "column-contents",
        "menu_type": "service",
        "label": "内容管理",
        "path": "column-contents.html",
        "parent": "grp-templates",
        "sort_order": 3,
        "permission_code": "page:read",
    },
    {
        "code": "items-edit",
        "menu_type": "button",
        "label": "维护内容关联",
        "parent": "column-contents",
        "sort_order": 1,
        "permission_code": "page:manage",
    },
    {
        "code": "site-nav",
        "menu_type": "service",
        "label": "导航管理",
        "path": "site-nav.html",
        "parent": "grp-templates",
        "sort_order": 4,
        "permission_code": "page:read",
    },
    {
        "code": "site-nav-edit",
        "menu_type": "button",
        "label": "维护导航",
        "parent": "site-nav",
        "sort_order": 1,
        "permission_code": "page:manage",
    },
    {
        "code": "grp-site-ops",
        "menu_type": "group",
        "label": "站点运行",
        "parent": "website",
        "sort_order": 2,
    },
    {
        "code": "site",
        "menu_type": "service",
        "label": "公开站",
        "path": "site.html",
        "parent": "grp-site-ops",
        "sort_order": 1,
        "permission_code": "site:read",
    },
    {
        "code": "site-rebuild",
        "menu_type": "button",
        "label": "重建公开站",
        "parent": "site",
        "sort_order": 1,
        "permission_code": "site:rebuild",
    },
    {
        "code": "site-settings",
        "menu_type": "button",
        "label": "保存公开站设置",
        "parent": "site",
        "sort_order": 2,
        "permission_code": "site:rebuild",
    },
    {
        "code": "backup",
        "menu_type": "service",
        "label": "备份",
        "path": "backup.html",
        "parent": "grp-site-ops",
        "sort_order": 2,
        "permission_code": "backup:read",
    },
    {
        "code": "backup-export",
        "menu_type": "button",
        "label": "导出备份",
        "parent": "backup",
        "sort_order": 1,
        "permission_code": "backup:read",
    },
    {
        "code": "backup-restore",
        "menu_type": "button",
        "label": "导入备份",
        "parent": "backup",
        "sort_order": 2,
        "permission_code": "backup:restore",
    },
    {"code": "system", "menu_type": "module", "label": "系统", "sort_order": 4},
    {
        "code": "grp-rbac",
        "menu_type": "group",
        "label": "系统权限",
        "parent": "system",
        "sort_order": 1,
    },
    {
        "code": "users",
        "menu_type": "service",
        "label": "用户",
        "path": "users.html",
        "parent": "grp-rbac",
        "sort_order": 1,
        "permission_code": "user:read",
    },
    {
        "code": "users-create",
        "menu_type": "button",
        "label": "新建用户",
        "parent": "users",
        "sort_order": 1,
        "permission_code": "user:manage",
    },
    {
        "code": "users-reset",
        "menu_type": "button",
        "label": "重置密码",
        "parent": "users",
        "sort_order": 2,
        "permission_code": "user:manage",
    },
    {
        "code": "users-update",
        "menu_type": "button",
        "label": "保存用户",
        "parent": "users",
        "sort_order": 3,
        "permission_code": "user:manage",
    },
    {
        "code": "roles",
        "menu_type": "service",
        "label": "角色",
        "path": "roles.html",
        "parent": "grp-rbac",
        "sort_order": 2,
        "permission_code": "role:read",
    },
    {
        "code": "roles-create",
        "menu_type": "button",
        "label": "新建角色",
        "parent": "roles",
        "sort_order": 1,
        "permission_code": "role:manage",
    },
    {
        "code": "roles-set-perms",
        "menu_type": "button",
        "label": "设置权限",
        "parent": "roles",
        "sort_order": 2,
        "permission_code": "role:manage",
    },
    {
        "code": "roles-update",
        "menu_type": "button",
        "label": "保存角色",
        "parent": "roles",
        "sort_order": 3,
        "permission_code": "role:manage",
    },
    {
        "code": "roles-delete",
        "menu_type": "button",
        "label": "删除角色",
        "parent": "roles",
        "sort_order": 4,
        "permission_code": "role:manage",
    },
    {
        "code": "menus",
        "menu_type": "service",
        "label": "菜单",
        "path": "menus.html",
        "parent": "grp-rbac",
        "sort_order": 3,
        "permission_code": "menu:read",
    },
    {
        "code": "menus-create",
        "menu_type": "button",
        "label": "新建菜单",
        "parent": "menus",
        "sort_order": 1,
        "permission_code": "menu:manage",
    },
    {
        "code": "menus-update",
        "menu_type": "button",
        "label": "维护菜单",
        "parent": "menus",
        "sort_order": 2,
        "permission_code": "menu:manage",
    },
    {
        "code": "grp-config",
        "menu_type": "group",
        "label": "公共配置",
        "parent": "system",
        "sort_order": 2,
    },
    {
        "code": "dicts",
        "menu_type": "service",
        "label": "字典",
        "path": "dict-types.html",
        "parent": "grp-config",
        "sort_order": 1,
        "permission_code": "dict:read",
    },
    {
        "code": "dicts-manage",
        "menu_type": "button",
        "label": "维护字典",
        "parent": "dicts",
        "sort_order": 1,
        "permission_code": "dict:manage",
    },
    {
        "code": "sysvars",
        "menu_type": "service",
        "label": "系统变量",
        "path": "sysvars.html",
        "parent": "grp-config",
        "sort_order": 2,
        "permission_code": "sysvar:read",
    },
    {
        "code": "sysvar-create",
        "menu_type": "button",
        "label": "新建系统变量",
        "parent": "sysvars",
        "sort_order": 1,
        "permission_code": "sysvar:manage",
    },
    {
        "code": "sysvar-update",
        "menu_type": "button",
        "label": "编辑系统变量",
        "parent": "sysvars",
        "sort_order": 2,
        "permission_code": "sysvar:manage",
    },
    {
        "code": "sysvar-delete",
        "menu_type": "button",
        "label": "删除系统变量",
        "parent": "sysvars",
        "sort_order": 3,
        "permission_code": "sysvar:manage",
    },
    {
        "code": "storage",
        "menu_type": "service",
        "label": "存储设置",
        "path": "storage.html",
        "parent": "grp-config",
        "sort_order": 3,
        "permission_code": "storage:read",
    },
    {
        "code": "storage-save",
        "menu_type": "button",
        "label": "保存存储设置",
        "parent": "storage",
        "sort_order": 1,
        "permission_code": "storage:manage",
    },
    {
        "code": "storage-test",
        "menu_type": "button",
        "label": "测试存储连接",
        "parent": "storage",
        "sort_order": 2,
        "permission_code": "storage:manage",
    },
    {
        "code": "grp-audit",
        "menu_type": "group",
        "label": "日志审计",
        "parent": "system",
        "sort_order": 3,
    },
    {
        "code": "logs",
        "menu_type": "service",
        "label": "操作日志",
        "path": "logs.html",
        "parent": "grp-audit",
        "sort_order": 1,
        "permission_code": "log:read",
    },
]

DICT_TYPES = [
    (
        "inquiry_project_type",
        "询盘项目类型",
        True,
        [
            ("content-site", "内容站 / 博客", True),
            ("admin-console", "管理后台", False),
            ("fullstack-product", "前后端一体的产品", False),
            ("other", "其他", False),
        ],
    ),
    (
        "inquiry_budget",
        "询盘预算范围",
        True,
        [
            ("under-20k", "2 万以内", True),
            ("20k-50k", "2–5 万", False),
            ("50k-100k", "5–10 万", False),
            ("over-100k", "10 万以上", False),
        ],
    ),
    (
        "content_tag_suggestion",
        "内容标签建议",
        False,
        [
            ("astro", "Astro", False),
            ("typescript", "TypeScript", False),
            ("design-system", "设计系统", False),
        ],
    ),
]


async def install_reference_data(session: AsyncSession) -> None:
    """幂等安装权限、角色、菜单与字典；初始化与 seed 共用。"""
    for code, (name, group_code, group_name, sort_order) in PERMISSION_CODES.items():
        if await session.get(Permission, code) is None:
            session.add(Permission(code=code, name=name, group_code=group_code, group_name=group_name, sort_order=sort_order))
    await session.flush()

    roles = {r.code: r for r in (await session.execute(select(Role))).scalars().all()}
    if "admin" not in roles:
        roles["admin"] = Role(code="admin", name="管理员", description="拥有全部权限", is_system=True, status="enabled")
        session.add(roles["admin"])
    if "editor" not in roles:
        roles["editor"] = Role(code="editor", name="编辑", description="维护内容与询盘", is_system=False, status="enabled")
        session.add(roles["editor"])
    if "viewer" not in roles:
        roles["viewer"] = Role(code="viewer", name="只读", description="只读访问", is_system=False, status="disabled")
        session.add(roles["viewer"])
    await session.flush()

    for role_code, codes in (("editor", EDITOR_PERMISSION_CODES), ("viewer", VIEWER_PERMISSION_CODES)):
        role = roles[role_code]
        existing = set((await session.execute(select(RolePermission.permission_code).where(RolePermission.role_id == role.id))).scalars())
        for code in codes:
            if code not in existing:
                session.add(RolePermission(role_id=role.id, permission_code=code))

    menus = {m.code: m for m in (await session.execute(select(Menu))).scalars().all()}
    for item in MENUS:
        if item["code"] in menus:
            continue
        parent = menus.get(item.get("parent", "")) if item.get("parent") else None
        menu = Menu(
            parent_id=parent.id if parent else None,
            code=item["code"],
            menu_type=item["menu_type"],
            label=item["label"],
            path=item.get("path"),
            sort_order=item["sort_order"],
            permission_code=item.get("permission_code"),
        )
        session.add(menu)
        await session.flush()
        menus[menu.code] = menu
    await session.flush()

    dict_types = {d.code: d for d in (await session.execute(select(DictType))).scalars().all()}
    for code, name, is_system, items in DICT_TYPES:
        if code in dict_types:
            continue
        dict_type = DictType(code=code, name=name, is_system=is_system, status="enabled")
        session.add(dict_type)
        await session.flush()
        for index, (value, label, is_default) in enumerate(items, start=1):
            session.add(DictItem(type_id=dict_type.id, value=value, label=label, sort_order=index, is_default=is_default))
        dict_types[code] = dict_type
    await session.flush()

    existing_vars = set((await session.execute(select(SystemVar.code))).scalars())
    for index, (code, name, group_code, value_type, value, description) in enumerate(DEFAULT_SYSTEM_VARS, start=1):
        if code in existing_vars:
            continue
        session.add(
            SystemVar(
                code=code,
                name=name,
                group_code=group_code,
                value_type=value_type,
                value=value,
                description=description,
                is_public=True,
                is_system=True,
                status="enabled",
                sort_order=index,
            )
        )
    await session.flush()
