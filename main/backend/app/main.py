"""FastAPI 应用工厂。"""

from __future__ import annotations

import asyncio
import sys

# psycopg 异步连接不支持 Windows 默认的 ProactorEventLoop；须在事件循环创建前设置。
if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from fastapi import FastAPI  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402

from app.api.v1 import health as health_api  # noqa: E402
from app.api.v1.router import router  # noqa: E402
from app.core.config import Settings, get_settings  # noqa: E402
from app.core.contract_align import align_error_responses  # noqa: E402
from app.core.errors import install_error_handlers  # noqa: E402


def create_app(settings: Settings | None = None) -> FastAPI:
    resolved = settings or get_settings()
    app = FastAPI(title="dx-hub API", version=resolved.app_version)
    origins = resolved.cors_origin_list
    if origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=origins,
            allow_credentials=False,
            allow_methods=["*"],
            allow_headers=["*"],
        )
    install_error_handlers(app)
    app.include_router(health_api.router, prefix="/api")
    app.include_router(router)

    original_openapi = app.openapi

    def contract_openapi() -> dict:
        if app.openapi_schema is None:
            app.openapi_schema = align_error_responses(original_openapi())
        return app.openapi_schema

    app.openapi = contract_openapi  # type: ignore[method-assign]
    return app


app = create_app()
