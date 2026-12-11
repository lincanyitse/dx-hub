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


def _prune(now: float) -> None:
    """键数超过阈值时清掉窗口内已无记录的 IP，避免字典无界增长。"""
    if len(_hits) < 10_000:
        return
    for key in [k for k, hits in _hits.items() if not hits or now - hits[-1] >= _WINDOW]:
        del _hits[key]


def limit_public(request: Request) -> None:
    limit = get_settings().rate_limit_per_minute
    if limit <= 0:
        return
    now = time.monotonic()
    key = _key(request)
    recent = [t for t in _hits.get(key, ()) if now - t < _WINDOW]
    if len(recent) >= limit:
        raise AppError(429, "请求过于频繁，请稍后再试")
    recent.append(now)
    _hits[key] = recent
    _prune(now)


def reset_limits() -> None:
    _hits.clear()
