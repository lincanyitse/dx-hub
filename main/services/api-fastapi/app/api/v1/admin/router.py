"""后台接口。路径前缀 /api/v1/admin，接入时必须鉴权。"""

from __future__ import annotations

from fastapi import APIRouter

router = APIRouter(prefix="/admin", tags=["admin"])
