"""site builder schedule options

Revision ID: d8e41a6c9b02
Revises: c3a9f4e27d10
Create Date: 2026-12-14 10:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d8e41a6c9b02"
down_revision: str | None = "c3a9f4e27d10"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("site_builder_settings", sa.Column("skip_unchanged", sa.Boolean(), server_default=sa.text("true"), nullable=False))
    op.add_column("site_builder_settings", sa.Column("max_retries", sa.Integer(), server_default=sa.text("1"), nullable=False))
    op.add_column("site_builder_settings", sa.Column("build_timeout_minutes", sa.Integer(), server_default=sa.text("10"), nullable=False))
    op.add_column("site_builder_settings", sa.Column("schedule_days", sa.JSON(), server_default=sa.text("'[]'"), nullable=False))
    op.add_column(
        "site_builder_settings", sa.Column("schedule_start", sa.String(length=5), server_default=sa.text("'00:00'"), nullable=False)
    )
    op.add_column(
        "site_builder_settings", sa.Column("schedule_end", sa.String(length=5), server_default=sa.text("'23:59'"), nullable=False)
    )
    op.add_column(
        "site_builder_settings", sa.Column("timezone", sa.String(length=64), server_default=sa.text("'Asia/Shanghai'"), nullable=False)
    )
    op.create_check_constraint("site_builder_settings_retries_check", "site_builder_settings", "max_retries BETWEEN 0 AND 5")
    op.create_check_constraint("site_builder_settings_timeout_check", "site_builder_settings", "build_timeout_minutes BETWEEN 1 AND 60")

    op.add_column("site_build_runs", sa.Column("attempt", sa.Integer(), server_default=sa.text("1"), nullable=False))
    op.drop_constraint("site_build_runs_result_check", "site_build_runs", type_="check")
    op.create_check_constraint("site_build_runs_result_check", "site_build_runs", "result IN ('running','success','failed','skipped')")


def downgrade() -> None:
    op.drop_constraint("site_build_runs_result_check", "site_build_runs", type_="check")
    op.create_check_constraint("site_build_runs_result_check", "site_build_runs", "result IN ('running','success','failed')")
    op.drop_column("site_build_runs", "attempt")
    op.drop_constraint("site_builder_settings_timeout_check", "site_builder_settings", type_="check")
    op.drop_constraint("site_builder_settings_retries_check", "site_builder_settings", type_="check")
    op.drop_column("site_builder_settings", "timezone")
    op.drop_column("site_builder_settings", "schedule_end")
    op.drop_column("site_builder_settings", "schedule_start")
    op.drop_column("site_builder_settings", "schedule_days")
    op.drop_column("site_builder_settings", "build_timeout_minutes")
    op.drop_column("site_builder_settings", "max_retries")
    op.drop_column("site_builder_settings", "skip_unchanged")
