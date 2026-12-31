"""模板三层管理（模板/栏目/内容关联）与公开站导航的领域逻辑。"""

from __future__ import annotations

import re
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.db.models import (
    PageColumn,
    PageColumnItem,
    PageTemplate,
    Post,
    PostSeries,
    SiteNavItem,
    SystemVar,
    Work,
)
from app.schemas.page_templates import (
    ColumnItemOut,
    PageColumnOut,
    PageTemplateOut,
    PublicNavItem,
    PublicPageLayoutOut,
    PublicSectionItem,
    PublicSectionOut,
    SiteNavItemOut,
    config_to_section_config,
)
from app.services.repository import next_sort_order
from app.services.serialize import utc_now

NATIVE_LAYOUT_PAGES: dict[str, str] = {"hero": "home", "nav_cards": "home", "post_timeline": "blog"}
CONTENT_LAYOUTS = ("list", "grid")
PAGE_KEYS = ("home", "blog")
PAGE_LABELS = {"home": "首页", "blog": "博客页"}
TARGET_MODELS: dict[str, Any] = {"post": Post, "work": Work, "series": PostSeries}
TARGET_LABELS = {"post": "文章", "work": "作品", "series": "专栏"}

_MD_LINK_RE = re.compile(r"\[([^\]]*)\]\([^)]*\)")
_MD_MARK_RE = re.compile(r"[#*`_>~]+")
_WS_RE = re.compile(r"\s+")


def _plain_excerpt(md: str | None, limit: int = 120) -> str | None:
    if not md:
        return None
    text = _WS_RE.sub(" ", _MD_MARK_RE.sub("", _MD_LINK_RE.sub(r"\1", md))).strip()
    if not text:
        return None
    return text[:limit]


# ---- 懒初始化默认数据 --------------------------------------------------------


def _default_template_name(page_key: str) -> str:
    return "默认首页模板" if page_key == "home" else "默认博客模板"


async def _unique_template_code(session: AsyncSession, base: str) -> str:
    candidate = base
    suffix = 2
    while (await session.execute(select(PageTemplate.id).where(PageTemplate.code == candidate).limit(1))).first():
        candidate = f"{base}-{suffix}"
        suffix += 1
    return candidate


async def _public_series_ids(session: AsyncSession) -> list[int]:
    now = utc_now()
    rows = await session.execute(
        select(PostSeries.id)
        .where(
            PostSeries.id.in_(
                select(Post.series_id).where(Post.series_id.is_not(None), Post.status == "published", Post.published_at <= now)
            )
        )
        .order_by(PostSeries.sort_order, PostSeries.id)
    )
    return list(rows.scalars().all())


async def _templates_for_page(session: AsyncSession, page_key: str) -> list[PageTemplate]:
    rows = await session.execute(
        select(PageTemplate).where(PageTemplate.page_key == page_key).order_by(PageTemplate.sort_order, PageTemplate.id)
    )
    return list(rows.scalars().all())


async def ensure_default_template(session: AsyncSession, page_key: str) -> PageTemplate:
    """保证指定页面位置至少有一套模板且恰好有一套当前使用模板；并发首访幂等安全。"""
    if page_key not in PAGE_KEYS:
        raise AppError(422, "page 只能是 home 或 blog")
    rows = await _templates_for_page(session, page_key)
    if not rows:
        code = await _unique_template_code(session, f"default-{page_key}")
        tpl = PageTemplate(
            name=_default_template_name(page_key),
            code=code,
            page_key=page_key,
            description=None,
            is_active=True,
            sort_order=await next_sort_order(session, PageTemplate, PageTemplate.page_key == page_key),
        )
        session.add(tpl)
        try:
            await session.flush()
            if page_key == "home":
                session.add_all(
                    [
                        PageColumn(template_id=tpl.id, name="首屏简介", layout_type="hero", sort_order=0, config={}),
                        PageColumn(template_id=tpl.id, name="入口卡片", layout_type="nav_cards", sort_order=1, config={}),
                    ]
                )
            else:
                series_col = PageColumn(
                    template_id=tpl.id, name="专栏连载", layout_type="grid", sort_order=0, config={}
                )
                session.add(series_col)
                session.add(
                    PageColumn(template_id=tpl.id, name="文章时间线", layout_type="post_timeline", sort_order=1, config={})
                )
                await session.flush()
                for idx, sid in enumerate(await _public_series_ids(session)):
                    session.add(
                        PageColumnItem(
                            column_id=series_col.id, target_type="series", target_id=sid, sort_order=idx
                        )
                    )
            await session.commit()
            await session.refresh(tpl)
            return tpl
        except IntegrityError:
            await session.rollback()
            rows = await _templates_for_page(session, page_key)

    active = next((r for r in rows if r.is_active), None)
    if active is not None:
        return active
    if rows:
        rows[0].is_active = True
        await session.commit()
        return rows[0]
    raise AppError(500, "默认模板初始化失败")


