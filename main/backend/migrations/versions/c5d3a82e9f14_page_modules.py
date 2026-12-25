"""page modules

Revision ID: c5d3a82e9f14
Revises: b4e2f91c7a03
Create Date: 2026-12-25 10:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c5d3a82e9f14"
down_revision: str | None = "b4e2f91c7a03"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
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


def downgrade() -> None:
    op.drop_index("ix_page_modules_page_sort", table_name="page_modules")
    op.drop_table("page_modules")
