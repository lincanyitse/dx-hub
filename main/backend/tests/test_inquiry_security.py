"""公开询盘反滥用：邮箱格式、蜜罐静默丢弃与按 IP 独立限流。"""

from __future__ import annotations

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.db.models import Inquiry
from app.services.rate_limit import reset_limits

_PAYLOAD = {"name": "访客", "email": "guest@example.com", "project_type": "内容站 / 博客", "budget": "2 万以内", "message": "想聊聊项目"}


@pytest.fixture(autouse=True)
def _clean_limits():
    reset_limits()
    try:
        yield
    finally:
        reset_limits()


async def test_inquiry_rejects_invalid_email(client: AsyncClient) -> None:
    for bad_email in ("not-an-email", "a@b", "a@b\n", "victim@example.com\r\nBcc: other@example.com"):
        res = await client.post("/api/public/inquiries", json={**_PAYLOAD, "email": bad_email})
        assert res.status_code == 422, (bad_email, res.text)


async def test_inquiry_honeypot_drops_silently(client: AsyncClient, db_session: AsyncSession, monkeypatch) -> None:
    delivered: list[str] = []

    async def fake_notify(settings, inquiry, *, site_name="dx-hub") -> None:
        delivered.append(str(inquiry.email))

    monkeypatch.setattr("app.api.v1.public.content.notify_inquiry", fake_notify)
    before = (await db_session.execute(select(func.count()).select_from(Inquiry))).scalar_one()

    res = await client.post("/api/public/inquiries", json={**_PAYLOAD, "website": "https://spam.example"})
    assert res.status_code == 201
    assert res.json()["id"] == 0

    after = (await db_session.execute(select(func.count()).select_from(Inquiry))).scalar_one()
    assert after == before
    assert delivered == []


async def test_inquiry_rate_limit_isolated_per_ip_and_bucket(client: AsyncClient, monkeypatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "inquiry_rate_limit_per_minute", 2)
    monkeypatch.setattr(settings, "inquiry_rate_limit_per_hour", 3)
    monkeypatch.setattr(settings, "rate_limit_per_minute", 1)

    ip_a = {"X-Forwarded-For": "203.0.113.10"}
    ip_b = {"X-Forwarded-For": "203.0.113.11"}

    # 只读接口的 public 桶（上限 1）与询盘桶相互独立，且共享 public 桶会触发 429。
    assert (await client.get("/api/public/works", headers=ip_a)).status_code == 200
    assert (await client.get("/api/public/works", headers=ip_a)).status_code == 429

    assert (await client.post("/api/public/inquiries", json=_PAYLOAD, headers=ip_a)).status_code == 201
    assert (await client.post("/api/public/inquiries", json=_PAYLOAD, headers=ip_a)).status_code == 201
    limited = await client.post("/api/public/inquiries", json=_PAYLOAD, headers=ip_a)
    assert limited.status_code == 429
    assert "频繁" in limited.json()["detail"]

    # 不同 IP 配额互不影响。
    assert (await client.post("/api/public/inquiries", json=_PAYLOAD, headers=ip_b)).status_code == 201


async def test_inquiry_hourly_cap_blocks_sustained_spam(client: AsyncClient, monkeypatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "inquiry_rate_limit_per_minute", 0)
    monkeypatch.setattr(settings, "inquiry_rate_limit_per_hour", 2)

    ip = {"X-Forwarded-For": "203.0.113.99"}
    assert (await client.post("/api/public/inquiries", json=_PAYLOAD, headers=ip)).status_code == 201
    assert (await client.post("/api/public/inquiries", json=_PAYLOAD, headers=ip)).status_code == 201
    assert (await client.post("/api/public/inquiries", json=_PAYLOAD, headers=ip)).status_code == 429


async def test_pageview_dedupe_uses_forwarded_ip(client: AsyncClient) -> None:
    from app.api.v1.public import content as public_content

    public_content.reset_view_dedupe()
    try:
        a = {"X-Forwarded-For": "198.51.100.1"}
        b = {"X-Forwarded-For": "198.51.100.2"}
        assert (await client.post("/api/public/pageviews", json={"target_type": "post", "slug": "why-astro"}, headers=a)).status_code == 204
        assert (await client.post("/api/public/pageviews", json={"target_type": "post", "slug": "why-astro"}, headers=a)).status_code == 204
        assert (await client.post("/api/public/pageviews", json={"target_type": "post", "slug": "why-astro"}, headers=b)).status_code == 204

        # 同 IP 60 秒内重复浏览被去重，不同 IP 各自独立计数（不会把所有访客算成同一个代理内网 IP）。
        assert sorted(key for key in public_content._view_seen) == sorted(
            [("198.51.100.1", "post", "why-astro"), ("198.51.100.2", "post", "why-astro")]
        )
    finally:
        public_content.reset_view_dedupe()
