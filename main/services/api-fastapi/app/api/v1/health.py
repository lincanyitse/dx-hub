"""健康检查。503 是业务状态，必须绕过全局错误信封。"""

from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.schemas.models import DatabaseStatus, HealthResponse, HealthStatus
from app.services.health import probe_database

router = APIRouter(tags=["health"])


async def database_is_up() -> bool:
    return await probe_database(get_settings())


@router.get(
    "/health",
    operation_id="getHealth",
    response_model=HealthResponse,
    responses={503: {"model": HealthResponse}},
)
async def get_health(database_up: bool = Depends(database_is_up)) -> JSONResponse:
    # 503 表示数据库不可用，响应体仍是 HealthResponse。
    # 直接返回 JSONResponse，不抛 HTTPException，全局异常处理就不会把它改写成 ErrorResponse。
    settings = get_settings()
    body = HealthResponse(
        status=HealthStatus.ok if database_up else HealthStatus.degraded,
        database=DatabaseStatus.up if database_up else DatabaseStatus.down,
        version=settings.app_version,
    )
    return JSONResponse(
        status_code=200 if database_up else 503,
        content=body.model_dump(mode="json"),
    )
