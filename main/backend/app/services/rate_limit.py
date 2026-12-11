"""固定窗口限流，用于公开列表接口。"""

from __future__ import annotations

import time
from collections import defaultdict

from fastapi import Request

from app.core.config import get_settings
from app.core.errors import AppError

_WINDOW = 60
_hits: dict[str, list[float]] = defaultdict(list)


def _key(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def limit_public(request: Request) -> None:
    limit = get_settings().rate_limit_per_minute
    if limit <= 0:
        return
    now = time.monotonic()
    key = _key(request)
    recent = [t for t in _hits[key] if now - t < _WINDOW]
    if len(recent) >= limit:
        raise AppError(429, "请求过于频繁，请稍后再试")
    recent.append(now)
    _hits[key] = recent


def reset_limits() -> None:
    _hits.clear()
