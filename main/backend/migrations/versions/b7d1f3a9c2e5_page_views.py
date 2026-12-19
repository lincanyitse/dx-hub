"""page views

Revision ID: b7d1f3a9c2e5
Revises: a4c8e2f109b7
Create Date: 2026-12-19 12:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b7d1f3a9c2e5"
down_revision: str | None = "a4c8e2f109b7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "page_views",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("target_type", sa.String(length=16), nullable=False),
        sa.Column("target_id", sa.Integer(), nullable=False),
        sa.Column("slug", sa.String(length=80), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("path", sa.String(length=255), nullable=False),
        sa.Column("referrer", sa.String(length=512), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("target_type IN ('post','work')", name="page_views_target_type_check"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_page_views_target_created", "page_views", ["target_type", "target_id", "created_at"])
    op.create_index("ix_page_views_created", "page_views", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_page_views_created", table_name="page_views")
    op.drop_index("ix_page_views_target_created", table_name="page_views")
    op.drop_table("page_views")
