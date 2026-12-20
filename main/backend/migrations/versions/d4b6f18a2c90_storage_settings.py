"""storage settings

Revision ID: d4b6f18a2c90
Revises: c9e2a5f81b34
Create Date: 2026-12-20 10:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d4b6f18a2c90"
down_revision: str | None = "c9e2a5f81b34"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "storage_settings",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("backend", sa.String(length=16), server_default="local", nullable=False),
        sa.Column("max_upload_mb", sa.Integer(), server_default="10", nullable=False),
        sa.Column("s3_endpoint", sa.String(length=255), server_default="", nullable=False),
        sa.Column("s3_bucket", sa.String(length=128), server_default="", nullable=False),
        sa.Column("s3_region", sa.String(length=64), server_default="auto", nullable=False),
        sa.Column("s3_access_key", sa.String(length=255), server_default="", nullable=False),
        sa.Column("s3_secret_key", sa.String(length=255), server_default="", nullable=False),
        sa.Column("s3_prefix", sa.String(length=128), server_default="uploads", nullable=False),
        sa.Column("s3_public_url", sa.String(length=512), server_default="", nullable=False),
        sa.Column("s3_force_path_style", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("access_policy", sa.String(length=16), server_default="public", nullable=False),
        sa.Column("presign_ttl_seconds", sa.Integer(), server_default="300", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("access_policy IN ('public','private')", name="storage_settings_policy_check"),
        sa.CheckConstraint("backend IN ('local','s3')", name="storage_settings_backend_check"),
        sa.CheckConstraint("max_upload_mb BETWEEN 1 AND 1024", name="storage_settings_max_upload_check"),
        sa.CheckConstraint("presign_ttl_seconds BETWEEN 60 AND 3600", name="storage_settings_presign_ttl_check"),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("storage_settings")
