"""操作日志写入。"""

from __future__ import annotations

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import AdminUser, OperationLog


def client_ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def user_agent(request: Request) -> str | None:
    return request.headers.get("user-agent")


async def record(
    session: AsyncSession,
    *,
    user: AdminUser | None,
    user_email: str,
    action: str,
    summary: str,
    request: Request | None = None,
    target_type: str | None = None,
    target_id: int | str | None = None,
) -> None:
    session.add(
        OperationLog(
            user_id=user.id if user else None,
            user_email=user_email,
            action=action,
            target_type=target_type,
            target_id=str(target_id) if target_id is not None else None,
            summary=summary,
            ip=client_ip(request) if request else None,
            user_agent=user_agent(request) if request else None,
        )
    )