def resolve_template_url(t: PageTemplate) -> str:
    if t.is_active and t.page_key == "home":
        return "/"
    if t.is_active and t.page_key == "blog":
        return "/blog/"
    return f"/pages/{t.code}/"


async def ensure_default_nav_items(session: AsyncSession) -> None:
    """首次访问时按升级前顶部导航 5 项写入默认导航（label 沿用当前 nav.* 文案）。"""
    count = (await session.execute(select(func.count()).select_from(SiteNavItem))).scalar_one()
    if count > 0:
        return
    blog_tpl = await ensure_default_template(session, "blog")
    keys = ("nav.works", "nav.resume", "nav.blog", "nav.contact", "nav.search")
    var_rows = (
        await session.execute(
            select(SystemVar.code, SystemVar.value).where(SystemVar.code.in_(keys), SystemVar.status == "enabled")
        )
    ).all()
    var_map = {code: value for code, value in var_rows}

    def label_for(code: str, fallback: str) -> str:
        raw = (var_map.get(code) or "").strip()
        return raw[:40] if raw else fallback

    specs: list[dict[str, Any]] = [
        {"label": label_for("nav.works", "作品"), "url": "/works/"},
        {"label": label_for("nav.resume", "简历"), "url": "/resume/"},
        {"label": label_for("nav.blog", "博客"), "template_id": blog_tpl.id},
        {"label": label_for("nav.contact", "联系"), "url": "/contact/"},
        {"label": label_for("nav.search", "搜索"), "url": "/search/"},
    ]
    for idx, spec in enumerate(specs):
        session.add(SiteNavItem(label=spec["label"], template_id=spec.get("template_id"), url=spec.get("url"), sort_order=idx))
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()


# ---- 校验与输出组装 ----------------------------------------------------------


def validate_layout_type(
    layout_type: str, page_key: str, siblings: list[PageColumn], exclude_id: int | None = None
) -> None:
    allowed_page = NATIVE_LAYOUT_PAGES.get(layout_type)
    if allowed_page is not None and page_key != allowed_page:
        label = "首页" if allowed_page == "home" else "博客页"
        raise AppError(422, f"版式「{layout_type}」仅适用于{label}模板")
    if allowed_page is not None and any(c.layout_type == layout_type and c.id != exclude_id for c in siblings):
        raise AppError(422, "同一种原生版式在同一模板内最多添加一个")


async def load_template_siblings(session: AsyncSession, template_id: int) -> list[PageColumn]:
    return list(
        (await session.execute(select(PageColumn).where(PageColumn.template_id == template_id))).scalars().all()
    )


