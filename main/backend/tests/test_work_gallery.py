"""作品截图画廊：CRUD、公开输出、媒体引用、备份兼容与私有链接重写。"""

from __future__ import annotations

import copy

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from tests.conftest import PNG, FakeS3Client, auth, login


async def test_work_gallery_crud_and_public(client: AsyncClient) -> None:
    admin = auth(await login(client))
    gallery = [{"url": "/uploads/shot-1.png", "alt": "列表页"}, {"url": "/uploads/shot-2.png"}]
    created = await client.post(
        "/api/admin/works",
        headers=admin,
        json={"title": "带截图的作品", "slug": "gallery-demo", "status": "published", "gallery": gallery},
    )
    assert created.status_code == 201, created.text
    work = created.json()
    assert work["gallery"] == [{"url": "/uploads/shot-1.png", "alt": "列表页"}, {"url": "/uploads/shot-2.png", "alt": ""}]

    public = await client.get("/api/public/works/gallery-demo")
    assert public.status_code == 200, public.text
    assert public.json()["gallery"] == work["gallery"]

    cleared = await client.patch(f"/api/admin/works/{work['id']}", headers=admin, json={"gallery": []})
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["gallery"] == []

    too_many = await client.patch(
        f"/api/admin/works/{work['id']}", headers=admin, json={"gallery": [{"url": f"/uploads/{i}.png"} for i in range(21)]}
    )
    assert too_many.status_code == 422
    empty_url = await client.patch(f"/api/admin/works/{work['id']}", headers=admin, json={"gallery": [{"url": ""}]})
    assert empty_url.status_code == 422


async def test_work_gallery_media_reference_and_backup(
    client: AsyncClient, db_session: AsyncSession, tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    admin = auth(await login(client))
    asset = (await client.post("/api/admin/media", headers=admin, files={"file": ("screen.png", PNG, "image/png")})).json()

    work = (await client.get("/api/admin/works", headers=admin)).json()["items"][0]
    gallery = [{"url": asset["url"], "alt": "后台首页"}]
    patched = await client.patch(f"/api/admin/works/{work['id']}", headers=admin, json={"gallery": gallery})
    assert patched.status_code == 200, patched.text

    media_detail = await client.get(f"/api/admin/media/{asset['id']}", headers=admin)
    assert {(r["target_type"], r["id"]) for r in media_detail.json()["references"]} == {("work", work["id"])}

    backup = (await client.get("/api/admin/backup", headers=admin)).json()
    backed_up = next(w for w in backup["data"]["works"] if w["slug"] == work["slug"])
    assert backed_up["gallery"] == gallery

    await client.patch(f"/api/admin/works/{work['id']}", headers=admin, json={"gallery": []})
    restored = await client.post("/api/admin/backup/restore", headers=admin, json=backup)
    assert restored.status_code == 200, restored.text
    after = (await client.get(f"/api/admin/works/{work['id']}", headers=admin)).json()
    assert after["gallery"] == gallery

    # 旧版备份没有 gallery 字段时可正常导入并置空。
    legacy = copy.deepcopy(backup)
    for w in legacy["data"]["works"]:
        w.pop("gallery", None)
    legacy_res = await client.post("/api/admin/backup/restore", headers=admin, json=legacy)
    assert legacy_res.status_code == 200, legacy_res.text
    assert (await client.get(f"/api/admin/works/{work['id']}", headers=admin)).json()["gallery"] == []


async def test_work_gallery_private_link_rewrite(
    client: AsyncClient, db_session: AsyncSession, fake_s3_client: FakeS3Client, tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    admin = auth(await login(client))
    s3_payload = {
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
    assert (await client.put("/api/admin/storage/settings", headers=admin, json=s3_payload)).status_code == 200
    asset = (await client.post("/api/admin/media", headers=admin, files={"file": ("s3-screen.png", PNG, "image/png")})).json()
    old_url = asset["url"]

    work = (await client.get("/api/admin/works", headers=admin)).json()["items"][0]
    patched = await client.patch(
        f"/api/admin/works/{work['id']}",
        headers=admin,
        json={"gallery": [{"url": old_url, "alt": "云端截图"}, {"url": "/uploads/local.png"}]},
    )
    assert patched.status_code == 200, patched.text

    switched = await client.put(
        "/api/admin/storage/settings", headers=admin, json={**s3_payload, "access_policy": "private", "rewrite_links": True}
    )
    assert switched.status_code == 200, switched.text

    db_session.expunge_all()
    detail = (await client.get(f"/api/admin/works/{work['id']}", headers=admin)).json()
    assert detail["gallery"] == [
        {"url": f"http://test/api/public/media/{asset['id']}", "alt": "云端截图"},
        {"url": "/uploads/local.png", "alt": ""},
    ]
