"""SQLAlchemy 基类。当前没有业务表，基线迁移为空。"""

from __future__ import annotations

from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass
