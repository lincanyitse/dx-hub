"""page view source

Revision ID: f2b6d84a1c93
Revises: e7a3c92f1d48
Create Date: 2026-12-21 11:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "f2b6d84a1c93"
down_revision: str | None = "e7a3c92f1d48"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("page_views", sa.Column("source", sa.String(length=80), server_default="direct", nullable=False))
    op.create_index("ix_page_views_source_created", "page_views", ["source", "created_at"])
    # 历史 referrer 来自同源上报请求头，不包含真实外部来源，统一清空避免误解。
    op.execute("UPDATE page_views SET referrer = NULL WHERE referrer IS NOT NULL")


def downgrade() -> None:
    op.drop_index("ix_page_views_source_created", table_name="page_views")
    op.drop_column("page_views", "source")
