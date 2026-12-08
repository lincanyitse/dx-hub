from __future__ import annotations

import re
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from httpx import AsyncClient

from app.api.v1.admin.auth import _attempts
from app.api.v1.public.content import _hits
from app.core.config import get_settings
from app.main import create_app
from app.services.auth import create_admin

PDF = b"%PDF-1.4\n%test\n"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 16


@pytest.fixture
async def admin(client: AsyncClient, db_session: Any) -> dict[str, str]:
    _attempts.clear()
    _hits.clear()
    await create_admin(db_session, "owner@example.com", "correct-password")
    login = await client.post(
        "/api/v1/admin/auth/login",
        json={"email": "owner@example.com", "password": "correct-password"},
    )
    return {"Authorization": f"Bearer {login.json()['accessToken']}"}


@pytest.fixture
def upload_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path))
    get_settings.cache_clear()
    yield tmp_path
    get_settings.cache_clear()


def work_body(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "slug": "alpha",
        "title": "Alpha",
        "summary": "摘要",
        "metaDescription": "描述",
        "status": "published",
        "tagSlugs": ["web"],
    }
    body.update(overrides)
    return body


def post_body(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "slug": "first-post",
        "title": "第一篇",
        "summary": "摘要",
        "metaDescription": "描述",
        "bodyMd": "## 标题\n\n正文",
        "status": "draft",
        "tagSlugs": [],
    }
    body.update(overrides)
    return body


async def public_slugs(client: AsyncClient, kind: str) -> list[str]:
    response = await client.get(f"/api/v1/public/{kind}")
    assert response.status_code == 200
    return [item["slug"] for item in response.json()["items"]]


# ---------- 授权覆盖 ----------

OPEN_ADMIN_PATHS = {
    "/api/v1/admin/auth/login",
    "/api/v1/admin/auth/refresh",
    "/api/v1/admin/auth/logout",
}


HTTP_METHODS = {"get", "post", "put", "patch", "delete"}


async def test_every_admin_route_requires_a_token(client: AsyncClient) -> None:
    # 从 OpenAPI 的路径表枚举，新增的后台接口会被自动覆盖，不依赖框架内部的路由结构。
    paths = create_app().openapi()["paths"]
    checked = 0
    for template, item in paths.items():
        if not template.startswith("/api/v1/admin/") or template in OPEN_ADMIN_PATHS:
            continue
        path = re.sub(r"\{[^}]+\}", "1", template)
        for method in HTTP_METHODS & item.keys():
            response = await client.request(method.upper(), path)
            assert response.status_code == 401, f"{method.upper()} {template} 没有鉴权，返回 {response.status_code}"
            assert response.json()["code"] == "auth_required"
            checked += 1
    assert checked >= 20


async def test_public_routes_never_leak_into_the_admin_namespace() -> None:
    paths = create_app().openapi()["paths"]
    for template in paths:
        if "/admin/" in template:
            assert template.startswith("/api/v1/admin/")
        if template.startswith("/api/v1/public/"):
            assert "admin" not in template


# ---------- 作品 ----------


async def test_work_lifecycle_controls_public_visibility(client: AsyncClient, admin: dict[str, str]) -> None:
    created = await client.post("/api/v1/admin/works", json=work_body(), headers=admin)
    assert created.status_code == 200, created.text
    work = created.json()
    assert work["tags"][0]["slug"] == "web"
    assert work["publishedAt"] is not None
    assert "alpha" in await public_slugs(client, "works")

    duplicate = await client.post("/api/v1/admin/works", json=work_body(), headers=admin)
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "slug_taken"

    drafted = await client.put(
        f"/api/v1/admin/works/{work['id']}",
        json=work_body(status="draft", tagSlugs=["web", "api"]),
        headers=admin,
    )
    assert drafted.status_code == 200, drafted.text
    assert {tag["slug"] for tag in drafted.json()["tags"]} == {"web", "api"}
    assert "alpha" not in await public_slugs(client, "works")
    assert (await client.get("/api/v1/public/works/alpha")).status_code == 404

    republished = await client.put(f"/api/v1/admin/works/{work['id']}", json=work_body(), headers=admin)
    assert republished.status_code == 200
    assert "alpha" in await public_slugs(client, "works")

    assert (await client.delete(f"/api/v1/admin/works/{work['id']}", headers=admin)).status_code == 204
    assert (await client.get("/api/v1/public/works/alpha")).status_code == 404
    assert (await client.delete(f"/api/v1/admin/works/{work['id']}", headers=admin)).status_code == 404


