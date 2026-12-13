"""site builder settings and build runs

Revision ID: c3a9f4e27d10
Revises: 0b7adc52c551
Create Date: 2026-12-13 15:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c3a9f4e27d10"
down_revision: str | None = "0b7adc52c551"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "site_builder_settings",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("schedule_enabled", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("interval_minutes", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("interval_minutes BETWEEN 1 AND 1440", name="site_builder_settings_interval_check"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "site_build_runs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("result", sa.String(length=16), nullable=False),
        sa.Column("trigger", sa.String(length=16), nullable=False),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("triggered_by", sa.String(length=255), nullable=True),
        sa.CheckConstraint("result IN ('running','success','failed')", name="site_build_runs_result_check"),
        sa.CheckConstraint("trigger IN ('scheduled','manual')", name="site_build_runs_trigger_check"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_site_build_runs_started", "site_build_runs", ["started_at"])


def downgrade() -> None:
    op.drop_index("ix_site_build_runs_started", table_name="site_build_runs")
    op.drop_table("site_build_runs")
    op.drop_table("site_builder_settings")
