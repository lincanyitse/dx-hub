"""媒体库列表、引用查询、RBAC 与本地 / S3 存储后端。"""

from __future__ import annotations

import base64
from typing import Any

import pytest
from botocore.exceptions import ClientError
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.models import AdminUser, Role
from tests.conftest import auth, login

PNG = b"\x89PNG\r\n\x1a\nfake-image"
PDF = b"%PDF-1.4 fake-pdf"


class FakeS3Client:
    def __init__(self) -> None:
        self.objects: dict[tuple[str, str], tuple[bytes, str | None]] = {}
        self.deleted: list[tuple[str, str]] = []

    def put_object(self, *, Bucket: str, Key: str, Body: bytes, ContentType: str | None = None) -> None:
        self.objects[(Bucket, Key)] = (Body, ContentType)

    def get_object(self, *, Bucket: str, Key: str) -> dict[str, Any]:
        if (Bucket, Key) not in self.objects:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        body, _ = self.objects[(Bucket, Key)]

        class _Stream:
            def read(self) -> bytes:
                return body

        return {"Body": _Stream()}

    def head_object(self, *, Bucket: str, Key: str) -> None:
        if (Bucket, Key) not in self.objects:
            raise ClientError({"Error": {"Code": "404"}}, "HeadObject")

    def delete_object(self, *, Bucket: str, Key: str) -> None:
        self.objects.pop((Bucket, Key), None)
        self.deleted.append((Bucket, Key))


@pytest.fixture
def fake_s3(monkeypatch: pytest.MonkeyPatch) -> FakeS3Client:
    s3 = FakeS3Client()
    monkeypatch.setattr("app.services.storage.boto3.client", lambda *args, **kwargs: s3)
    settings = get_settings()
    monkeypatch.setattr(settings, "storage_backend", "s3")
    monkeypatch.setattr(settings, "s3_bucket", "dxhub-media")
    monkeypatch.setattr(settings, "s3_access_key", "test-ak")
    monkeypatch.setattr(settings, "s3_secret_key", "test-sk")
    monkeypatch.setattr(settings, "s3_prefix", "uploads")
    monkeypatch.setattr(settings, "s3_public_url", "https://cdn.example.com")
    return s3


