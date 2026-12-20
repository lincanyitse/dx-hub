"""存储设置：环境变量初始化、密钥脱敏、RBAC、连接测试、私有 302 签名与旧链接重写。"""

from __future__ import annotations

import json

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.models import AdminUser, Permission, Post, Role, StorageSettings, Work
from tests.conftest import PNG, FakeS3Client, auth, login


def _payload(**overrides) -> dict:
    base = {
        "backend": "s3",
        "max_upload_mb": 10,
        "s3_endpoint": "https://s3.example.com",
        "s3_bucket": "media-bucket",
        "s3_region": "auto",
        "s3_access_key": "ak-1",
        "s3_secret_key": "sk-secret-1",
        "s3_prefix": "uploads",
        "s3_public_url": "https://cdn.example.com",
        "s3_force_path_style": True,
        "access_policy": "public",
        "presign_ttl_seconds": 300,
        "rewrite_links": False,
    }
    base.update(overrides)
    return base


async def test_settings_seeded_from_env_and_secret_masked(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "storage_backend", "local")
    monkeypatch.setattr(settings, "s3_bucket", "env-bucket")
    monkeypatch.setattr(settings, "s3_access_key", "env-ak")
    monkeypatch.setattr(settings, "s3_secret_key", "env-sk-secret")

    admin = auth(await login(client))
    res = await client.get("/api/admin/storage/settings", headers=admin)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["backend"] == "local"
    assert body["s3_bucket"] == "env-bucket"
    assert body["s3_secret_key"] == "********"
    assert body["s3_configured"] is True
    assert "env-sk-secret" not in res.text
    assert (await db_session.execute(select(StorageSettings))).scalar_one().s3_secret_key == "env-sk-secret"

    # 留空或传掩码保存均不覆盖原密钥。
    env_payload = {"s3_bucket": "env-bucket", "s3_access_key": "env-ak"}
    saved = await client.put("/api/admin/storage/settings", headers=admin, json=_payload(**env_payload, s3_secret_key=""))
    assert saved.status_code == 200, saved.text
    assert saved.json()["s3_secret_key"] == "********"
    assert (await db_session.execute(select(StorageSettings))).scalar_one().s3_secret_key == "env-sk-secret"

    saved2 = await client.put("/api/admin/storage/settings", headers=admin, json=_payload(**env_payload, s3_secret_key="********"))
    assert saved2.status_code == 200, saved2.text
    assert (await db_session.execute(select(StorageSettings))).scalar_one().s3_secret_key == "env-sk-secret"


async def test_storage_rbac(client: AsyncClient, db_session: AsyncSession) -> None:
    editor = auth(await login(client, "editor@example.com"))
    assert (await client.get("/api/admin/storage/settings", headers=editor)).status_code == 403
    assert (await client.put("/api/admin/storage/settings", headers=editor, json=_payload())).status_code == 403
    assert (await client.post("/api/admin/storage/test", headers=editor, json=_payload())).status_code == 403
    assert (await client.get("/api/admin/storage/settings")).status_code == 401

    role = Role(code="storage-viewer", name="存储只读", status="enabled", permissions=[await db_session.get(Permission, "storage:read")])
    db_session.add(role)
    db_session.add(
        AdminUser(email="storage-viewer@example.com", display_name="只读", password_hash=hash_password("dxhub-dev-2026"), roles=[role])
    )
    await db_session.flush()
    viewer = auth(await login(client, "storage-viewer@example.com"))
    assert (await client.get("/api/admin/storage/settings", headers=viewer)).status_code == 200
    assert (await client.put("/api/admin/storage/settings", headers=viewer, json=_payload())).status_code == 403
    assert (await client.post("/api/admin/storage/test", headers=viewer, json=_payload())).status_code == 403


