"""契约中的响应模型。"""

from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel


class HealthStatus(StrEnum):
    ok = "ok"
    degraded = "degraded"


class DatabaseStatus(StrEnum):
    up = "up"
    down = "down"


class HealthResponse(BaseModel):
    status: HealthStatus
    database: DatabaseStatus
    version: str


class FieldError(BaseModel):
    field: str
    message: str


class ErrorResponse(BaseModel):
    code: str
    message: str
    details: list[FieldError] | None = None
