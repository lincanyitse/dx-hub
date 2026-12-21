"""系统变量 CRUD、权限、公开输出与询盘品牌。"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import SystemVar
from app.services import notify, site_builder
from tests.conftest import auth, login


async def _find_var(client: AsyncClient, headers: dict[str, str], code: str) -> dict:
    res = await client.get("/api/admin/sysvars", headers=headers, params={"q": code, "size": 100})
    assert res.status_code == 200, res.text
    return next(item for item in res.json()["items"] if item["code"] == code)


async def test_seeded_sysvars_and_public_filtering(client: AsyncClient) -> None:
    admin = auth(await login(client))
    page = await client.get("/api/admin/sysvars", headers=admin, params={"size": 100})
    assert page.status_code == 200, page.text
    items = page.json()["items"]
    codes = {i["code"] for i in items}
    assert {"site.name", "home.hero_title", "footer.email"} <= codes
    assert (await _find_var(client, admin, "admin.brand_name"))["value"] == "dx-hub"

    site_var = next(i for i in items if i["code"] == "site.name")
    assert site_var["value"] == "dx-hub"
    assert site_var["is_system"] is True

    public = await client.get("/api/public/system-vars")
    assert public.status_code == 200
    public_codes = {i["code"] for i in public.json()["items"]}
    assert "site.name" in public_codes

    # 停用与 is_public=False 不对外输出
    disabled = await client.patch(f"/api/admin/sysvars/{site_var['id']}", headers=admin, json={"status": "disabled"})
    assert disabled.status_code == 200
    assert "site.name" not in {i["code"] for i in (await client.get("/api/public/system-vars")).json()["items"]}
    await client.patch(f"/api/admin/sysvars/{site_var['id']}", headers=admin, json={"status": "enabled"})

    custom = await client.post(
        "/api/admin/sysvars",
        headers=admin,
        json={"code": "custom.internal", "name": "内部变量", "value": "secret", "is_public": False},
    )
    assert custom.status_code == 201, custom.text
    assert "custom.internal" not in {i["code"] for i in (await client.get("/api/public/system-vars")).json()["items"]}


async def test_sysvar_crud_validation_and_rbac(client: AsyncClient) -> None:
    admin = auth(await login(client))
    editor = auth(await login(client, "editor@example.com"))

    assert (await client.get("/api/admin/sysvars", headers=editor)).status_code == 403
    assert (await client.post("/api/admin/sysvars", headers=editor, json={"code": "x.y", "name": "Y"})).status_code == 403
    assert (await client.get("/api/admin/sysvars")).status_code == 401

    created = await client.post(
        "/api/admin/sysvars",
        headers=admin,
        json={"code": "home.banner", "name": "首页横幅", "value": "Hello", "group_code": "home", "sort_order": 1},
    )
    assert created.status_code == 201, created.text
    var_id = created.json()["id"]

    dup = await client.post("/api/admin/sysvars", headers=admin, json={"code": "home.banner", "name": "重复"})
    assert dup.status_code == 409

    bad_email = await client.post(
        "/api/admin/sysvars",
        headers=admin,
        json={"code": "contact.other_email", "name": "邮箱", "value": "not-an-email", "value_type": "email"},
    )
    assert bad_email.status_code == 422

    bad_code = await client.post("/api/admin/sysvars", headers=admin, json={"code": "Bad-Code", "name": "坏编码"})
    assert bad_code.status_code == 422

    updated = await client.patch(f"/api/admin/sysvars/{var_id}", headers=admin, json={"value": "Updated"})
    assert updated.status_code == 200
    assert updated.json()["value"] == "Updated"

    filtered = await client.get("/api/admin/sysvars", headers=admin, params={"group_code": "home", "q": "banner"})
    assert [i["code"] for i in filtered.json()["items"]] == ["home.banner"]
    assert filtered.json()["total"] == 1

    sysvar = await _find_var(client, admin, "site.name")
    assert (await client.patch(f"/api/admin/sysvars/{sysvar['id']}", headers=admin, json={"code": "site.renamed"})).status_code == 409
    assert (await client.delete(f"/api/admin/sysvars/{sysvar['id']}", headers=admin)).status_code == 409

    assert (await client.delete(f"/api/admin/sysvars/{var_id}", headers=admin)).status_code == 204


async def test_sysvar_notify_brand_and_fingerprint(client: AsyncClient, db_session: AsyncSession, monkeypatch) -> None:
    admin = auth(await login(client))
    sent: list[tuple[str, str]] = []
    monkeypatch.setattr(notify, "_send", lambda settings, message: sent.append((message["To"], message["Subject"])))
    from app.core.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")
    monkeypatch.setattr(settings, "smtp_from", "no-reply@example.com")

    site_var = await _find_var(client, admin, "site.name")
    res = await client.patch(f"/api/admin/sysvars/{site_var['id']}", headers=admin, json={"value": "Example Site"})
    assert res.status_code == 200

    payload = {"name": "访客", "email": "visitor@example.com", "project_type": "内容站 / 博客", "budget": "2 万以内", "message": "测试"}
    inq = await client.post("/api/public/inquiries", json=payload)
    assert inq.status_code == 201
    assert sent[0][1].startswith("[Example Site]")
    assert sent[1][1] == "已收到你的询盘 — Example Site"

    # 内容指纹：SystemVar 在 _FINGERPRINT_TIMESTAMPED 中，max(greatest(created_at, updated_at)) 晚于上次成功构建时判定有变更。
    from sqlalchemy import func

    assert SystemVar in site_builder._FINGERPRINT_TIMESTAMPED
    last_build = datetime.now(UTC) - timedelta(hours=1)
    row = (await db_session.execute(select(SystemVar).where(SystemVar.code == "site.name"))).scalar_one()
    row.created_at = datetime.now(UTC) - timedelta(hours=3)
    row.updated_at = datetime.now(UTC) - timedelta(hours=2)
    await db_session.flush()
    newest = (
        await db_session.execute(
            select(func.max(func.greatest(SystemVar.created_at, SystemVar.updated_at))).where(SystemVar.code == "site.name")
        )
    ).scalar_one()
    assert newest < last_build

    row.updated_at = datetime.now(UTC)
    await db_session.flush()
    newest = (
        await db_session.execute(
            select(func.max(func.greatest(SystemVar.created_at, SystemVar.updated_at))).where(SystemVar.code == "site.name")
        )
    ).scalar_one()
    assert newest > last_build