async def test_publishing_requires_title_slug_and_meta_description(client: AsyncClient, admin: dict[str, str]) -> None:
    response = await client.post("/api/v1/admin/works", json=work_body(metaDescription=""), headers=admin)
    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"
    bad_slug = await client.post("/api/v1/admin/works", json=work_body(slug="Not A Slug"), headers=admin)
    assert bad_slug.status_code == 422
    draft = await client.post("/api/v1/admin/works", json=work_body(metaDescription="", status="draft"), headers=admin)
    assert draft.status_code == 200


async def test_tags_are_shared_between_works(client: AsyncClient, admin: dict[str, str]) -> None:
    await client.post("/api/v1/admin/works", json=work_body(slug="one"), headers=admin)
    await client.post("/api/v1/admin/works", json=work_body(slug="two"), headers=admin)
    tags = (await client.get("/api/v1/public/tags")).json()
    assert [tag["slug"] for tag in tags].count("web") == 1


# ---------- 文章 ----------


async def test_post_publish_and_schedule(client: AsyncClient, admin: dict[str, str]) -> None:
    created = await client.post("/api/v1/admin/posts", json=post_body(), headers=admin)
    assert created.status_code == 200, created.text
    post = created.json()
    assert "first-post" not in await public_slugs(client, "posts")

    published = await client.put(
        f"/api/v1/admin/posts/{post['id']}", json=post_body(status="published"), headers=admin
    )
    assert published.status_code == 200, published.text
    assert "first-post" in await public_slugs(client, "posts")

    future = (datetime.now(UTC) + timedelta(days=2)).isoformat()
    scheduled = await client.put(
        f"/api/v1/admin/posts/{post['id']}",
        json=post_body(status="published", publishedAt=future),
        headers=admin,
    )
    assert scheduled.status_code == 200
    assert "first-post" not in await public_slugs(client, "posts")
    assert (await client.get("/api/v1/public/posts/first-post")).status_code == 404

    assert (await client.delete(f"/api/v1/admin/posts/{post['id']}", headers=admin)).status_code == 204


async def test_post_with_category_and_tags(client: AsyncClient, admin: dict[str, str]) -> None:
    category = await client.post("/api/v1/admin/categories", json={"name": "笔记", "slug": "notes"}, headers=admin)
    assert category.status_code == 200, category.text
    duplicate = await client.post("/api/v1/admin/categories", json={"name": "笔记", "slug": "notes"}, headers=admin)
    assert duplicate.status_code == 409
    categories = (await client.get("/api/v1/admin/categories", headers=admin)).json()
    assert [item["slug"] for item in categories] == ["notes"]

    created = await client.post(
        "/api/v1/admin/posts",
        json=post_body(status="published", categoryId=category.json()["id"], tagSlugs=["web"]),
        headers=admin,
    )
    assert created.status_code == 200, created.text
    detail = (await client.get("/api/v1/public/posts/first-post")).json()
    assert detail["category"] == {"slug": "notes", "name": "笔记"}
    assert [tag["slug"] for tag in detail["tags"]] == ["web"]
    listed = (await client.get("/api/v1/public/posts")).json()["items"][0]
    assert listed["category"]["slug"] == "notes"
    assert listed["tags"][0]["slug"] == "web"


# ---------- 简历 ----------


async def test_resume_items_crud_and_public_view(client: AsyncClient, admin: dict[str, str]) -> None:
    skill = await client.post(
        "/api/v1/admin/skills", json={"name": "Python", "groupName": "后端", "featured": True}, headers=admin
    )
    assert skill.status_code == 200, skill.text
    await client.post(
        "/api/v1/admin/experiences",
        json={"company": "某公司", "title": "工程师", "startDate": "2022-01"},
        headers=admin,
    )
    profile = await client.put(
        "/api/v1/admin/profile",
        json={"name": "测试", "headline": "开发者", "bio": "", "location": "", "email": ""},
        headers=admin,
    )
    assert profile.status_code == 200

    resume = (await client.get("/api/v1/public/resume")).json()
    assert resume["profile"]["name"] == "测试"
    assert [item["name"] for item in resume["skills"]] == ["Python"]
    assert resume["experiences"][0]["company"] == "某公司"
    assert resume["pdf"] is None

    updated = await client.put(
        f"/api/v1/admin/skills/{skill.json()['id']}",
        json={"name": "Python", "groupName": "后端", "featured": False},
        headers=admin,
    )
    assert updated.status_code == 200
    assert (await client.delete(f"/api/v1/admin/skills/{skill.json()['id']}", headers=admin)).status_code in {200, 204}
    assert (await client.get("/api/v1/public/resume")).json()["skills"] == []


