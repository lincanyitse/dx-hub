"""FastAPI 应用工厂。"""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.v1.router import router
from app.core.config import Settings, get_settings
from app.core.contract_align import align_error_responses
from app.core.errors import install_error_handlers


class DxHubApp(FastAPI):
    """错误响应以契约为准：生成 OpenAPI 时补齐非 2xx 声明，2xx 仍由路由声明。"""

    def openapi(self) -> dict:
        if self.openapi_schema is None:
            self.openapi_schema = align_error_responses(super().openapi())
        return self.openapi_schema


def create_app(settings: Settings | None = None) -> FastAPI:
    resolved = settings or get_settings()
    app = DxHubApp(title="dx-hub API", version=resolved.app_version)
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
    app.include_router(router)
    upload_path = resolved.upload_path
    upload_path.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=upload_path), name="uploads")
    return app


app = create_app()
