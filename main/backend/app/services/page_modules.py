"""页面模块模板服务：默认模板懒初始化、配置校验与整页原子保存。"""

from __future__ import annotations

from typing import Any

from fastapi import Request
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.db.models import AdminUser, Category, PageModule, PostSeries, Tag
from app.schemas.page_modules import (
    AdminPageModule,
    AdminPageModuleList,
    PageModuleConfig,
    PageModuleInput,
    PageModulesSaveRequest,
    PublicPageModule,
    PublicPageModuleList,
    config_to_out,
)
from app.services import logs, site_builder

MODULE_TYPES = ("hero", "nav_cards", "series_list", "series_chapters", "post_list", "post_timeline", "work_list")
PAGE_KEYS = ("home", "blog")

# 原生单例模块：只允许出现在指定页面，且每页最多一个。
_NATIVE_MODULE_PAGES: dict[str, str] = {"hero": "home", "nav_cards": "home", "post_timeline": "blog"}
_ALLOWED_PAGES_BY_TYPE: dict[str, tuple[str, ...]] = {
    "hero": ("home",),
    "nav_cards": ("home",),
    "post_timeline": ("blog",),
    "series_list": ("home", "blog"),
    "series_chapters": ("home", "blog"),
    "post_list": ("home", "blog"),
    "work_list": ("home", "blog"),
}

# 各模块类型保留的 config 键（其余键保存时剔除，保持 JSON 干净）。
_CONFIG_KEYS_BY_TYPE: dict[str, tuple[str, ...]] = {
    "hero": (),
    "nav_cards": (),
    "series_list": ("source", "series_ids", "limit"),
    "series_chapters": ("series_id", "mode", "limit", "show_intro"),
    "post_list": ("source", "category", "tag", "limit"),
    "post_timeline": (),
    "work_list": ("source", "tag", "work_slugs", "limit"),
}

DEFAULT_CONFIG_BY_TYPE: dict[str, dict[str, Any]] = {
    "hero": {},
    "nav_cards": {},
    "series_list": {"source": "all"},
    "series_chapters": {"mode": "latest", "limit": 6, "show_intro": True},
    "post_list": {"source": "latest", "limit": 5},
    "post_timeline": {},
    "work_list": {"source": "all", "limit": 4},
}

_DEFAULT_TEMPLATES: dict[str, list[dict[str, Any]]] = {
    "home": [
        {"module_type": "hero", "config": {}},
        {"module_type": "nav_cards", "config": {}},
    ],
    "blog": [
        {"module_type": "series_list", "config": {"source": "all"}},
        {"module_type": "post_timeline", "config": {}},
    ],
}


def clean_config(module_type: str, cfg: PageModuleConfig) -> dict[str, Any]:
    """只保留该模块类型使用的键并补默认展示值，保证输出可预期。"""
    raw = cfg.model_dump(exclude_none=True)
    defaults = DEFAULT_CONFIG_BY_TYPE[module_type]
    kept = {k: v for k, v in raw.items() if k in _CONFIG_KEYS_BY_TYPE[module_type]}
    for key in ("source", "mode"):
        if key not in kept and key in defaults:
            kept[key] = defaults[key]
    if module_type == "series_chapters" and "show_intro" not in kept:
        kept["show_intro"] = True
    return kept


async def ensure_default_page_modules(session: AsyncSession, page: str) -> None:
    """若该页面尚无模块记录则写入与升级前页面等价的默认模块（懒初始化、幂等）。"""
    if page not in PAGE_KEYS:
        raise AppError(422, "不支持的页面标识")
    count = (await session.execute(select(func.count()).select_from(PageModule).where(PageModule.page_key == page))).scalar_one()
    if count > 0:
        return
    for index, item in enumerate(_DEFAULT_TEMPLATES[page]):
        session.add(
            PageModule(
                page_key=page,
                module_type=item["module_type"],
                title=None,
                enabled=True,
                sort_order=index,
                config=item["config"],
            )
        )
    await session.commit()


async def list_modules(session: AsyncSession, page: str, *, public: bool) -> list[PageModule]:
    statement = select(PageModule).where(PageModule.page_key == page)
    if public:
        statement = statement.where(PageModule.enabled.is_(True))
    statement = statement.order_by(PageModule.sort_order, PageModule.id)
    return list((await session.execute(statement)).scalars().all())


