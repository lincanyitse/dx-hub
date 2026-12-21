"""备份导出与导入恢复。"""

from __future__ import annotations

import copy
from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Inquiry, InquiryNote, OperationLog, Post, PostTag, Resume, Work, WorkTag
from tests.conftest import auth, login


async def _export(client: AsyncClient) -> dict:
    headers = auth(await login(client))
    res = await client.get("/api/admin/backup", headers=headers)
    assert res.status_code == 200, res.text
    assert "attachment" in res.headers.get("content-disposition", "")
    return res.json()


async def test_export_contains_content_and_config_without_accounts(client: AsyncClient) -> None:
    body = await _export(client)
    assert body["format"] == "dxhub-backup"
    assert body["version"] == 1
    data = body["data"]
    assert len(data["works"]) == 4
    assert len(data["posts"]) == 5
    assert len(data["resumes"]) == 3
    assert len(data["categories"]) == 3
    assert len(data["roles"]) >= 3
    assert len(data["menus"]) >= 20
    assert "admin_users" not in data
    assert "operation_logs" not in data
    assert "password_hash" not in str(body)
    assert any(m["code"] == "backup" for m in data["menus"])
    assert any(m["code"] == "sysvars" for m in data["menus"])
    assert len(data["system_variables"]) >= 20
    assert any(v["code"] == "site.name" for v in data["system_variables"])


async def test_export_requires_backup_permission(client: AsyncClient) -> None:
    editor = auth(await login(client, "editor@example.com"))
    assert (await client.get("/api/admin/backup", headers=editor)).status_code == 403
    exported = await _export(client)
    assert (await client.post("/api/admin/backup/restore", headers=editor, json=exported)).status_code == 403
    assert (await client.post("/api/admin/backup/restore", json=exported)).status_code == 401


async def test_restore_merges_by_slug_and_preserves_times(client: AsyncClient, db_session: AsyncSession) -> None:
    backup = await _export(client)
    headers = auth(await login(client))
    future = (datetime.now(UTC) + timedelta(days=30)).replace(microsecond=0)

    edited = copy.deepcopy(backup)
    sysvar = next(v for v in edited["data"]["system_variables"] if v["code"] == "site.name")
    sysvar["value"] = "备份站点名"
    edited["data"]["system_variables"].append(
        {"code": "custom.from_backup", "name": "备份新增变量", "value": "hello", "group_code": "custom"}
    )
    work = next(w for w in edited["data"]["works"] if w["slug"] == "self-serve-publisher")
    work["title"] = "备份里改过的标题"
    post = next(p for p in edited["data"]["posts"] if p["slug"] == "why-astro")
    post["published_at"] = future.isoformat().replace("+00:00", "Z")
    post["status"] = "published"

    res = await client.post("/api/admin/backup/restore", headers=headers, json=edited)
    assert res.status_code == 200, res.text
    result = res.json()
    assert result["updated"]["works"] >= 1
    assert result["updated"]["posts"] >= 1
    assert result["created"]["works"] == 0

    # 标题更新、发布时间精确保留。
    public_vars = {v["code"]: v["value"] for v in (await client.get("/api/public/system-vars")).json()["items"]}
    assert public_vars["site.name"] == "备份站点名"
    assert public_vars["custom.from_backup"] == "hello"
    row = (await db_session.execute(select(Work).where(Work.slug == "self-serve-publisher"))).scalar_one()
    assert row.title == "备份里改过的标题"
    post_row = (await db_session.execute(select(Post).where(Post.slug == "why-astro"))).scalar_one()
    assert post_row.published_at == future
    # 定时发布在公开站仍不可见。
    public = await client.get("/api/public/posts", params={"size": 100})
    assert "why-astro" not in [p["slug"] for p in public.json()["items"]]

    # 幂等：再次导入没有新建。
    again = await client.post("/api/admin/backup/restore", headers=headers, json=edited)
    assert again.status_code == 200
    assert all(v == 0 for v in again.json()["created"].values())

    # 再次导入未修改的备份，不应把已有记录的 updated_at 刷新为导入时刻。
    before = {p.slug: p.updated_at for p in (await db_session.execute(select(Post).where(Post.slug != "why-astro"))).scalars()}
    unchanged = await client.post("/api/admin/backup/restore", headers=headers, json=backup)
    assert unchanged.status_code == 200, unchanged.text
    after = {p.slug: p.updated_at for p in (await db_session.execute(select(Post).where(Post.slug != "why-astro"))).scalars()}
    assert after == before

    # 备份里没有的现有数据保留。
    created = await client.post("/api/admin/works", headers=headers, json={"title": "线上新增", "slug": "online-only", "status": "draft"})
    assert created.status_code == 201
    third = await client.post("/api/admin/backup/restore", headers=headers, json=edited)
    assert third.status_code == 200
    kept = (await db_session.execute(select(Work).where(Work.slug == "online-only"))).scalar_one_or_none()
    assert kept is not None
    assert kept.title == "线上新增"

    # 备份里包含的现有数据（未被修改的）保持原值。
    original = next(w for w in backup["data"]["works"] if w["slug"] == "astro-theme-plugin")
    row = (await db_session.execute(select(Work).where(Work.slug == "astro-theme-plugin"))).scalar_one()
    assert row.title == original["title"]
    assert row.published_at is not None and original["published_at"] is not None


async def test_restore_logs_action(client: AsyncClient, db_session: AsyncSession) -> None:
    backup = await _export(client)
    headers = auth(await login(client))
    # 清空会话身份映射，模拟已有作品/文章的 tags 未预加载的真实运行态，防止异步懒加载 MissingGreenlet 回归。
    db_session.expunge_all()
    res = await client.post("/api/admin/backup/restore", headers=headers, json=backup)
    assert res.status_code == 200
    log = (
        await db_session.execute(
            select(OperationLog).where(OperationLog.action == "backup.restore").order_by(OperationLog.id.desc()).limit(1)
        )
    ).scalar_one()
    assert "导入备份" in log.summary


