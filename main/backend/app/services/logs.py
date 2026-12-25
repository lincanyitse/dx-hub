"""操作日志写入。"""

from __future__ import annotations

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.requests import client_ip
from app.db.models import AdminUser, OperationLog


def user_agent(request: Request) -> str | None:
    return request.headers.get("user-agent")


async def record(
    session: AsyncSession,
    *,
    user: AdminUser | None,
    action: str,
    summary: str,
    user_email: str | None = None,
    request: Request | None = None,
    target_type: str | None = None,
    target_id: int | str | None = None,
) -> None:
    session.add(
        OperationLog(
            user_id=user.id if user else None,
            user_email=user_email if user_email is not None else (user.email if user else ""),
            action=action,
            target_type=target_type,
            target_id=str(target_id) if target_id is not None else None,
            summary=summary,
            ip=client_ip(request) if request else None,
            user_agent=user_agent(request) if request else None,
        )
    )
