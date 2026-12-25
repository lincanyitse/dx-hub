"""three-level templates and site navigation

Revision ID: d6e1b47c2a90
Revises: c5d3a82e9f14
Create Date: 2026-12-25 14:00:00.000000
"""

from __future__ import annotations

import json
from collections.abc import Sequence
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy import inspect

revision: str = "d6e1b47c2a90"
down_revision: str | None = "c5d3a82e9f14"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_LAYOUT_MAP = {
    "hero": "hero",
    "nav_cards": "nav_cards",
    "post_timeline": "post_timeline",
    "post_list": "list",
    "series_chapters": "list",
    "series_list": "grid",
    "work_list": "grid",
}

_DEFAULT_COL_NAMES = {
    "hero": "首屏简介",
    "nav_cards": "入口卡片",
    "post_timeline": "文章时间线",
    "list": "精选内容",
    "grid": "精选展示",
}


def _insert_items(bind: Any, column_id: int, target_type: str, target_ids: list[int]) -> None:
    seen: set[int] = set()
    ordered: list[int] = []
    for tid in target_ids:
        tid = int(tid)
        if tid not in seen:
            seen.add(tid)
            ordered.append(tid)
    for idx, tid in enumerate(ordered):
        bind.execute(
            sa.text(
                "INSERT INTO page_column_items (column_id, target_type, target_id, sort_order) "
                "VALUES (:cid, :tt, :tid, :so)"
            ),
            {"cid": column_id, "tt": target_type, "tid": tid, "so": idx},
        )


def _initial_item_ids(bind: Any, module_type: str, layout_type: str, cfg: dict[str, Any]) -> tuple[str | None, list[int]]:
    limit_raw = cfg.get("limit")
    limit = max(1, min(50, int(limit_raw))) if limit_raw else 10

    if layout_type not in ("list", "grid"):
        return None, []

    if module_type == "series_chapters":
        sid = cfg.get("series_id")
        if not sid:
            return None, []
        rows = bind.execute(
            sa.text(
                "SELECT id FROM posts WHERE series_id = :sid AND status = 'published' AND published_at <= now() "
                "ORDER BY coalesce(series_order, 2147483647), published_at, id"
            ),
            {"sid": int(sid)},
        ).scalars().all()
        ids = [int(x) for x in rows]
        if cfg.get("mode") == "latest" and limit and len(ids) > limit:
            ids = ids[-limit:]
        return "post", ids[:limit] if cfg.get("mode") != "latest" else ids

    if module_type == "post_list":
        source = cfg.get("source", "latest")
        sql = "SELECT id FROM posts WHERE status = 'published' AND published_at <= now()"
        params: dict[str, Any] = {"lim": limit}
        if source == "category" and cfg.get("category"):
            sql += " AND category_id IN (SELECT id FROM categories WHERE slug = :cat)"
            params["cat"] = str(cfg["category"])
        elif source == "tag" and cfg.get("tag"):
            sql += " AND id IN (SELECT post_id FROM post_tags pt JOIN tags t ON t.id = pt.tag_id WHERE t.slug = :tag)"
            params["tag"] = str(cfg["tag"])
        sql += " ORDER BY published_at DESC NULLS LAST, id DESC LIMIT :lim"
        return "post", [int(x) for x in bind.execute(sa.text(sql), params).scalars().all()]

    if module_type == "work_list":
        source = cfg.get("source", "all")
        slugs = cfg.get("work_slugs") or []
        if source == "selected" and slugs:
            rows = bind.execute(
                sa.text(
                    "SELECT id, slug FROM works WHERE status = 'published' AND published_at <= now() AND slug IN :slugs"
                ).bindparams(sa.bindparam("slugs", expanding=True)),
                {"slugs": [str(s) for s in slugs]},
            ).all()
            by_slug = {str(slug): int(wid) for wid, slug in rows}
            return "work", [by_slug[str(s)] for s in slugs if str(s) in by_slug][:limit]
        sql = "SELECT id FROM works WHERE status = 'published' AND published_at <= now()"
        params = {"lim": limit}
        if source == "tag" and cfg.get("tag"):
            sql += " AND id IN (SELECT work_id FROM work_tags wt JOIN tags t ON t.id = wt.tag_id WHERE t.slug = :tag)"
            params["tag"] = str(cfg["tag"])
        sql += " ORDER BY sort_order, id LIMIT :lim"
        return "work", [int(x) for x in bind.execute(sa.text(sql), params).scalars().all()]

    if module_type == "series_list":
        sids = cfg.get("series_ids") or []
        if cfg.get("source") == "selected" and sids:
            rows = bind.execute(
                sa.text(
                    "SELECT DISTINCT series_id FROM posts WHERE status = 'published' "
                    "AND published_at <= now() AND series_id IS NOT NULL"
                )
            ).scalars().all()
            pub = {int(x) for x in rows}
            return "series", [int(s) for s in sids if int(s) in pub]
        rows = bind.execute(
            sa.text(
                "SELECT s.id FROM post_series s WHERE EXISTS ("
                "SELECT 1 FROM posts p WHERE p.series_id = s.id AND p.status = 'published' AND p.published_at <= now()"
                ") ORDER BY s.sort_order, s.id"
            )
        ).scalars().all()
        ids = [int(x) for x in rows]
        if limit and limit_raw:
            ids = ids[:limit]
        return "series", ids

    return None, []


