"""media storage backend

Revision ID: c9e2a5f81b34
Revises: b7d1f3a9c2e5
Create Date: 2026-12-19 15:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c9e2a5f81b34"
down_revision: str | None = "b7d1f3a9c2e5"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("media", sa.Column("storage", sa.String(length=16), server_default="local", nullable=False))


def downgrade() -> None:
    op.drop_column("media", "storage")
