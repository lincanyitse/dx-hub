"""drop reading_minutes

Revision ID: 5e7c2a91b4d3
Revises: d8e41a6c9b02
Create Date: 2026-12-18 00:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "5e7c2a91b4d3"
down_revision: str | None = "d8e41a6c9b02"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_column("posts", "reading_minutes")


def downgrade() -> None:
    op.add_column("posts", sa.Column("reading_minutes", sa.Integer(), nullable=True))
