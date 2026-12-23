"""固定窗口限流：公开只读/埋点接口共用桶，公开询盘使用独立的分钟桶与小时桶。"""

from __future__ import annotations

import time
from collections import defaultdict

from fastapi import Request

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.requests import client_ip

_WINDOW = 60
_MAX_WINDOW = 3600
_hits: dict[str, list[float]] = defaultdict(list)


def _prune(now: float) -> None:
    """键数超过阈值时清掉窗口内已无记录的键，避免字典无界增长。"""
    if len(_hits) < 10_000:
        return
    for key in [k for k, hits in _hits.items() if not hits or now - hits[-1] >= _MAX_WINDOW]:
        del _hits[key]


def _check_limits(specs: list[tuple[str, int, float]], message: str) -> None:
    """specs 为 (桶键, 上限, 窗口秒数)；先全部检查，均未超限再统一记账。"""
    active = [(key, limit, window) for key, limit, window in specs if limit > 0]
    if not active:
        return
    now = time.monotonic()
    prepared: list[tuple[str, list[float]]] = []
    for key, limit, window in active:
        recent = [t for t in _hits.get(key, ()) if now - t < window]
        if len(recent) >= limit:
            raise AppError(429, message)
        prepared.append((key, recent))
    for key, recent in prepared:
        recent.append(now)
        _hits[key] = recent
    _prune(now)


def limit_public(request: Request) -> None:
    ip = client_ip(request) or "unknown"
    _check_limits([(f"public:{ip}", get_settings().rate_limit_per_minute, _WINDOW)], "请求过于频繁，请稍后再试")


def limit_inquiry(request: Request) -> None:
    settings = get_settings()
    ip = client_ip(request) or "unknown"
    _check_limits(
        [
            (f"inquiry_min:{ip}", settings.inquiry_rate_limit_per_minute, _WINDOW),
            (f"inquiry_hour:{ip}", settings.inquiry_rate_limit_per_hour, _MAX_WINDOW),
        ],
        "提交过于频繁，请 1 分钟后再试",
    )


def reset_limits() -> None:
    _hits.clear()