async def test_restore_into_empty_content_with_tags_and_inquiry_notes(client: AsyncClient, db_session: AsyncSession) -> None:
    backup = await _export(client)
    tag_slugs = [t["slug"] for t in backup["data"]["tags"]]
    work = backup["data"]["works"][0]
    work["tags"] = [tag_slugs[0], tag_slugs[1]]
    post = backup["data"]["posts"][0]
    post["tags"] = [tag_slugs[1]]
    backup["data"]["inquiries"] = [
        {
            "name": "备份访客",
            "email": "backup-visitor@example.com",
            "project_type": "consulting",
            "budget": "待定",
            "message": "想咨询合作",
            "status": "new",
            "notes": [{"body": "首次跟进记录"}],
        }
    ]

    for table in (WorkTag, PostTag, InquiryNote, Inquiry, Post, Work):
        await db_session.execute(delete(table))
    await db_session.flush()

    headers = auth(await login(client))
    db_session.expunge_all()
    res = await client.post("/api/admin/backup/restore", headers=headers, json=backup)
    assert res.status_code == 200, res.text
    assert res.json()["created"]["works"] == len(backup["data"]["works"])
    assert res.json()["created"]["posts"] == len(backup["data"]["posts"])
    assert res.json()["created"]["inquiries"] == 1

    db_session.expunge_all()
    work_row = (await db_session.execute(select(Work).where(Work.slug == work["slug"]))).scalar_one()
    assert sorted(t.slug for t in work_row.tags) == sorted(work["tags"])
    post_row = (await db_session.execute(select(Post).where(Post.slug == post["slug"]))).scalar_one()
    assert [t.slug for t in post_row.tags] == post["tags"]
    assert (await db_session.execute(select(InquiryNote.body))).scalars().all() == ["首次跟进记录"]

    # 再次导入缩减标签，验证旧关联被替换而非累加。
    work["tags"] = [tag_slugs[2]]
    res2 = await client.post("/api/admin/backup/restore", headers=headers, json=backup)
    assert res2.status_code == 200, res2.text
    db_session.expunge_all()
    work_row = (await db_session.execute(select(Work).where(Work.slug == work["slug"]))).scalar_one()
    assert [t.slug for t in work_row.tags] == [tag_slugs[2]]


async def test_restore_switches_default_resume(client: AsyncClient, db_session: AsyncSession) -> None:
    backup = await _export(client)
    headers = auth(await login(client))
    for resume in backup["data"]["resumes"]:
        resume["is_default"] = resume["slug"] == "english"
    before = {r.slug: r.is_default for r in (await db_session.execute(select(Resume))).scalars()}
    assert before.get("main") is True
    res = await client.post("/api/admin/backup/restore", headers=headers, json=backup)
    assert res.status_code == 200, res.text
    after = {r.slug: r.is_default for r in (await db_session.execute(select(Resume))).scalars()}
    assert after["english"] is True
    assert after["main"] is False


async def test_restore_validation_errors(client: AsyncClient) -> None:
    backup = await _export(client)
    headers = auth(await login(client))

    bad_format = copy.deepcopy(backup)
    bad_format["format"] = "other"
    assert (await client.post("/api/admin/backup/restore", headers=headers, json=bad_format)).status_code == 422

    bad_version = copy.deepcopy(backup)
    bad_version["version"] = 99
    assert (await client.post("/api/admin/backup/restore", headers=headers, json=bad_version)).status_code == 422

    two_defaults = copy.deepcopy(backup)
    for resume in two_defaults["data"]["resumes"]:
        resume["is_default"] = True
        break
    if len(two_defaults["data"]["resumes"]) >= 2:
        two_defaults["data"]["resumes"][1]["is_default"] = True
    assert (await client.post("/api/admin/backup/restore", headers=headers, json=two_defaults)).status_code == 422

    bad_category = copy.deepcopy(backup)
    bad_category["data"]["posts"][0]["category"] = "does-not-exist"
    res = await client.post("/api/admin/backup/restore", headers=headers, json=bad_category)
    assert res.status_code == 422

    bad_media = copy.deepcopy(backup)
    bad_media["data"]["media"] = [{"stored_name": "../evil", "original_name": "x", "mime_type": "image/png", "size_bytes": 1}]
    assert (await client.post("/api/admin/backup/restore", headers=headers, json=bad_media)).status_code == 422

    active_media = copy.deepcopy(backup)
    active_media["data"]["media"] = [
        {
            "stored_name": "evil.html",
            "original_name": "evil.html",
            "mime_type": "text/html",
            "size_bytes": 10,
            "content_base64": "PHNjcmlwdD4=",
        }
    ]
    assert (await client.post("/api/admin/backup/restore", headers=headers, json=active_media)).status_code == 422


async def test_restore_with_media_file(client: AsyncClient, tmp_path, monkeypatch) -> None:
    from app.core.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path))
    backup = await _export(client)
    backup["data"]["media"] = [
        {
            "stored_name": "abc123.png",
            "original_name": "cover.png",
            "mime_type": "image/png",
            "size_bytes": 3,
            "content_base64": "iVBORw==",
        }
    ]
    headers = auth(await login(client))
    res = await client.post("/api/admin/backup/restore", headers=headers, json=backup)
    assert res.status_code == 200, res.text
    assert (tmp_path / "abc123.png").is_file()
    assert res.json()["created"]["media"] == 1
