"""询盘通知。邮件发送留到 V1，这里只保留接口。"""

from __future__ import annotations


class InquiryNotifier:
    async def notify(self, inquiry_id: int) -> None:
        raise NotImplementedError


class NullInquiryNotifier(InquiryNotifier):
    async def notify(self, inquiry_id: int) -> None:
        return None
