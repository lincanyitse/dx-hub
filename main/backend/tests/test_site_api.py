"""公开站管理：设置、构建历史与权限。"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import OperationLog, SiteBuildRun
from tests.conftest import auth, login


async def test_site_settings_roundtrip(client: AsyncClient) -> None:
    token = await login(client)
    headers = auth(token)

    initial = await client.get("/api/admin/site/settings", headers=headers)
    assert initial.status_code == 200, initial.text
    assert initial.json()["schedule_enabled"] is True
    assert initial.json()["interval_minutes"] == 10

    updated = await client.put(
        "/api/admin/site/settings", headers=headers, json={"schedule_enabled": False, "interval_minutes": 30}
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["schedule_enabled"] is False
    assert updated.json()["interval_minutes"] == 30

    again = await client.get("/api/admin/site/settings", headers=headers)
    assert again.json()["schedule_enabled"] is False
    assert again.json()["interval_minutes"] == 30


async def test_site_settings_validation(client: AsyncClient) -> None:
    headers = auth(await login(client))
    for interval in (0, 1441):
        res = await client.put(
            "/api/admin/site/settings", headers=headers, json={"schedule_enabled": True, "interval_minutes": interval}
        )
        assert res.status_code == 422, res.text


async def test_site_settings_requires_rebuild_permission(client: AsyncClient) -> None:
    editor = auth(await login(client, "editor@example.com"))
    assert (await client.get("/api/admin/site/settings", headers=editor)).status_code == 403
    assert (
        await client.put("/api/admin/site/settings", headers=editor, json={"schedule_enabled": True, "interval_minutes": 10})
    ).status_code == 403
    assert (await client.get("/api/admin/site/builds", headers=editor)).status_code == 403
    assert (await client.get("/api/admin/site/rebuild", headers=editor)).status_code == 403


async def test_site_settings_update_writes_log(client: AsyncClient, db_session: AsyncSession) -> None:
    headers = auth(await login(client))
    await client.put("/api/admin/site/settings", headers=headers, json={"schedule_enabled": True, "interval_minutes": 15})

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
    body = page.json()
    assert body["total"] == 3
    assert body["page"] == 1
    assert [run["result"] for run in body["items"]] == ["success", "success", "success"]
    assert body["items"][0]["started_at"] > body["items"][1]["started_at"]

    limited = await client.get("/api/admin/site/builds", headers=headers, params={"size": 2})
    assert len(limited.json()["items"]) == 2
    assert limited.json()["total"] == 3


async def test_site_status_without_builder(client: AsyncClient) -> None:
    headers = auth(await login(client))
    status = await client.get("/api/admin/site/rebuild", headers=headers)
    assert status.status_code == 200
    assert status.json()["enabled"] is False
    assert status.json()["building"] is False
