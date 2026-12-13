"""FastAPI 应用工厂。"""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.v1.router import router
from app.core.config import Settings, get_settings
from app.core.contract_align import align_error_responses
from app.core.errors import install_error_handlers
from app.services import site_builder


class DxHubApp(FastAPI):
    """错误响应以契约为准：生成 OpenAPI 时补齐非 2xx 声明，2xx 仍由路由声明。"""

    def openapi(self) -> dict:
        if self.openapi_schema is None:
            self.openapi_schema = align_error_responses(super().openapi())
        return self.openapi_schema


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings: Settings = app.state.settings
    task: asyncio.Task[None] | None = None
    if settings.app_env != "test" and settings.site_builder_url:
        task = asyncio.create_task(site_builder.scheduler_loop(settings))
    try:
        yield
    finally:
        if task is not None:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task


def create_app(settings: Settings | None = None) -> FastAPI:
    resolved = settings or get_settings()
    app = DxHubApp(title="dx-hub API", version=resolved.app_version, lifespan=lifespan)
    app.state.settings = resolved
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
