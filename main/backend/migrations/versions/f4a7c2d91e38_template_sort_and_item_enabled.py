"""template sort order and column item enabled flag

Revision ID: f4a7c2d91e38
Revises: e7f2a83b1c04
Create Date: 2026-12-31 10:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f4a7c2d91e38"
down_revision: str | None = "e7f2a83b1c04"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("page_templates", sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"))
    op.create_index("ix_page_templates_page_sort", "page_templates", ["page_key", "sort_order"])

    # 给已有模板重新编号：首页模板在前、博客模板在后，组内按 id。
    bind = op.get_bind()
    rows = bind.execute(
        sa.text("SELECT id FROM page_templates ORDER BY CASE WHEN page_key = 'home' THEN 0 ELSE 1 END, id")
    ).scalars().all()
    for idx, template_id in enumerate(rows):
        bind.execute(sa.text("UPDATE page_templates SET sort_order = :so WHERE id = :id"), {"so": idx, "id": template_id})

    op.add_column("page_column_items", sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")))


def downgrade() -> None:
    op.drop_column("page_column_items", "enabled")
    op.drop_index("ix_page_templates_page_sort", table_name="page_templates")
    op.drop_column("page_templates", "sort_order")
