"""site builder site_enabled

Revision ID: a4c8e2f109b7
Revises: 8f3b1c6d2e4a
Create Date: 2026-12-18 19:30:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a4c8e2f109b7"
down_revision: str | None = "8f3b1c6d2e4a"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("site_builder_settings", sa.Column("site_enabled", sa.Boolean(), server_default=sa.text("false"), nullable=False))
    # 已有部署默认保持公开站在线；全新安装默认关闭。
    op.execute("UPDATE site_builder_settings SET site_enabled = true")


def downgrade() -> None:
    op.drop_column("site_builder_settings", "site_enabled")
