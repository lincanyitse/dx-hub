"""FastAPI 应用工厂。"""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.openapi.utils import get_openapi
from fastapi.staticfiles import StaticFiles

from app.api.v1.router import router as v1_router
from app.core.config import Settings, get_settings
from app.core.errors import install_error_handlers
from app.core.logging import configure_logging

_HTTP_METHODS = {"get", "post", "put", "patch", "delete", "head", "options"}


def _use_error_envelope_for_validation(schema: dict[str, object]) -> None:
    """路由入参失败时，实现返回 ErrorResponse，契约也按这个形状对比。"""
    paths = schema.get("paths")
    if not isinstance(paths, dict):
        return
    envelope = {"$ref": "#/components/schemas/ErrorResponse"}
    for item in paths.values():
        if not isinstance(item, dict):
            continue
        for method, operation in item.items():
            if method not in _HTTP_METHODS or not isinstance(operation, dict):
                continue
            responses = operation.get("responses")
            if isinstance(responses, dict) and "422" in responses:
                responses["422"] = {
                    "description": "Request validation failed",
                    "content": {"application/json": {"schema": envelope}},
                }


def _strip_unused_validation_responses(schema: dict[str, object]) -> None:
    """FastAPI 会给所有操作补一个 422。没有入参的操作（例如 health）契约里不声明它。"""
    paths = schema.get("paths")
    if not isinstance(paths, dict):
        return
    for item in paths.values():
        if not isinstance(item, dict):
            continue
        for method, operation in item.items():
            if method not in _HTTP_METHODS or not isinstance(operation, dict):
                continue
            parameters = operation.get("parameters") or []
            has_input = bool(parameters) or "requestBody" in operation
            responses = operation.get("responses")
            if not has_input and isinstance(responses, dict):
                responses.pop("422", None)


def create_app(settings: Settings | None = None) -> FastAPI:
    resolved = settings or get_settings()
    configure_logging(resolved.log_level)
    app = FastAPI(title="dx-hub API", version=resolved.app_version)
    if resolved.cors_origin_list:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=resolved.cors_origin_list,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )
    install_error_handlers(app)
    app.include_router(v1_router)
    upload_root = resolved.upload_path
    upload_root.mkdir(parents=True, exist_ok=True)
    app.mount("/uploads", StaticFiles(directory=upload_root), name="uploads")

    def custom_openapi() -> dict[str, object]:
        if app.openapi_schema:
            return app.openapi_schema
        schema = get_openapi(
            title=app.title,
            version=app.version,
            routes=app.routes,
        )
        _strip_unused_validation_responses(schema)
        _use_error_envelope_for_validation(schema)
        app.openapi_schema = schema
        return schema

    app.openapi = custom_openapi  # type: ignore[method-assign]
    return app


app = create_app()