# ---------- 上传 ----------


async def test_upload_accepts_pdf_and_stores_under_a_random_name(
    upload_dir: Path, client: AsyncClient, admin: dict[str, str]
) -> None:
    response = await client.post(
        "/api/v1/admin/uploads", files={"file": ("../../evil.pdf", PDF, "application/pdf")}, headers=admin
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert re.fullmatch(r"/uploads/[0-9a-f]{32}\.pdf", body["url"])
    stored = upload_dir / body["url"].rsplit("/", 1)[1]
    assert stored.is_file()
    assert stored.parent == upload_dir
    assert not (upload_dir.parent / "evil.pdf").exists()


@pytest.mark.parametrize(
    ("name", "content", "content_type"),
    [
        ("fake.png", b"this is plain text, not an image", "image/png"),
        ("empty.pdf", b"", "application/pdf"),
        ("vector.svg", b"<svg xmlns='http://www.w3.org/2000/svg'></svg>", "image/svg+xml"),
        ("script.pdf", b"<script>alert(1)</script>", "application/pdf"),
    ],
)
async def test_upload_rejects_unsupported_or_spoofed_files(
    upload_dir: Path, client: AsyncClient, admin: dict[str, str], name: str, content: bytes, content_type: str
) -> None:
    response = await client.post(
        "/api/v1/admin/uploads", files={"file": (name, content, content_type)}, headers=admin
    )
    assert response.status_code == 422
    assert response.json()["code"] == "validation_error"
    assert list(upload_dir.iterdir()) == []


async def test_upload_rejects_oversized_images(upload_dir: Path, client: AsyncClient, admin: dict[str, str]) -> None:
    big = PNG + b"\x00" * (5 * 1024 * 1024)
    response = await client.post(
        "/api/v1/admin/uploads", files={"file": ("big.png", big, "image/png")}, headers=admin
    )
    assert response.status_code == 422
    assert list(upload_dir.iterdir()) == []


async def test_resume_file_must_be_a_pdf_and_can_be_made_current(
    upload_dir: Path, client: AsyncClient, admin: dict[str, str]
) -> None:
    del upload_dir
    image = await client.post(
        "/api/v1/admin/resume-files?label=x", files={"file": ("a.png", PNG, "image/png")}, headers=admin
    )
    assert image.status_code == 422
    created = await client.post(
        "/api/v1/admin/resume-files?label=2026", files={"file": ("cv.pdf", PDF, "application/pdf")}, headers=admin
    )
    assert created.status_code == 200, created.text
    file_id = created.json()["id"]
    assert (await client.post(f"/api/v1/admin/resume-files/{file_id}/current", headers=admin)).status_code == 200
    pdf = (await client.get("/api/v1/public/resume")).json()["pdf"]
    assert pdf["label"] == "2026"
    assert pdf["url"].endswith(".pdf")


# ---------- 询盘 ----------


async def test_inquiry_flow_and_honeypot(client: AsyncClient, admin: dict[str, str]) -> None:
    payload = {
        "name": "访客",
        "email": "visitor@example.com",
        "projectType": "website",
        "budget": "undetermined",
        "message": "你好",
    }
    assert (await client.post("/api/v1/public/inquiries", json=payload)).status_code == 201
    bot = await client.post("/api/v1/public/inquiries", json={**payload, "name": "bot", "website": "http://spam"})
    assert bot.status_code == 201

    items = (await client.get("/api/v1/admin/inquiries", headers=admin)).json()["items"]
    assert [item["name"] for item in items] == ["访客"]
    assert items[0]["status"] == "new"

    patched = await client.patch(
        f"/api/v1/admin/inquiries/{items[0]['id']}", json={"status": "following", "note": "已回复"}, headers=admin
    )
    assert patched.status_code == 200
    items = (await client.get("/api/v1/admin/inquiries", headers=admin)).json()["items"]
    assert items[0]["status"] == "following"
    assert items[0]["note"] == "已回复"


async def test_inquiry_is_rate_limited_per_client(client: AsyncClient, admin: dict[str, str]) -> None:
    del admin
    payload = {
        "name": "A",
        "email": "a@example.com",
        "projectType": "website",
        "budget": "undetermined",
        "message": "hi",
    }
    statuses = [(await client.post("/api/v1/public/inquiries", json=payload)).status_code for _ in range(6)]
    assert statuses == [201, 201, 201, 201, 201, 429]