async def test_media_list_filter_pagination_and_references(client: AsyncClient, tmp_path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    admin = auth(await login(client))

    first = (
        await client.post("/api/admin/media", headers=admin, files={"file": ("hero-banner.png", PNG, "image/png")})
    ).json()
    second = (
        await client.post("/api/admin/media", headers=admin, files={"file": ("spec-sheet.pdf", PDF, "application/pdf")})
    ).json()
    assert first["original_name"] == "hero-banner.png"
    assert first["storage"] == "local"
    assert second["mime_type"] == "application/pdf"

    listed = await client.get("/api/admin/media", headers=admin, params={"q": "hero"})
    assert listed.status_code == 200, listed.text
    body = listed.json()
    assert body["default_storage"] == "local"
    assert body["total"] == 1
    assert body["items"][0]["id"] == first["id"]

    images = await client.get("/api/admin/media", headers=admin, params={"kind": "image", "size": 100})
    assert all(i["mime_type"].startswith("image/") for i in images.json()["items"])
    assert second["id"] not in [i["id"] for i in images.json()["items"]]

    paged = await client.get("/api/admin/media", headers=admin, params={"page": 2, "size": 1})
    assert paged.json()["total"] >= 2
    assert len(paged.json()["items"]) == 1

    # 在已发布文章正文与作品封面中引用该图片。
    post = next(p for p in (await client.get("/api/admin/posts", headers=admin)).json()["items"] if p["slug"] == "why-astro")
    detail = (await client.get(f"/api/admin/posts/{post['id']}", headers=admin)).json()
    await client.patch(
        f"/api/admin/posts/{post['id']}",
        headers=admin,
        json={"body_md": f"{detail['body_md']}\n\n![hero]({first['url']})"},
    )
    work = (await client.get("/api/admin/works", headers=admin)).json()["items"][0]
    await client.patch(f"/api/admin/works/{work['id']}", headers=admin, json={"cover_url": first["url"]})

    media_detail = await client.get(f"/api/admin/media/{first['id']}", headers=admin)
    assert media_detail.status_code == 200, media_detail.text
    refs = media_detail.json()["references"]
    assert {(r["target_type"], r["id"]) for r in refs} == {("post", post["id"]), ("work", work["id"])}

    assert (await client.delete(f"/api/admin/media/{first['id']}", headers=admin)).status_code == 204
    assert not (tmp_path / first["url"].rsplit("/", 1)[-1]).exists()
    assert (await client.get(f"/api/admin/media/{first['id']}", headers=admin)).status_code == 404


async def test_media_read_only_role_cannot_write(
    client: AsyncClient, db_session: AsyncSession, tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.db.models import Permission

    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    admin = auth(await login(client))
    uploaded = (await client.post("/api/admin/media", headers=admin, files={"file": ("a.png", PNG, "image/png")})).json()

    role = Role(code="media-viewer", name="媒体只读", status="enabled", permissions=[await db_session.get(Permission, "media:read")])
    db_session.add(role)
    db_session.add(
        AdminUser(email="media-viewer@example.com", display_name="只读", password_hash=hash_password("dxhub-dev-2026"), roles=[role])
    )
    await db_session.flush()

    viewer = auth(await login(client, "media-viewer@example.com"))
    assert (await client.get("/api/admin/media", headers=viewer)).status_code == 200
    assert (await client.get(f"/api/admin/media/{uploaded['id']}", headers=viewer)).status_code == 200
    assert (await client.post("/api/admin/media", headers=viewer, files={"file": ("b.png", PNG, "image/png")})).status_code == 403
    assert (await client.delete(f"/api/admin/media/{uploaded['id']}", headers=viewer)).status_code == 403
    assert (await client.get("/api/admin/media")).status_code == 401


async def test_s3_upload_list_delete_and_backup_restore(
    client: AsyncClient, db_session: AsyncSession, fake_s3: FakeS3Client, tmp_path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    admin = auth(await login(client))

    uploaded = await client.post("/api/admin/media", headers=admin, files={"file": ("cloud.png", PNG, "image/png")})
    assert uploaded.status_code == 201, uploaded.text
    asset = uploaded.json()
    stored_name = asset["url"].rsplit("/", 1)[-1]
    assert asset["storage"] == "s3"
    assert asset["url"] == f"https://cdn.example.com/uploads/{stored_name}"
    assert fake_s3.objects[("dxhub-media", f"uploads/{stored_name}")] == (PNG, "image/png")
    assert list(tmp_path.iterdir()) == []

    # 历史本地资产在切换 S3 后仍解析为 /uploads/ 本地链接。
    local = (
        await client.post("/api/admin/media", headers=admin, files={"file": ("local.png", PNG, "image/png")})
    ).json()
    from app.db.models import Media

    local_row = await db_session.get(Media, local["id"])
    assert local_row is not None
    local_row.storage = "local"
    await db_session.flush()
    local_detail = await client.get(f"/api/admin/media/{local['id']}", headers=admin)
    assert local_detail.json()["url"] == f"http://test/uploads/{local['url'].rsplit('/', 1)[-1]}"
    assert local_detail.json()["storage"] == "local"

    listed = await client.get("/api/admin/media", headers=admin)
    assert listed.json()["default_storage"] == "s3"

    exported = (await client.get("/api/admin/backup", headers=admin)).json()
    backed_up = next(m for m in exported["data"]["media"] if m["stored_name"] == stored_name)
    assert base64.b64decode(backed_up["content_base64"]) == PNG

    assert (await client.delete(f"/api/admin/media/{asset['id']}", headers=admin)).status_code == 204
    assert ("dxhub-media", f"uploads/{stored_name}") in fake_s3.deleted

    restored = await client.post("/api/admin/backup/restore", headers=admin, json=exported)
    assert restored.status_code == 200, restored.text
    assert fake_s3.objects[("dxhub-media", f"uploads/{stored_name}")] == (PNG, "image/png")


async def test_s3_missing_config_returns_clear_error(client: AsyncClient, monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "storage_backend", "s3")
    monkeypatch.setattr(settings, "s3_bucket", "")
    monkeypatch.setattr(settings, "s3_access_key", "")
    monkeypatch.setattr(settings, "s3_secret_key", "")
    admin = auth(await login(client))
    res = await client.post("/api/admin/media", headers=admin, files={"file": ("a.png", PNG, "image/png")})
    assert res.status_code == 500
    assert "S3" in res.json()["detail"]
