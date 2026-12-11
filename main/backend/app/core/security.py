"""密码哈希与访问令牌。"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from pwdlib import PasswordHash

from app.core.config import Settings

_hasher = PasswordHash.recommended()


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    return _hasher.verify(password, password_hash)


def create_access_token(settings: Settings, user_id: int) -> tuple[str, int]:
    ttl = settings.access_token_ttl_minutes * 60
    payload: dict[str, Any] = {"sub": str(user_id), "exp": datetime.now(UTC) + timedelta(seconds=ttl)}
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256"), ttl


def decode_access_token(settings: Settings, token: str) -> int:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError as exc:
        raise PermissionError("invalid token") from exc
    return int(payload["sub"])