async def validate_modules(session: AsyncSession, page: str, items: list[PageModuleInput]) -> list[dict[str, Any]]:
    if page not in PAGE_KEYS:
        raise AppError(422, "page 只能是 home 或 blog")

    seen_native: set[str] = set()
    cleaned_configs: list[dict[str, Any]] = []
    for item in items:
        if item.module_type not in MODULE_TYPES:
            raise AppError(422, f"未知模块类型：{item.module_type}")
        if page not in _ALLOWED_PAGES_BY_TYPE[item.module_type]:
            raise AppError(422, f"模块「{item.module_type}」不适用于该页面")
        if item.module_type in _NATIVE_MODULE_PAGES:
            if item.module_type in seen_native:
                raise AppError(422, f"模块「{item.module_type}」在同一页面最多添加一个")
            seen_native.add(item.module_type)
        cleaned_configs.append(clean_config(item.module_type, item.config))

    # 外键/引用存在性批量校验。
    series_ids: set[int] = set()
    category_slugs: set[str] = set()
    tag_slugs: set[str] = set()
    for item, cfg in zip(items, cleaned_configs, strict=True):
        t = item.module_type
        if t == "series_chapters":
            if not cfg.get("series_id"):
                raise AppError(422, "专栏章节模块必须选择专栏")
            if cfg.get("mode") not in ("latest", "asc"):
                raise AppError(422, "展示方式 mode 只能是 latest 或 asc")
            series_ids.add(int(cfg["series_id"]))
        elif t == "series_list":
            source = cfg.get("source", "all")
            if source not in ("all", "selected"):
                raise AppError(422, "专栏总览 source 只能是 all 或 selected")
            if source == "selected":
                ids = cfg.get("series_ids") or []
                if not ids:
                    raise AppError(422, "指定专栏展示时至少勾选一个专栏")
                series_ids.update(int(x) for x in ids)
        elif t == "post_list":
            source = cfg.get("source", "latest")
            if source not in ("latest", "category", "tag"):
                raise AppError(422, "文章列表 source 只能是 latest、category 或 tag")
            if source == "category":
                if not cfg.get("category"):
                    raise AppError(422, "按分类展示文章时必须选择分类")
                category_slugs.add(str(cfg["category"]))
            elif source == "tag":
                if not cfg.get("tag"):
                    raise AppError(422, "按标签展示文章时必须选择标签")
                tag_slugs.add(str(cfg["tag"]))
        elif t == "work_list":
            source = cfg.get("source", "all")
            if source not in ("all", "tag", "selected"):
                raise AppError(422, "作品展示 source 只能是 all、tag 或 selected")
            if source == "tag":
                if not cfg.get("tag"):
                    raise AppError(422, "按标签展示作品时必须选择标签")
                tag_slugs.add(str(cfg["tag"]))
            elif source == "selected" and not cfg.get("work_slugs"):
                raise AppError(422, "手动挑选作品时至少选择一个作品")

    if series_ids:
        existing_series = set((await session.execute(select(PostSeries.id).where(PostSeries.id.in_(series_ids)))).scalars().all())
        missing = series_ids - existing_series
        if missing:
            raise AppError(422, f"引用的专栏不存在：{sorted(missing)}")
    if category_slugs:
        existing_cats = set((await session.execute(select(Category.slug).where(Category.slug.in_(category_slugs)))).scalars().all())
        missing_cats = category_slugs - existing_cats
        if missing_cats:
            raise AppError(422, f"引用的分类不存在：{sorted(missing_cats)}")
    if tag_slugs:
        existing_tags = set((await session.execute(select(Tag.slug).where(Tag.slug.in_(tag_slugs)))).scalars().all())
        missing_tags = tag_slugs - existing_tags
        if missing_tags:
            raise AppError(422, f"引用的标签不存在：{sorted(missing_tags)}")

    return [
        {
            "module_type": item.module_type,
            "title": item.title.strip() if item.title and item.title.strip() else None,
            "enabled": item.enabled,
            "sort_order": index,
            "config": cleaned_configs[index],
        }
        for index, item in enumerate(items)
    ]


async def save_page_modules(
    session: AsyncSession, user: AdminUser, body: PageModulesSaveRequest, request: Request
) -> AdminPageModuleList:
    rows_spec = await validate_modules(session, body.page, body.items)
    await session.execute(delete(PageModule).where(PageModule.page_key == body.page))
    for spec in rows_spec:
        session.add(PageModule(**spec, page_key=body.page))
    enabled_count = sum(1 for s in rows_spec if s["enabled"])
    page_label = "首页" if body.page == "home" else "博客页"
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="page_modules.update",
        summary=f"更新{page_label}模板：共 {len(rows_spec)} 个模块（启用 {enabled_count} 个）",
        target_type="page_modules",
        target_id=body.page,
        request=request,
    )
    await site_builder.commit_and_notify(session)
    rows = await list_modules(session, body.page, public=False)
    return AdminPageModuleList(
        items=[
            AdminPageModule(
                id=r.id,
                module_type=r.module_type,
                title=r.title,
                enabled=r.enabled,
                sort_order=r.sort_order,
                config=config_to_out(r.config),
                updated_at=r.updated_at,
            )
            for r in rows
        ]
    )


def to_public_list(rows: list[PageModule]) -> PublicPageModuleList:
    return PublicPageModuleList(
        items=[
            PublicPageModule(
                id=r.id,
                module_type=r.module_type,
                title=r.title,
                sort_order=r.sort_order,
                config=config_to_out(r.config),
            )
            for r in rows
        ]
    )


def to_admin_list(rows: list[PageModule]) -> AdminPageModuleList:
    return AdminPageModuleList(
        items=[
            AdminPageModule(
                id=r.id,
                module_type=r.module_type,
                title=r.title,
                enabled=r.enabled,
                sort_order=r.sort_order,
                config=config_to_out(r.config),
                updated_at=r.updated_at,
            )
            for r in rows
        ]
    )
