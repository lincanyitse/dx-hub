"""公开站管理：设置、构建历史与权限。"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import OperationLog, SiteBuildRun
from tests.conftest import auth, login

SETTINGS_BODY = {
    "site_enabled": True,
    "schedule_enabled": True,
    "interval_minutes": 10,
    "skip_unchanged": True,
    "max_retries": 1,
    "build_timeout_minutes": 10,
    "schedule_days": [],
    "schedule_start": "00:00",
    "schedule_end": "23:59",
    "timezone": "Asia/Shanghai",
}


def body(**overrides: object) -> dict:
    return {**SETTINGS_BODY, **overrides}


async def test_site_settings_roundtrip(client: AsyncClient) -> None:
    token = await login(client)
    headers = auth(token)

    initial = await client.get("/api/admin/site/settings", headers=headers)
    assert initial.status_code == 200, initial.text
    assert initial.json()["site_enabled"] is False
    assert initial.json()["schedule_enabled"] is False
    assert initial.json()["interval_minutes"] == 10
    assert initial.json()["skip_unchanged"] is True

    public_info = await client.get("/api/public/site-info")
    assert public_info.json() == {"site_enabled": False}

    updated = await client.put(
        "/api/admin/site/settings",
        headers=headers,
        json=body(
            site_enabled=True,
            schedule_enabled=False,
            interval_minutes=30,
            skip_unchanged=False,
            max_retries=3,
            build_timeout_minutes=20,
            schedule_days=[0, 2, 4],
            schedule_start="08:00",
            schedule_end="20:00",
            timezone="UTC",
        ),
    )
    assert updated.status_code == 200, updated.text
    payload = updated.json()
    assert payload["site_enabled"] is True
    assert payload["schedule_enabled"] is False
    assert payload["interval_minutes"] == 30
    assert payload["max_retries"] == 3
    assert payload["build_timeout_minutes"] == 20
    assert payload["schedule_days"] == [0, 2, 4]
    assert payload["schedule_start"] == "08:00"
    assert payload["timezone"] == "UTC"

    again = await client.get("/api/admin/site/settings", headers=headers)
    assert again.json()["schedule_days"] == [0, 2, 4]
    assert again.json()["interval_minutes"] == 30


async def test_site_settings_validation(client: AsyncClient) -> None:
    headers = auth(await login(client))
    invalid = [
        body(interval_minutes=0),
        body(interval_minutes=1441),
        body(max_retries=6),
        body(build_timeout_minutes=0),
        body(schedule_days=[7]),
        body(schedule_start="25:00"),
        body(schedule_start="22:00", schedule_end="06:00"),
        body(timezone="Mars/Olympus"),
    ]
    for payload in invalid:
        res = await client.put("/api/admin/site/settings", headers=headers, json=payload)
        assert res.status_code == 422, (payload, res.text)


async def test_site_settings_requires_rebuild_permission(client: AsyncClient) -> None:
    editor = auth(await login(client, "editor@example.com"))
    assert (await client.get("/api/admin/site/settings", headers=editor)).status_code == 403
    assert (await client.put("/api/admin/site/settings", headers=editor, json=body())).status_code == 403
    assert (await client.get("/api/admin/site/builds", headers=editor)).status_code == 403
    assert (await client.get("/api/admin/site/rebuild", headers=editor)).status_code == 403


async def test_site_settings_update_writes_log(client: AsyncClient, db_session: AsyncSession) -> None:
    headers = auth(await login(client))
    await client.put("/api/admin/site/settings", headers=headers, json=body(interval_minutes=15))

    log = (
        await db_session.execute(
            select(OperationLog).where(OperationLog.action == "site.update_settings").order_by(OperationLog.id.desc()).limit(1)
        )
    ).scalar_one()
    assert "15" in log.summary


async def test_site_builds_paginated_desc(client: AsyncClient, db_session: AsyncSession) -> None:
    headers = auth(await login(client))
    now = datetime.now(UTC)
    for index in range(3):
        db_session.add(
            SiteBuildRun(
                started_at=now - timedelta(minutes=index),
                result="success",
                trigger="manual",
                triggered_by="admin@example.com",
            )
        )
    await db_session.commit()

    page = await client.get("/api/admin/site/builds", headers=headers)
    assert page.status_code == 200, page.text
    body_json = page.json()
    assert body_json["total"] == 3
    assert body_json["page"] == 1
    assert [run["result"] for run in body_json["items"]] == ["success", "success", "success"]
    assert body_json["items"][0]["started_at"] > body_json["items"][1]["started_at"]
    assert body_json["items"][0]["attempt"] == 1

    limited = await client.get("/api/admin/site/builds", headers=headers, params={"size": 2})
    assert len(limited.json()["items"]) == 2
    assert limited.json()["total"] == 3


async def test_site_skipped_run_recorded(client: AsyncClient, db_session: AsyncSession) -> None:
    headers = auth(await login(client))
    now = datetime.now(UTC)
    db_session.add(SiteBuildRun(started_at=now, result="skipped", trigger="scheduled", attempt=1, finished_at=now))
    await db_session.commit()

    page = await client.get("/api/admin/site/builds", headers=headers)
    assert page.json()["items"][0]["result"] == "skipped"


async def test_site_status_without_builder(client: AsyncClient) -> None:
    headers = auth(await login(client))
    status = await client.get("/api/admin/site/rebuild", headers=headers)
    assert status.status_code == 200
    assert status.json()["enabled"] is False
    assert status.json()["building"] is False


async def test_site_disabled_blocks_manual_rebuild(client: AsyncClient, monkeypatch) -> None:
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "site_builder_url", "http://127.0.0.1:1")
    headers = auth(await login(client))
    res = await client.post("/api/admin/site/rebuild", headers=headers)
    assert res.status_code == 202
    assert res.json()["enabled"] is False
    assert res.json()["building"] is False

    await client.put("/api/admin/site/settings", headers=headers, json=body(site_enabled=True))
    assert (await client.get("/api/public/site-info")).json() == {"site_enabled": True}
