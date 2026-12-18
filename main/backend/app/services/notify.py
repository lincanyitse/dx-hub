"""询盘邮件通知：通知站长并自动回复客户。

SMTP 未配置时完全跳过；发送失败只记日志，不影响询盘落库。
"""

from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage

from app.core.config import Settings
from app.db.models import Inquiry

logger = logging.getLogger("dxhub.notify")


def _send(settings: Settings, message: EmailMessage) -> None:
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as smtp:
        if settings.smtp_use_tls:
            smtp.starttls()
        if settings.smtp_username:
            smtp.login(settings.smtp_username, settings.smtp_password)
        smtp.send_message(message)


def _owner_message(settings: Settings, inquiry: Inquiry, site_name: str) -> EmailMessage:
    body = "\n".join(
        [
            f"姓名：{inquiry.name}",
            f"邮箱：{inquiry.email}",
            f"项目类型：{inquiry.project_type}",
            f"预算：{inquiry.budget}",
            "",
            inquiry.message,
            "",
            f"后台处理：{settings.site_url.rstrip('/')}/{settings.admin_path.strip('/')}/inquiries",
        ]
    )
    message = EmailMessage()
    message["Subject"] = f"[{site_name}] 新询盘：{inquiry.name} · {inquiry.project_type}"
    message["From"] = settings.smtp_from or settings.smtp_username
    message["To"] = settings.owner_email
    message["Reply-To"] = inquiry.email
    message.set_content(body)
    return message


def _auto_reply(settings: Settings, inquiry: Inquiry, site_name: str) -> EmailMessage:
    body = "\n".join(
        [
            f"{inquiry.name} 你好，",
            "",
            "已收到你的项目说明，我会在两个工作日内回复。",
            "下面是收到的内容副本：",
            "",
            f"项目类型：{inquiry.project_type}",
            f"预算：{inquiry.budget}",
            "",
            inquiry.message,
            "",
            f"—— {site_name}",
        ]
    )
    message = EmailMessage()
    message["Subject"] = f"已收到你的询盘 — {site_name}"
    message["From"] = settings.smtp_from or settings.smtp_username
    message["To"] = inquiry.email
    message.set_content(body)
    return message


def notify_inquiry(settings: Settings, inquiry: Inquiry, *, site_name: str = "dx-hub") -> None:
    if not settings.smtp_host:
        return
    for message, label in (
        (_owner_message(settings, inquiry, site_name), "站长通知"),
        (_auto_reply(settings, inquiry, site_name), "客户自动回复"),
    ):
        try:
            _send(settings, message)
        except Exception:  # noqa: BLE001
            logger.exception("%s发送失败（inquiry=%s）", label, inquiry.id)
