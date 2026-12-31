"""template sort order per page key

Revision ID: b8c3e5a17d42
Revises: f4a7c2d91e38
Create Date: 2026-12-31 12:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b8c3e5a17d42"
down_revision: str | None = "f4a7c2d91e38"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # 把全局 sort_order 改为按 page_key 组内连续编号：首页组与博客页组各自从 0 开始。
    bind = op.get_bind()
    rows = (
        bind.execute(
            sa.text("SELECT id, page_key FROM page_templates ORDER BY page_key, sort_order, id")
        )
        .mappings()
        .all()
    )
    counters: dict[str, int] = {}
    for row in rows:
        pk = str(row["page_key"])
        so = counters.get(pk, 0)
        counters[pk] = so + 1
        bind.execute(
            sa.text("UPDATE page_templates SET sort_order = :so WHERE id = :id"),
            {"so": so, "id": row["id"]},
        )


def downgrade() -> None:
    bind = op.get_bind()
    rows = (
        bind.execute(
            sa.text(
                "SELECT id FROM page_templates "
                "ORDER BY CASE WHEN page_key = 'home' THEN 0 ELSE 1 END, sort_order, id"
            )
        )
        .scalars()
        .all()
    )
    for idx, template_id in enumerate(rows):
        bind.execute(
            sa.text("UPDATE page_templates SET sort_order = :so WHERE id = :id"),
            {"so": idx, "id": template_id},
        )
