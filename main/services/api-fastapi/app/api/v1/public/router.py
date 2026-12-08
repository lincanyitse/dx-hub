"""公开只读接口。路径前缀 /api/v1/public，业务路由以后加在这里。"""

from __future__ import annotations

from fastapi import APIRouter

router = APIRouter(prefix="/public", tags=["public"])
