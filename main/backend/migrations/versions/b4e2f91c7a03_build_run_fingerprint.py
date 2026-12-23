"""site build run fingerprint

Revision ID: b4e2f91c7a03
Revises: a3c9e71b5d28
Create Date: 2026-12-23 15:30:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "b4e2f91c7a03"
down_revision: str | None = "a3c9e71b5d28"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("site_build_runs", sa.Column("fingerprint", sa.String(length=64), nullable=True))


def downgrade() -> None:
    op.drop_column("site_build_runs", "fingerprint")