def template_out(row: PageTemplate, column_count: int) -> PageTemplateOut:
    return PageTemplateOut(
        id=row.id,
        name=row.name,
        code=row.code,
        page_key=row.page_key,
        description=row.description,
        is_active=row.is_active,
        sort_order=row.sort_order,
        column_count=column_count,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def column_out(row: PageColumn, template: PageTemplate, item_count: int) -> PageColumnOut:
    return PageColumnOut(
        id=row.id,
        template_id=row.template_id,
        template_name=template.name,
        template_page_key=template.page_key,
        name=row.name,
        layout_type=row.layout_type,
        description=row.description,
        enabled=row.enabled,
        sort_order=row.sort_order,
        config=config_to_section_config(row.config),
        item_count=item_count,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


async def list_columns_out(session: AsyncSession, template_id: int | None = None) -> list[PageColumnOut]:
    stmt = select(PageColumn, PageTemplate).join(PageTemplate, PageColumn.template_id == PageTemplate.id)
    if template_id is not None:
        stmt = stmt.where(PageColumn.template_id == template_id)
    stmt = stmt.order_by(PageColumn.template_id, PageColumn.sort_order, PageColumn.id)
    pairs = (await session.execute(stmt)).all()
    counts_rows = (await session.execute(select(PageColumnItem.column_id, func.count()).group_by(PageColumnItem.column_id))).all()
    counts = {cid: int(c) for cid, c in counts_rows}
    return [column_out(col, tpl, counts.get(col.id, 0)) for col, tpl in pairs]


# ---- 内容目标解析（批量、无 N+1） ---------------------------------------------


@dataclass
class TargetBundle:
    posts: dict[int, Post]
    works: dict[int, Work]
    series: dict[int, PostSeries]
    series_counts: dict[int, int]


async def load_targets(session: AsyncSession, items: Iterable[PageColumnItem]) -> TargetBundle:
    post_ids: set[int] = set()
    work_ids: set[int] = set()
    series_ids: set[int] = set()
    for item in items:
        if item.target_type == "post":
            post_ids.add(item.target_id)
        elif item.target_type == "work":
            work_ids.add(item.target_id)
        elif item.target_type == "series":
            series_ids.add(item.target_id)

    posts = (
        list((await session.execute(select(Post).where(Post.id.in_(post_ids)))).scalars().all()) if post_ids else []
    )
    works = (
        list((await session.execute(select(Work).where(Work.id.in_(work_ids)))).scalars().all()) if work_ids else []
    )
    series = (
        list((await session.execute(select(PostSeries).where(PostSeries.id.in_(series_ids)))).scalars().all())
        if series_ids
        else []
    )
    counts: dict[int, int] = {}
    if series_ids:
        now = utc_now()
        rows = (
            await session.execute(
                select(Post.series_id, func.count())
                .where(
                    Post.series_id.in_(series_ids),
                    Post.status == "published",
                    Post.published_at <= now,
                )
                .group_by(Post.series_id)
            )
        ).all()
        counts = {int(sid): int(c) for sid, c in rows if sid is not None}

    return TargetBundle(
        posts={p.id: p for p in posts},
        works={w.id: w for w in works},
        series={s.id: s for s in series},
        series_counts=counts,
    )


@dataclass
class TargetDesc:
    title: str
    slug: str | None
    summary: str | None
    cover_url: str | None
    meta: str
    is_public: bool
    missing: bool


def describe_target(bundle: TargetBundle, target_type: str, target_id: int, now: datetime) -> TargetDesc:
    if target_type == "post":
        p = bundle.posts.get(target_id)
        if p is None:
            return TargetDesc("（原内容已删除）", None, None, None, "", False, True)
        is_public = p.status == "published" and p.published_at is not None and p.published_at <= now
        parts = [p.category.name if p.category else None, p.published_at.strftime("%Y-%m-%d") if p.published_at else None]
        meta = " · ".join(x for x in parts if x)
        return TargetDesc(
            p.title,
            p.slug,
            p.seo_description or _plain_excerpt(p.body_md),
            p.cover_url,
            meta,
            is_public,
            False,
        )
    if target_type == "work":
        w = bundle.works.get(target_id)
        if w is None:
            return TargetDesc("（原内容已删除）", None, None, None, "", False, True)
        is_public = w.status == "published" and w.published_at is not None and w.published_at <= now
        tag_text = " · ".join(t.name for t in w.tags[:3])
        parts = [str(w.year) if w.year else None, tag_text or None]
        meta = " · ".join(x for x in parts if x)
        return TargetDesc(w.title, w.slug, w.summary, w.cover_url, meta, is_public, False)
    s = bundle.series.get(target_id)
    if s is None:
        return TargetDesc("（原内容已删除）", None, None, None, "", False, True)
    n = bundle.series_counts.get(s.id, 0)
    status_label = "已完结" if s.status == "completed" else "连载中"
    meta = f"{status_label} · {n} 章"
    return TargetDesc(s.title, s.slug, s.summary, s.cover_url, meta, n > 0, False)


def _target_public_url(target_type: str, slug: str) -> str:
    if target_type == "post":
        return f"/blog/{slug}/"
    if target_type == "work":
        return f"/works/{slug}/"
    return f"/blog/series/{slug}/"


async def list_column_items_out(session: AsyncSession, column_id: int) -> list[ColumnItemOut]:
    rows = list(
        (
            await session.execute(
                select(PageColumnItem)
                .where(PageColumnItem.column_id == column_id)
                .order_by(PageColumnItem.sort_order, PageColumnItem.id)
            )
        )
        .scalars()
        .all()
    )
    bundle = await load_targets(session, rows)
    now = utc_now()
    out: list[ColumnItemOut] = []
    for r in rows:
        d = describe_target(bundle, r.target_type, r.target_id, now)
        out.append(
            ColumnItemOut(
                id=r.id,
                column_id=r.column_id,
                target_type=r.target_type,
                target_id=r.target_id,
                sort_order=r.sort_order,
                enabled=r.enabled,
                title=d.title,
                slug=d.slug,
                summary=d.summary,
                cover_url=d.cover_url,
                meta=d.meta,
                is_public=d.is_public,
                missing=d.missing,
                created_at=r.created_at,
            )
        )
    return out


async def build_public_layout(session: AsyncSession, template: PageTemplate) -> PublicPageLayoutOut:
    cols = list(
        (
            await session.execute(
                select(PageColumn)
                .where(PageColumn.template_id == template.id, PageColumn.enabled.is_(True))
                .order_by(PageColumn.sort_order, PageColumn.id)
            )
        )
        .scalars()
        .all()
    )
    content_col_ids = [c.id for c in cols if c.layout_type in CONTENT_LAYOUTS]
    items_by_col: dict[int, list[PageColumnItem]] = {}
    if content_col_ids:
        item_rows = (
            await session.execute(
                select(PageColumnItem)
                .where(PageColumnItem.column_id.in_(content_col_ids), PageColumnItem.enabled.is_(True))
                .order_by(PageColumnItem.sort_order, PageColumnItem.id)
            )
        ).scalars().all()
        for item in item_rows:
            items_by_col.setdefault(item.column_id, []).append(item)

    bundle = await load_targets(session, [i for group in items_by_col.values() for i in group])
    now = utc_now()
    sections: list[PublicSectionOut] = []
    for col in cols:
        cfg = config_to_section_config(col.config)
        public_items: list[PublicSectionItem] = []
        if col.layout_type in CONTENT_LAYOUTS:
            for row in items_by_col.get(col.id, []):
                d = describe_target(bundle, row.target_type, row.target_id, now)
                if not d.is_public or d.missing or d.slug is None:
                    continue
                public_items.append(
                    PublicSectionItem(
                        target_type=row.target_type,
                        id=row.target_id,
                        slug=d.slug,
                        title=d.title,
                        url=_target_public_url(row.target_type, d.slug),
                        cover_url=d.cover_url,
                        summary=d.summary,
                        meta=d.meta,
                    )
                )
            if cfg.limit is not None:
                public_items = public_items[: cfg.limit]
            if not public_items:
                continue
        sections.append(
            PublicSectionOut(
                id=col.id,
                layout_type=col.layout_type,
                name=col.name,
                description=col.description,
                config=cfg,
                items=public_items,
            )
        )
    return PublicPageLayoutOut(
        template_id=template.id,
        template_code=template.code,
        template_name=template.name,
        template_description=template.description,
        page_key=template.page_key,
        url=resolve_template_url(template),
        sections=sections,
    )


# ---- 导航输出 ----------------------------------------------------------------


async def _nav_template_map(session: AsyncSession, rows: Iterable[SiteNavItem]) -> dict[int, PageTemplate]:
    tpl_ids = {r.template_id for r in rows if r.template_id is not None}
    if not tpl_ids:
        return {}
    tpl_rows = (await session.execute(select(PageTemplate).where(PageTemplate.id.in_(tpl_ids)))).scalars().all()
    return {t.id: t for t in tpl_rows}


async def list_site_nav_out(session: AsyncSession) -> list[SiteNavItemOut]:
    rows = list(
        (await session.execute(select(SiteNavItem).order_by(SiteNavItem.sort_order, SiteNavItem.id))).scalars().all()
    )
    templates = await _nav_template_map(session, rows)
    out: list[SiteNavItemOut] = []
    for r in rows:
        tpl = templates.get(r.template_id) if r.template_id is not None else None
        url = resolve_template_url(tpl) if tpl is not None else (r.url or "/")
        out.append(
            SiteNavItemOut(
                id=r.id,
                label=r.label,
                template_id=r.template_id,
                template_name=tpl.name if tpl else None,
                url=url,
                target_blank=r.target_blank,
                enabled=r.enabled,
                sort_order=r.sort_order,
                created_at=r.created_at,
                updated_at=r.updated_at,
            )
        )
    return out


async def list_public_navigation(session: AsyncSession) -> list[PublicNavItem]:
    """公开站启用导航项（按排序输出，关联模板实时解析 URL，不构造后台完整 DTO）。"""
    rows = list(
        (
            await session.execute(
                select(SiteNavItem).where(SiteNavItem.enabled.is_(True)).order_by(SiteNavItem.sort_order, SiteNavItem.id)
            )
        )
        .scalars()
        .all()
    )
    templates = await _nav_template_map(session, rows)
    out: list[PublicNavItem] = []
    for r in rows:
        tpl = templates.get(r.template_id) if r.template_id is not None else None
        url = resolve_template_url(tpl) if tpl is not None else (r.url or "/")
        out.append(PublicNavItem(label=r.label, url=url, target_blank=r.target_blank))
    return out
