"""module group service menu hierarchy

Revision ID: e7f2a83b1c04
Revises: d6e1b47c2a90
Create Date: 2026-12-25 18:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e7f2a83b1c04"
down_revision: str | None = "d6e1b47c2a90"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

MODULES_SPEC: list[tuple[str, str, int, list[tuple[str, str, int, list[tuple[str, str | None, int]]]]]] = [
    ("workbench", "工作台", 1, [
        ("grp-daily", "日常工作", 1, [
            ("dashboard-view", "仪表盘", 1),
            ("inquiry-list", "询盘管理", 2),
        ]),
    ]),
    ("content", "内容", 2, [
        ("grp-showcase", "个人展示", 1, [
            ("works", None, 1),
            ("resume-list", "简历", 2),
        ]),
        ("grp-blog", "博客", 2, [
            ("blog", "文章", 1),
        ]),
        ("grp-media", "多媒体", 3, [
            ("media", None, 1),
        ]),
    ]),
    ("website", "公开站", 3, [
        ("grp-templates", "模板管理", 1, [
            ("page-templates", None, 1),
            ("page-columns", None, 2),
            ("column-contents", None, 3),
            ("site-nav", None, 4),
        ]),
        ("grp-site-ops", "站点运行", 2, [
            ("site", None, 1),
            ("backup", None, 2),
        ]),
    ]),
    ("system", "系统", 4, [
        ("grp-rbac", "系统权限", 1, [
            ("users", None, 1),
            ("roles", None, 2),
            ("menus", None, 3),
        ]),
        ("grp-config", "公共配置", 2, [
            ("dicts", None, 1),
            ("sysvars", None, 2),
            ("storage", None, 3),
        ]),
        ("grp-audit", "日志审计", 3, [
            ("logs", None, 1),
        ]),
    ]),
]
SERVICE_LABEL_OVERRIDES = {
    "dashboard-view": "仪表盘",
    "inquiry-list": "询盘管理",
    "resume-list": "简历",
    "blog": "文章",
}


def upgrade() -> None:
    bind = op.get_bind()
    op.drop_constraint("menus_type_check", "menus", type_="check")

    # 1. 确保 4 个模块行存在（兼容空库直接跑迁移时尚未 seed 的情况）并归位为 module。
    for mcode, mlabel, msort, _ in MODULES_SPEC:
        bind.execute(
            sa.text(
                "INSERT INTO menus (code, menu_type, label, parent_id, sort_order, icon, path, permission_code, hidden) "
                "VALUES (:code, 'module', :label, NULL, :so, NULL, NULL, NULL, false) ON CONFLICT (code) DO NOTHING"
            ),
            {"code": mcode, "label": mlabel, "so": msort},
        )
        bind.execute(
            sa.text(
                "UPDATE menus SET menu_type = 'module', label = :label, sort_order = :so, "
                "parent_id = NULL, path = NULL, permission_code = NULL "
                "WHERE code = :code"
            ),
            {"code": mcode, "label": mlabel, "so": msort},
        )

    module_ids = {
        row[1]: int(row[0])
        for row in bind.execute(sa.text("SELECT id, code FROM menus WHERE menu_type = 'module'")).all()
    }

    # 2. 确保 9 个分组行存在并归位到对应模块下。
    for mcode, _, _, groups in MODULES_SPEC:
        for gcode, glabel, gsort, _ in groups:
            bind.execute(
                sa.text(
                    "INSERT INTO menus (code, menu_type, label, parent_id, sort_order, icon, path, permission_code, hidden) "
                    "VALUES (:code, 'group', :label, :pid, :so, NULL, NULL, NULL, false) ON CONFLICT (code) DO NOTHING"
                ),
                {"code": gcode, "label": glabel, "pid": module_ids[mcode], "so": gsort},
            )
            bind.execute(
                sa.text(
                    "UPDATE menus SET menu_type = 'group', label = :label, parent_id = :pid, "
                    "sort_order = :so, path = NULL, permission_code = NULL WHERE code = :code"
                ),
                {"code": gcode, "label": glabel, "pid": module_ids[mcode], "so": gsort},
            )

    group_ids = {
        row[1]: int(row[0])
        for row in bind.execute(sa.text("SELECT id, code FROM menus WHERE menu_type = 'group'")).all()
    }

    # 3. 19 个服务按指定 code 列表归位（id/code/path/permission_code 不变，按钮 parent_id 不动）。
    for _, _, _, groups in MODULES_SPEC:
        for gcode, _, _, svcs in groups:
            for scode, _, ssort in svcs:
                label_sql = ", label = :label" if scode in SERVICE_LABEL_OVERRIDES else ""
                params = {"code": scode, "pid": group_ids[gcode], "so": ssort}
                if scode in SERVICE_LABEL_OVERRIDES:
                    params["label"] = SERVICE_LABEL_OVERRIDES[scode]
                bind.execute(
                    sa.text(
                        f"UPDATE menus SET menu_type = 'service', parent_id = :pid, sort_order = :so{label_sql} "
                        "WHERE code = :code"
                    ),
                    params,
                )

    # 4. 删除已清空的旧顶层目录 dashboard / inquiries / resume（先确认无子节点，避开 RESTRICT）。
    child_count = bind.execute(
        sa.text(
            "SELECT count(*) FROM menus WHERE parent_id IN "
            "(SELECT id FROM menus WHERE code IN ('dashboard','inquiries','resume') AND menu_type = 'directory')"
        )
    ).scalar_one()
    assert int(child_count) == 0, f"legacy directories still have {child_count} children"
    bind.execute(
        sa.text("DELETE FROM menus WHERE code IN ('dashboard','inquiries','resume') AND menu_type = 'directory'")
    )

    op.create_check_constraint("menus_type_check", "menus", "menu_type IN ('module','group','service','button')")


def downgrade() -> None:
    bind = op.get_bind()
    op.drop_constraint("menus_type_check", "menus", type_="check")

    bind.execute(sa.text("UPDATE menus SET menu_type = 'menu' WHERE menu_type = 'service'"))
    bind.execute(
        sa.text("UPDATE menus SET menu_type = 'directory', parent_id = NULL WHERE menu_type = 'group'")
    )
    bind.execute(
        sa.text("DELETE FROM menus WHERE code IN ('workbench', 'website') AND menu_type = 'module'")
    )
    bind.execute(
        sa.text(
            "UPDATE menus SET menu_type = 'directory', label = CASE code WHEN 'content' THEN '内容' "
            "WHEN 'system' THEN '系统' ELSE label END, path = NULL WHERE code IN ('content', 'system')"
        )
    )
    op.create_check_constraint("menus_type_check", "menus", "menu_type IN ('directory','menu','button')")