async def test_connection_probe_and_db_switch_without_restart(
    client: AsyncClient, fake_s3_client: FakeS3Client, tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    admin = auth(await login(client))

    probe = await client.post("/api/admin/storage/test", headers=admin, json=_payload())
    assert probe.status_code == 200, probe.text
    assert probe.json()["ok"] is True
    assert fake_s3_client.objects == {}
    assert len(fake_s3_client.deleted) == 1 and ".dxhub-probe-" in fake_s3_client.deleted[0][1]

    bad = await client.post("/api/admin/storage/test", headers=admin, json=_payload(s3_access_key="", s3_secret_key=""))
    assert bad.status_code == 422  # backend=s3 时 schema 要求 AccessKey 非空
    missing = await client.post("/api/admin/storage/test", headers=admin, json=_payload(s3_secret_key=""))
    assert missing.status_code == 200 and missing.json()["ok"] is False

    # 默认 local 上传 → 切到 s3 立即生效 → 再切回 local。
    local1 = (await client.post("/api/admin/media", headers=admin, files={"file": ("a.png", PNG, "image/png")})).json()
    assert local1["storage"] == "local"
    assert (await client.put("/api/admin/storage/settings", headers=admin, json=_payload())).status_code == 200
    cloud = (await client.post("/api/admin/media", headers=admin, files={"file": ("b.png", PNG, "image/png")})).json()
    assert cloud["storage"] == "s3"
    assert cloud["url"].startswith("https://cdn.example.com/uploads/")
    assert (await client.put("/api/admin/storage/settings", headers=admin, json=_payload(backend="local"))).status_code == 200
    local2 = (await client.post("/api/admin/media", headers=admin, files={"file": ("c.png", PNG, "image/png")})).json()
    assert local2["storage"] == "local"


async def test_private_policy_redirect_and_rewrite_links(
    client: AsyncClient, db_session: AsyncSession, fake_s3_client: FakeS3Client, tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    admin = auth(await login(client))
    assert (await client.put("/api/admin/storage/settings", headers=admin, json=_payload())).status_code == 200

    first = (await client.post("/api/admin/media", headers=admin, files={"file": ("hero.png", PNG, "image/png")})).json()
    old_url = first["url"]
    post = (await db_session.execute(select(Post).where(Post.slug == "why-astro"))).scalar_one()
    post.body_md = f"![hero]({old_url})"
    work = (await db_session.execute(select(Work).where(Work.slug == "self-serve-publisher"))).scalar_one()
    work.cover_url = old_url
    await db_session.flush()

    switched = await client.put(
        "/api/admin/storage/settings", headers=admin, json=_payload(access_policy="private", rewrite_links=True)
    )
    assert switched.status_code == 200, switched.text
    assert "重写" in (await client.get("/api/admin/logs", headers=admin, params={"action": "storage.update"})).json()["items"][0]["summary"]

    await db_session.refresh(post)
    await db_session.refresh(work)
    expected = f"http://test/api/public/media/{first['id']}"
    assert post.body_md == f"![hero]({expected})"
    assert work.cover_url == expected

    second = (await client.post("/api/admin/media", headers=admin, files={"file": ("private.png", PNG, "image/png")})).json()
    assert second["url"] == f"http://test/api/public/media/{second['id']}"

    redirected = await client.get(f"/api/public/media/{second['id']}", follow_redirects=False)
    assert redirected.status_code == 302
    location = redirected.headers["location"]
    assert "X-Amz-Expires=300" in location and "X-Amz-Signature=" in location
    assert redirected.headers["cache-control"] == "private, max-age=240"

    listed = await client.get("/api/admin/media", headers=admin)
    assert listed.json()["access_policy"] == "private"

    # 本地资产同样支持统一跳转入口。
    local = (await client.post("/api/admin/media", headers=admin, files={"file": ("l.png", PNG, "image/png")})).json()
    from app.db.models import Media

    row = await db_session.get(Media, local["id"])
    assert row is not None
    row.storage = "local"
    await db_session.flush()
    local_redirect = await client.get(f"/api/public/media/{local['id']}", follow_redirects=False)
    assert local_redirect.status_code == 302
    assert local_redirect.headers["location"] == f"/uploads/{row.stored_name}"

    assert (await client.get("/api/public/media/999999")).status_code == 404


async def test_storage_credentials_excluded_from_backup(client: AsyncClient, fake_s3_client: FakeS3Client) -> None:
    admin = auth(await login(client))
    assert (await client.put("/api/admin/storage/settings", headers=admin, json=_payload())).status_code == 200
    backup = (await client.get("/api/admin/backup", headers=admin)).json()
    assert "storage_settings" not in backup["data"]
    assert "sk-secret-1" not in json.dumps(backup)