def upgrade() -> None:
    op.create_table(
        "page_templates",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("code", sa.String(length=80), nullable=False, unique=True),
        sa.Column("page_key", sa.String(length=16), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("page_key IN ('home','blog')", name="page_templates_page_key_check"),
    )
    op.create_index(
        "ux_page_templates_active",
        "page_templates",
        ["page_key"],
        unique=True,
        postgresql_where=sa.text("is_active"),
    )

    op.create_table(
        "page_columns",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("template_id", sa.Integer(), sa.ForeignKey("page_templates.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("layout_type", sa.String(length=32), nullable=False),
        sa.Column("description", sa.String(length=300), nullable=True),
        sa.Column("enabled", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("config", sa.JSON(), server_default=sa.text("'{}'::json"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "layout_type IN ('list','grid','hero','nav_cards','post_timeline')", name="page_columns_layout_check"
        ),
    )
    op.create_index("ix_page_columns_template_id", "page_columns", ["template_id"])
    op.create_index("ix_page_columns_template_sort", "page_columns", ["template_id", "sort_order"])

    op.create_table(
        "page_column_items",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("column_id", sa.Integer(), sa.ForeignKey("page_columns.id", ondelete="CASCADE"), nullable=False),
        sa.Column("target_type", sa.String(length=16), nullable=False),
        sa.Column("target_id", sa.Integer(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("column_id", "target_type", "target_id", name="ux_page_column_items_target"),
        sa.CheckConstraint("target_type IN ('post','work','series')", name="page_column_items_type_check"),
    )
    op.create_index("ix_page_column_items_column_id", "page_column_items", ["column_id"])
    op.create_index("ix_page_column_items_column_sort", "page_column_items", ["column_id", "sort_order"])

    op.create_table(
        "site_nav_items",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("label", sa.String(length=40), nullable=False),
        sa.Column("template_id", sa.Integer(), sa.ForeignKey("page_templates.id", ondelete="CASCADE"), nullable=True),
        sa.Column("url", sa.String(length=300), nullable=True),
        sa.Column("target_blank", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("enabled", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "(template_id IS NOT NULL AND url IS NULL) OR (template_id IS NULL AND url IS NOT NULL)",
            name="site_nav_target_check",
        ),
    )
    op.create_index("ix_site_nav_items_template_id", "site_nav_items", ["template_id"])
    op.create_index("ix_site_nav_items_sort", "site_nav_items", ["sort_order", "id"])

    bind = op.get_bind()

    # 迁移旧 page_modules 数据（若存在），随后删除旧表。
    if "page_modules" in inspect(bind).get_table_names():
        old_rows = (
            bind.execute(
                sa.text("SELECT page_key, module_type, title, enabled, sort_order, config FROM page_modules "
                "ORDER BY page_key, sort_order, id")
            )
            .mappings()
            .all()
        )
        for page_key in ("home", "blog"):
            page_rows = [r for r in old_rows if r["page_key"] == page_key]
            if not page_rows:
                continue
            tpl_name = "默认首页模板" if page_key == "home" else "默认博客模板"
            tpl_id = bind.execute(
                sa.text(
                    "INSERT INTO page_templates (name, code, page_key, description, is_active) "
                    "VALUES (:name, :code, :pk, NULL, true) RETURNING id"
                ),
                {"name": tpl_name, "code": f"default-{page_key}", "pk": page_key},
            ).scalar_one()
            for idx, old in enumerate(page_rows):
                layout_type = _LAYOUT_MAP.get(str(old["module_type"]), "list")
                cfg_old = dict(old["config"] or {})
                cfg_new: dict[str, Any] = {}
                if cfg_old.get("limit"):
                    cfg_new["limit"] = int(cfg_old["limit"])
                if cfg_old.get("show_intro") is False:
                    cfg_new["show_summary"] = True
                title = old["title"] or _DEFAULT_COL_NAMES[layout_type]
                col_id = bind.execute(
                    sa.text(
                        "INSERT INTO page_columns (template_id, name, layout_type, description, enabled, sort_order, config) "
                        "VALUES (:tid, :name, :lt, NULL, :enabled, :so, CAST(:cfg AS json)) RETURNING id"
                    ),
                    {
                        "tid": int(tpl_id),
                        "name": title,
                        "lt": layout_type,
                        "enabled": bool(old["enabled"]),
                        "so": idx,
                        "cfg": json.dumps(cfg_new, ensure_ascii=False),
                    },
                ).scalar_one()
                target_type, ids = _initial_item_ids(bind, str(old["module_type"]), layout_type, cfg_old)
                if target_type and ids:
                    _insert_items(bind, int(col_id), target_type, ids)
        op.drop_index("ix_page_modules_page_sort", table_name="page_modules")
        op.drop_table("page_modules")

    # 清理旧菜单（先子后父，避开 menus.parent_id RESTRICT），更新 nav.* 变量说明。
    bind.execute(sa.text("DELETE FROM menus WHERE code = 'page-modules-save'"))
    bind.execute(sa.text("DELETE FROM menus WHERE code = 'page-modules'"))
    bind.execute(
        sa.text(
            "UPDATE system_vars SET description = '页头导航已改由「导航管理」维护，此处仅作默认初始文案参考' "
            "WHERE code IN ('nav.works','nav.resume','nav.blog','nav.contact','nav.search')"
        )
    )


def downgrade() -> None:
    op.drop_index("ix_site_nav_items_sort", table_name="site_nav_items")
    op.drop_index("ix_site_nav_items_template_id", table_name="site_nav_items")
    op.drop_table("site_nav_items")
    op.drop_index("ix_page_column_items_column_sort", table_name="page_column_items")
    op.drop_index("ix_page_column_items_column_id", table_name="page_column_items")
    op.drop_table("page_column_items")
    op.drop_index("ix_page_columns_template_sort", table_name="page_columns")
    op.drop_index("ix_page_columns_template_id", table_name="page_columns")
    op.drop_table("page_columns")
    op.drop_index("ux_page_templates_active", table_name="page_templates")
    op.drop_table("page_templates")

    op.create_table(
        "page_modules",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("page_key", sa.String(length=16), nullable=False),
        sa.Column("module_type", sa.String(length=32), nullable=False),
        sa.Column("title", sa.String(length=80), nullable=True),
        sa.Column("enabled", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("config", sa.JSON(), server_default=sa.text("'{}'::json"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("page_key IN ('home','blog')", name="page_modules_page_key_check"),
    )
    op.create_index("ix_page_modules_page_sort", "page_modules", ["page_key", "sort_order"])
