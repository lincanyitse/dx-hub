"""刷新令牌 Cookie。设置和清除必须使用同一组参数。"""

from __future__ import annotations

from fastapi import Response

from app.core.config import Settings

REFRESH_COOKIE = "dxhub_refresh"
REFRESH_PATH = "/api/v1/admin/auth"
REFRESH_SAMESITE = "strict"


def refresh_cookie_params(settings: Settings) -> dict[str, object]:
    return {
        "key": REFRESH_COOKIE,
        "path": REFRESH_PATH,
        "httponly": True,
        "samesite": REFRESH_SAMESITE,
        "secure": settings.app_env == "production",
    }


def set_refresh_cookie(response: Response, settings: Settings, token: str) -> None:
    params = refresh_cookie_params(settings)
    response.set_cookie(
        key=str(params["key"]),
        value=token,
        max_age=settings.refresh_token_ttl_days * 24 * 60 * 60,
        path=str(params["path"]),
        httponly=True,
        samesite="strict",
        secure=bool(params["secure"]),
    )


def clear_refresh_cookie(response: Response, settings: Settings) -> None:
    params = refresh_cookie_params(settings)
    response.delete_cookie(
        key=str(params["key"]),
        path=str(params["path"]),
        httponly=True,
        samesite="strict",
        secure=bool(params["secure"]),
    )
