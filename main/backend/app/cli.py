"""命令行：种子数据与管理员创建。"""

from __future__ import annotations

import argparse
import asyncio
import sys
from datetime import UTC, datetime, timedelta
from functools import lru_cache

from sqlalchemy import delete, select, text

from app.core.config import Settings, get_settings
from app.core.errors import AppError
from app.core.rbac import EDITOR_PERMISSION_CODES, PERMISSION_CODES, VIEWER_PERMISSION_CODES
from app.core.security import hash_password
from app.db.base import Base
from app.db.models import (
    AdminUser,
    Category,
    DictItem,
    DictType,
    Inquiry,
    InquiryNote,
    LayoutPreference,
    Menu,
    OperationLog,
    Permission,
    Post,
    PostTag,
    Resume,
    Role,
    RolePermission,
    Tag,
    UserRole,
    Work,
    WorkTag,
)
from app.db.session import get_sessionmaker
from app.services import init as init_service

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())


@lru_cache(maxsize=8)
def _seed_hash(password: str) -> str:
    """seed 在同一进程里会被测试反复调用，argon2 每次约 80ms，缓存一份即可。"""
    return hash_password(password)


def now_minus(days: int) -> datetime:
    return datetime.now(UTC) - timedelta(days=days)


MENUS: list[dict] = [
    {"code": "dashboard", "menu_type": "directory", "label": "仪表盘", "sort_order": 1},
    {"code": "dashboard-view", "menu_type": "menu", "label": "概览", "path": "dashboard.html", "parent": "dashboard", "sort_order": 1},
    {"code": "content", "menu_type": "directory", "label": "内容", "sort_order": 2},
    {
        "code": "works",
        "menu_type": "menu",
        "label": "作品",
        "path": "works.html",
        "parent": "content",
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
        "code": "blog",
        "menu_type": "menu",
        "label": "博客",
        "path": "blog.html",
        "parent": "content",
        "sort_order": 2,
        "permission_code": "post:read",
    },
    {"code": "blog-create", "menu_type": "button", "label": "新建文章", "parent": "blog", "sort_order": 1, "permission_code": "post:write"},
    {
        "code": "blog-publish",
        "menu_type": "button",
        "label": "发布文章",
        "parent": "blog",
        "sort_order": 2,
        "permission_code": "post:publish",
    },
    {"code": "inquiries", "menu_type": "directory", "label": "询盘", "sort_order": 3},
    {
        "code": "inquiry-list",
        "menu_type": "menu",
        "label": "询盘列表",
        "path": "inquiries.html",
        "parent": "inquiries",
        "sort_order": 1,
        "permission_code": "inquiry:read",
    },
    {"code": "resume", "menu_type": "directory", "label": "简历", "sort_order": 4},
    {
        "code": "resume-list",
        "menu_type": "menu",
        "label": "简历列表",
        "path": "resume-list.html",
        "parent": "resume",
        "sort_order": 1,
        "permission_code": "resume:read",
    },
    {"code": "system", "menu_type": "directory", "label": "系统", "sort_order": 5},
    {
        "code": "users",
        "menu_type": "menu",
        "label": "用户",
        "path": "users.html",
        "parent": "system",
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
        "code": "roles",
        "menu_type": "menu",
        "label": "角色",
        "path": "roles.html",
        "parent": "system",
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
        "code": "menus",
        "menu_type": "menu",
        "label": "菜单",
        "path": "menus.html",
        "parent": "system",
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
        "code": "dicts",
        "menu_type": "menu",
        "label": "字典",
        "path": "dict-types.html",
        "parent": "system",
        "sort_order": 4,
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
        "code": "logs",
        "menu_type": "menu",
        "label": "操作日志",
        "path": "logs.html",
        "parent": "system",
        "sort_order": 5,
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

CATEGORIES = [("engineering", "工程", 1), ("tooling", "工具", 2), ("essay", "随笔", 3)]
TAGS = [
    ("web-app", "Web 应用", "#2563eb"),
    ("devtool", "开发者工具", "#7c3aed"),
    ("opensource", "开源", "#059669"),
    ("react", "React", "#0ea5e9"),
    ("astro", "Astro", "#9c3a26"),
    ("fastapi", "FastAPI", "#059669"),
    ("typescript", "TypeScript", "#2563eb"),
    ("freelance", "自由职业", "#c2410c"),
]


async def seed(settings: Settings, with_demo_users: bool = False) -> None:
    async with get_sessionmaker()() as session:
        for code, (name, group_code, group_name, sort_order) in PERMISSION_CODES.items():
            if await session.get(Permission, code) is None:
                session.add(Permission(code=code, name=name, group_code=group_code, group_name=group_name, sort_order=sort_order))
        await session.flush()

        roles = {r.code: r for r in (await session.execute(select(Role))).scalars().all()}
        if "admin" not in roles:
            admin_role = Role(code="admin", name="管理员", description="拥有全部权限", is_system=True, status="enabled")
            session.add(admin_role)
            roles["admin"] = admin_role
        if "editor" not in roles:
            editor = Role(code="editor", name="编辑", description="维护内容与询盘", is_system=False, status="enabled")
            session.add(editor)
            roles["editor"] = editor
        if "viewer" not in roles:
            viewer = Role(code="viewer", name="只读", description="只读访问", is_system=False, status="disabled")
            session.add(viewer)
            roles["viewer"] = viewer
        await session.flush()

        for role_code, codes in (("editor", EDITOR_PERMISSION_CODES), ("viewer", VIEWER_PERMISSION_CODES)):
            role = roles[role_code]
            existing = set(
                (await session.execute(select(RolePermission.permission_code).where(RolePermission.role_id == role.id))).scalars()
            )
            for code in codes:
                if code not in existing:
                    session.add(RolePermission(role_id=role.id, permission_code=code))

        users = {u.email: u for u in (await session.execute(select(AdminUser))).scalars().all()}
        if with_demo_users:
            if "admin@example.com" not in users:
                admin_user = AdminUser(
                    email="admin@example.com",
                    display_name="林澈",
                    password_hash=_seed_hash(settings.seed_password),
                    status="enabled",
                    roles=[roles["admin"]],
                )
                session.add(admin_user)
                users[admin_user.email] = admin_user
            if "editor@example.com" not in users:
                editor_user = AdminUser(
                    email="editor@example.com",
                    display_name="周编辑",
                    password_hash=_seed_hash(settings.seed_password),
                    status="enabled",
                    roles=[roles["editor"]],
                )
                session.add(editor_user)
                users[editor_user.email] = editor_user
            if "assistant@example.com" not in users:
                session.add(
                    AdminUser(
                        email="assistant@example.com",
                        display_name="实习助理",
                        password_hash=_seed_hash(settings.seed_password),
                        status="disabled",
                        roles=[roles["editor"]],
                    )
                )
        await session.flush()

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

        categories = {c.slug: c for c in (await session.execute(select(Category))).scalars().all()}
        for slug, name, sort_order in CATEGORIES:
            if slug not in categories:
                category = Category(slug=slug, name=name, sort_order=sort_order)
                session.add(category)
                categories[slug] = category
        tags = {t.slug: t for t in (await session.execute(select(Tag))).scalars().all()}
        for slug, name, color in TAGS:
            if slug not in tags:
                tag = Tag(slug=slug, name=name, color=color)
                session.add(tag)
                tags[slug] = tag
        await session.flush()

        await _seed_content(session, categories, tags)
        await _seed_resumes(session)
        await _seed_inquiries(session)
        await _seed_logs(session, users)
        await session.commit()
        print(f"种子数据完成：管理账号 admin@example.com / {settings.seed_password}")


async def _seed_content(session, categories, tags) -> None:
    works = {w.slug: w for w in (await session.execute(select(Work))).scalars().all()}
    work_rows = [
        (
            "self-serve-publisher",
            "内容团队的自助发布台",
            "让三位编辑不用再排队找技术，自己完成从草稿到发布的全流程。",
            2026,
            "published",
            1,
            ["web-app", "react", "fastapi"],
        ),
        (
            "design-system-sketcher",
            "面向设计系统的手稿工具",
            "低保真画布，产出直接可用的 design token。",
            2025,
            "published",
            2,
            ["devtool", "typescript"],
        ),
        ("inquiry-workflow", "小团队的询盘工作流", "把零散的邮件询盘收拢成可跟进的状态列表。", 2024, "draft", 3, ["web-app"]),
        (
            "astro-theme-plugin",
            "静态站生成器的主题插件",
            "为 Astro 提供一套可组合的排版主题。",
            2025,
            "published",
            4,
            ["opensource", "astro"],
        ),
    ]
    for index, (slug, title, summary, year, status, sort_order, tag_slugs) in enumerate(work_rows):
        if slug in works:
            continue
        work = Work(
            slug=slug,
            title=title,
            summary=summary,
            year=year,
            status=status,
            sort_order=sort_order,
            published_at=now_minus(30 + index) if status == "published" else None,
            body_md=(
                f"## 背景\n\n{summary}\n\n## 过程\n\n用两到三周先画清流程，再决定技术选型。"
                "\n\n## 成果\n\n交付后无需工程师介入即可完成日常发布。"
            ),
            role="独立开发：前端、接口、部署",
            tech_stack=["React", "TypeScript", "FastAPI", "PostgreSQL", "Docker"],
            period=f"{year} 年",
            seo_title=title,
            seo_description=summary,
            tags=[tags[s] for s in tag_slugs],
        )
        session.add(work)
        works[slug] = work

    posts = {p.slug: p for p in (await session.execute(select(Post))).scalars().all()}
    post_rows = [
        ("why-astro", "为什么我把静态站换成了 Astro", "engineering", "published", ["astro", "typescript"], 8, 1),
        ("api-contract-habits", "接口契约先行的三个小习惯", "engineering", "published", ["fastapi"], 6, 30),
        ("freelance-year-one", "自由职业第一年：报价与排期", "essay", "published", ["freelance"], 11, 380),
        ("form-anatomy", "后台表单的 80% 都是同一件事", "tooling", "draft", [], None, None),
        ("unocss-tokens", "用 UnoCSS 重写一份设计令牌", "tooling", "published", ["typescript"], 7, 520),
    ]
    for slug, title, category_slug, status, tag_slugs, minutes, days_ago in post_rows:
        if slug in posts:
            continue
        post = Post(
            slug=slug,
            title=title,
            category_id=categories[category_slug].id,
            status=status,
            published_at=now_minus(days_ago or 0) if status == "published" else None,
            reading_minutes=minutes,
            body_md=f"## 背景\n\n{title}\n\n## 做法\n\n- 先写契约\n- 再写实现\n\n## 结果\n\n回头改动的成本明显下降。",
            seo_title=title,
            tags=[tags[s] for s in tag_slugs],
        )
        session.add(post)
        posts[slug] = post
    await session.flush()


async def _seed_resumes(session) -> None:
    if (await session.execute(select(Resume.id).limit(1))).first():
        return
    content: dict[str, list] = {
        "experiences": [
            {
                "period": "2022 — 现在",
                "role": "独立开发者",
                "org": "自由职业 · 远程",
                "highlights": ["为三家内容团队搭建前台站点与后台，交付周期 6–12 周。", "维护一套内部组件库与接口层，减少重复交付约 40%。"],
            },
            {
                "period": "2019 — 2022",
                "role": "高级前端工程师",
                "org": "某内容平台 · 上海",
                "highlights": ["负责编辑器与发布链路，首屏性能提升 35%。", "推动设计系统落地，覆盖 12 条业务线。"],
            },
            {"period": "2017 — 2019", "role": "前端工程师", "org": "某数据服务公司 · 杭州", "highlights": []},
        ],
        "education": [{"period": "2013 — 2017", "degree": "计算机科学 学士", "school": "某大学"}],
        "skills": ["TypeScript", "React", "Vue", "Astro", "Vite", "UnoCSS", "Python / FastAPI", "PostgreSQL", "Docker", "CI / CD"],
    }
    experiences = content["experiences"]
    education = content["education"]
    session.add(
        Resume(
            slug="main",
            name="主简历 · 中文",
            full_name="林澈",
            headline="前端 / 全栈工程师",
            language="zh-CN",
            email="hi@example.com",
            location="上海",
            summary=(
                "八年 Web 开发经验，做过内容平台、数据工具与设计系统。"
                "擅长把模糊的需求收敛成可交付的界面与接口，也愿意在早期产品里直接写后端和部署脚本。"
            ),
            content=content,
            is_default=True,
        )
    )
    session.add(
        Resume(
            slug="english",
            name="英文版",
            full_name="Che Lin",
            headline="Frontend / Full-stack Engineer",
            language="en",
            email="hi@example.com",
            location="Shanghai",
            summary="Frontend engineer with 8 years of experience building content platforms, data tools and design systems.",
            content={
                "experiences": [
                    {
                        "period": "2022 — Now",
                        "role": "Independent Developer",
                        "org": "Freelance · Remote",
                        "highlights": ["Built public sites and admin consoles for three content teams."],
                    },
                    {"period": "2019 — 2022", "role": "Senior Frontend Engineer", "org": "Content Platform · Shanghai", "highlights": []},
                ],
                "education": [{"period": "2013 — 2017", "degree": "B.Sc. Computer Science", "school": "University"}],
                "skills": ["TypeScript", "React", "Astro", "FastAPI", "Docker"],
            },
            is_default=False,
        )
    )
    session.add(
        Resume(
            slug="concise",
            name="精简版",
            full_name="林澈",
            headline="前端工程师",
            language="zh-CN",
            email="hi@example.com",
            location="上海",
            summary="只保留最近两段经历。",
            content={
                "experiences": experiences[:2],
                "education": education,
                "skills": ["TypeScript", "React", "FastAPI"],
            },
            is_default=False,
        )
    )


async def _seed_inquiries(session) -> None:
    if (await session.execute(select(Inquiry.id).limit(1))).first():
        return
    rows = [
        ("陈默", "chen@example.com", "内容站 / 博客", "2–5 万", "following", 2, "想把现有的 WordPress 迁移到静态站，保留评论和搜索。"),
        ("李楠", "li@example.com", "管理后台", "5–10 万", "new", 1, "需要一个内部工具，管理课程与讲师排期。"),
        ("王悦", "wang@example.com", "前后端一体的产品", "10 万以上", "won", 20, "从零做一个预约平台，包含支付。"),
        ("赵启", "zhao@example.com", "其他", "2 万以内", "closed", 40, "只想做一页个人介绍。"),
    ]
    for name, email, project_type, budget, status, days_ago, message in rows:
        inquiry = Inquiry(
            name=name,
            email=email,
            project_type=project_type,
            budget=budget,
            status=status,
            message=message,
            created_at=now_minus(days_ago),
            updated_at=now_minus(days_ago),
        )
        session.add(inquiry)
        await session.flush()
        if status in ("following", "won"):
            session.add(InquiryNote(inquiry_id=inquiry.id, body="已回复，约了下周电话。", created_at=now_minus(max(0, days_ago - 1))))


async def _seed_logs(session, users) -> None:
    if (await session.execute(select(OperationLog.id).limit(1))).first():
        return
    admin = users.get("admin@example.com")
    rows = [
        ("auth.login", "登录后台", 1),
        ("work.update", "更新作品 内容团队的自助发布台", 2),
        ("post.publish", "发布文章 为什么我把静态站换成了 Astro", 3),
        ("resume.set_default", "设为默认简历 主简历 · 中文", 5),
        ("inquiry.update_status", "询盘状态改为 following", 6),
        ("role.set_permissions", "更新角色权限 编辑", 8),
        ("user.change_status", "更新用户 assistant@example.com", 10),
        ("menu.update", "更新菜单 作品", 12),
    ]
    for index, (action, summary, days_ago) in enumerate(rows):
        session.add(
            OperationLog(
                user_id=admin.id if admin else None,
                user_email="admin@example.com",
                action=action,
                summary=summary,
                target_type="seed",
                target_id=str(index),
                created_at=now_minus(days_ago),
            )
        )


async def create_admin(email: str, password: str, display_name: str | None = None) -> None:
    async with get_sessionmaker()() as session:
        try:
            user = await init_service.create_admin(session, email=email, password=password, display_name=display_name)
        except AppError as exc:
            print(exc.detail)
            return
        await session.commit()
        print(f"已创建管理员 {user.email}")


async def reset_all() -> None:
    async with get_sessionmaker()() as session:
        for model in (
            OperationLog,
            InquiryNote,
            Inquiry,
            LayoutPreference,
            RolePermission,
            UserRole,
            Menu,
            DictItem,
            DictType,
            PostTag,
            WorkTag,
            Post,
            Work,
            Resume,
            Tag,
            Category,
            AdminUser,
            Role,
            Permission,
        ):
            await session.execute(delete(model))
        # 自增序列一并回退，种子数据的主键保持稳定（演示链接与 fixtures 依赖 id=1）。
        tables = ", ".join(f'"{table.name}"' for table in Base.metadata.sorted_tables if table.name != "alembic_version")
        await session.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
        await session.commit()
    print("已清空数据（含自增序列），可重新执行 seed。")


def main() -> None:
    parser = argparse.ArgumentParser(description="dx-hub 后端命令行")
    sub = parser.add_subparsers(dest="command", required=True)
    seed_parser = sub.add_parser("seed", help="写入权限、角色、菜单与演示内容（可重复执行）")
    seed_parser.add_argument("--with-demo-users", action="store_true", help="同时创建 admin/editor/assistant 演示账号")
    admin_parser = sub.add_parser("create-admin", help="创建管理员")
    admin_parser.add_argument("--email", required=True)
    admin_parser.add_argument("--password", required=True)
    admin_parser.add_argument("--display-name")
    sub.add_parser("reset", help="清空所有业务数据")
    args = parser.parse_args()

    settings = get_settings()
    if args.command == "seed":
        asyncio.run(seed(settings, with_demo_users=args.with_demo_users))
    elif args.command == "create-admin":
        asyncio.run(create_admin(args.email, args.password, args.display_name))
    elif args.command == "reset":
        asyncio.run(reset_all())


if __name__ == "__main__":
    main()
