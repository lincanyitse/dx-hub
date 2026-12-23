"""HTTP 请求通用工具。"""

from __future__ import annotations

from ipaddress import ip_address

from fastapi import Request


def client_ip(request: Request) -> str | None:
    """优先取代理链首段合法 IP；frontend 代理会覆盖不可信来源的 XFF。"""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first = forwarded.split(",", 1)[0].strip()
        try:
            return str(ip_address(first))
        except ValueError:
            pass
    return request.client.host if request.client else None
