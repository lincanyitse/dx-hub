"""work gallery

Revision ID: a3c9e71b5d28
Revises: f2b6d84a1c93
Create Date: 2026-12-21 13:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "a3c9e71b5d28"
down_revision: str | None = "f2b6d84a1c93"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("works", sa.Column("gallery", sa.JSON(), server_default=sa.text("'[]'::json"), nullable=False))


def downgrade() -> None:
    op.drop_column("works", "gallery")
