"""post series

Revision ID: e7a3c92f1d48
Revises: d4b6f18a2c90
Create Date: 2026-12-21 10:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "e7a3c92f1d48"
down_revision: str | None = "d4b6f18a2c90"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "post_series",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("slug", sa.String(length=80), nullable=False),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("cover_url", sa.Text(), nullable=True),
        sa.Column("status", sa.String(length=16), server_default="ongoing", nullable=False),
        sa.Column("sort_order", sa.Integer(), server_default="0", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("status IN ('ongoing','completed')", name="post_series_status_check"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug"),
    )
    op.add_column("posts", sa.Column("series_id", sa.Integer(), nullable=True))
    op.add_column("posts", sa.Column("series_order", sa.Integer(), nullable=True))
    op.create_foreign_key("posts_series_id_fkey", "posts", "post_series", ["series_id"], ["id"], ondelete="SET NULL")
    op.create_index("ix_posts_series", "posts", ["series_id"])


def downgrade() -> None:
    op.drop_index("ix_posts_series", table_name="posts")
    op.drop_constraint("posts_series_id_fkey", "posts", type_="foreignkey")
    op.drop_column("posts", "series_order")
    op.drop_column("posts", "series_id")
    op.drop_table("post_series")
