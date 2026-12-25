from __future__ import annotations

from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import select

from tests.conftest import auth, login


async def test_public_hides_drafts_and_scheduled(client: AsyncClient) -> None:
    works = await client.get("/api/public/works")
    assert works.status_code == 200
    slugs = [w["slug"] for w in works.json()["items"]]
    assert "inquiry-workflow" not in slugs
    assert len(slugs) == 3

    posts = await client.get("/api/public/posts")
    assert [p["slug"] for p in posts.json()["items"]] == ["why-astro", "api-contract-habits", "freelance-year-one", "unocss-tokens"]


async def test_public_work_neighbors(client: AsyncClient) -> None:
    detail = await client.get("/api/public/works/self-serve-publisher")
    assert detail.status_code == 200
    body = detail.json()
    assert body["prev"] is None
    assert body["next"]["slug"] == "design-system-sketcher"

    tail = (await client.get("/api/public/works/astro-theme-plugin")).json()
    assert tail["next"] is None
    assert tail["prev"]["slug"] == "design-system-sketcher"


async def test_public_post_neighbors(client: AsyncClient) -> None:
    # 阅读正序：最新一篇 why-astro 左侧上一篇为 api-contract-habits，右侧无下一篇。
    body = (await client.get("/api/public/posts/why-astro")).json()
    assert body["prev"]["slug"] == "api-contract-habits"
    assert body["next"] is None

    oldest = (await client.get("/api/public/posts/unocss-tokens")).json()
    assert oldest["prev"] is None
    assert oldest["next"]["slug"] == "freelance-year-one"


async def test_public_resume_default_and_alt(client: AsyncClient) -> None:
    default = await client.get("/api/public/resume")
    assert default.status_code == 200
    assert default.json()["slug"] == "main"
    assert default.json()["is_site_default"] is True

    alt = await client.get("/api/public/resumes/english")
    assert alt.status_code == 200
    assert alt.json()["is_site_default"] is False
    assert (await client.get("/api/public/resumes/nope")).status_code == 404


async def test_public_inquiry_validation(client: AsyncClient) -> None:
    created = await client.post(
        "/api/public/inquiries",
        json={"name": "测试", "email": "test@example.com", "project_type": "内容站 / 博客", "budget": "2 万以内", "message": "想做一个站"},
    )
    assert created.status_code == 201
    assert created.json()["id"] > 0

    bad = await client.post(
        "/api/public/inquiries",
        json={"name": "", "email": "x", "project_type": "a", "budget": "b", "message": "c"},
    )
    assert bad.status_code == 422
    assert isinstance(bad.json()["detail"], list)


async def test_work_crud_and_slug_conflict(client: AsyncClient) -> None:
    token = await login(client)
    created = await client.post(
        "/api/admin/works",
        headers=auth(token),
        json={"title": "新作品", "slug": "new-work", "status": "published", "tag_ids": [1]},
    )
    assert created.status_code == 201
    work = created.json()
    assert work["status"] == "published"
    assert work["published_at"] is not None
    assert work["tags"][0]["slug"] == "web-app"

    duplicate = await client.post("/api/admin/works", headers=auth(token), json={"title": "又一", "slug": "new-work"})
    assert duplicate.status_code == 409

    updated = await client.patch(f"/api/admin/works/{work['id']}", headers=auth(token), json={"title": "改名"})
    assert updated.status_code == 200
    assert updated.json()["title"] == "改名"

    deleted = await client.delete(f"/api/admin/works/{work['id']}", headers=auth(token))
    assert deleted.status_code == 204


async def test_post_publish_permission_condition(client: AsyncClient) -> None:
    admin = await login(client)
    created = await client.post(
        "/api/admin/posts",
        headers=auth(admin),
        json={"title": "定时", "slug": "scheduled-post", "category_id": 1, "status": "draft"},
    )
    assert created.status_code == 201
    post_id = created.json()["id"]

    editor = await login(client, "editor@example.com")
    # 编辑器总是发送 status；有 post:publish 所以允许。
    published = await client.patch(
        f"/api/admin/posts/{post_id}",
        headers=auth(editor),
        json={"status": "published", "published_at": (datetime.now(UTC) + timedelta(days=1)).isoformat()},
    )
    assert published.status_code == 200

    scheduled = await client.get("/api/admin/posts?status=scheduled", headers=auth(editor))
    assert [p["slug"] for p in scheduled.json()["items"]] == ["scheduled-post"]

    public_visible = await client.get("/api/public/posts")
    assert "scheduled-post" not in [p["slug"] for p in public_visible.json()["items"]]


async def test_publish_requires_category(client: AsyncClient) -> None:
    admin = await login(client)
    response = await client.post(
        "/api/admin/posts",
        headers=auth(admin),
        json={"title": "无分类", "slug": "no-category", "status": "published"},
    )
    assert response.status_code == 422


async def test_resume_default_rules(client: AsyncClient) -> None:
    admin = await login(client)
    listed = (await client.get("/api/admin/resumes", headers=auth(admin))).json()["items"]
    assert listed[0]["is_default"] is True
    assert {r["slug"] for r in listed} == {"main", "english", "concise"}

    alt_id = next(r["id"] for r in listed if r["slug"] == "english")
    switched = await client.post(f"/api/admin/resumes/{alt_id}/default", headers=auth(admin))
    assert switched.status_code == 200
    assert switched.json()["is_default"] is True

    main_id = next(r["id"] for r in listed if r["slug"] == "main")
    default_now = next(r["id"] for r in (await client.get("/api/admin/resumes", headers=auth(admin))).json()["items"] if r["is_default"])
    deleted = await client.delete(f"/api/admin/resumes/{default_now}", headers=auth(admin))
    assert deleted.status_code == 409
    assert main_id != default_now


async def test_inquiry_counts_and_notes(client: AsyncClient) -> None:
    admin = await login(client)
    page = (await client.get("/api/admin/inquiries", headers=auth(admin))).json()
    assert page["counts"]["all"] == 4
    assert page["counts"]["new"] == 1
    assert "message" not in page["items"][0]

    inquiry_id = page["items"][0]["id"]
    note = await client.post(f"/api/admin/inquiries/{inquiry_id}/notes", headers=auth(admin), json={"body": "已电话沟通"})
    assert note.status_code == 201

    updated = await client.patch(f"/api/admin/inquiries/{inquiry_id}", headers=auth(admin), json={"status": "won"})
    assert updated.json()["status"] == "won"
    assert any(n["body"] == "已电话沟通" for n in updated.json()["notes"])


async def test_navigation_filters_and_menu_crud(client: AsyncClient) -> None:
    editor = await login(client, "editor@example.com")
    navigation = (await client.get("/api/admin/navigation", headers=auth(editor))).json()
    top_level = [n["code"] for n in navigation["items"]]
    assert "system" not in top_level
    assert "content" in top_level
    assert "workbench" in top_level

    admin = await login(client)
    menus = (await client.get("/api/admin/menus", headers=auth(admin))).json()["items"]
    system = next(n for n in menus if n["code"] == "system")
    assert system["menu_type"] == "module"
    assert all(c["menu_type"] == "group" for c in system["children"])
    assert any("users" in [sc["code"] for sc in g["children"]] for g in system["children"])

    grp_config = _find_node(menus, "grp-config")
    assert grp_config is not None
    created = await client.post(
        "/api/admin/menus",
        headers=auth(admin),
        json={"code": "reports", "menu_type": "service", "label": "报表", "path": "reports.html", "parent_id": grp_config["id"]},
    )
    assert created.status_code == 201
    menu_id = created.json()["id"]

    bad_parent = await client.patch(f"/api/admin/menus/{menu_id}", headers=auth(admin), json={"parent_id": menu_id})
    assert bad_parent.status_code == 409

    children_present = await client.delete(f"/api/admin/menus/{system['id']}", headers=auth(admin))
    assert children_present.status_code == 409

    assert (await client.delete(f"/api/admin/menus/{menu_id}", headers=auth(admin))).status_code == 204


def _find_node(nodes: list[dict], code: str) -> dict | None:
    for node in nodes:
        if node["code"] == code:
            return node
        hit = _find_node(node.get("children") or [], code)
        if hit is not None:
            return hit
    return None


async def test_navigation_includes_filtered_button_nodes(client: AsyncClient) -> None:
    admin = await login(client)
    admin_nav = (await client.get("/api/admin/navigation", headers=auth(admin))).json()["items"]
    blog = _find_node(admin_nav, "blog")
    assert blog is not None
    button_codes = [c["code"] for c in blog["children"] if c["menu_type"] == "button"]
    assert {"blog-create", "blog-publish", "blog-import", "blog-save", "blog-retract", "blog-preview"} <= set(button_codes)
    assert _find_node(admin_nav, "site-rebuild") is not None

    editor = await login(client, "editor@example.com")
    editor_nav = (await client.get("/api/admin/navigation", headers=auth(editor))).json()["items"]
    editor_blog = _find_node(editor_nav, "blog")
    # editor 有 post:write 与 post:publish，博客按钮都可见。
    assert {"blog-create", "blog-publish"} <= {c["code"] for c in editor_blog["children"]}
    # editor 没有 system 目录，因此没有 site-rebuild / users-create。
    assert _find_node(editor_nav, "site-rebuild") is None
    assert _find_node(editor_nav, "users-create") is None

    menus = (await client.get("/api/admin/menus", headers=auth(admin))).json()["items"]
    assert _find_node(menus, "blog-create") is not None
    assert _find_node(menus, "site-settings") is not None


async def test_navigation_hides_hidden_or_repurposed_button(client: AsyncClient) -> None:
    admin = await login(client)
    menus = (await client.get("/api/admin/menus", headers=auth(admin))).json()["items"]
    blog_create = _find_node(menus, "blog-create")
    assert blog_create is not None

    patched = await client.patch(f"/api/admin/menus/{blog_create['id']}", headers=auth(admin), json={"hidden": True})
    assert patched.status_code == 200, patched.text
    try:
        nav = (await client.get("/api/admin/navigation", headers=auth(admin))).json()["items"]
        assert _find_node(nav, "blog-create") is None
        # 菜单树仍返回隐藏按钮，供管理页编辑。
        admin_menus = (await client.get("/api/admin/menus", headers=auth(admin))).json()["items"]
        assert _find_node(admin_menus, "blog-create") is not None
    finally:
        await client.patch(f"/api/admin/menus/{blog_create['id']}", headers=auth(admin), json={"hidden": False})

    # 把按钮权限改成 editor 没有的 user:manage，editor 的导航里就看不到它。
    await client.patch(f"/api/admin/menus/{blog_create['id']}", headers=auth(admin), json={"permission_code": "user:manage"})
    try:
        editor = await login(client, "editor@example.com")
        editor_nav = (await client.get("/api/admin/navigation", headers=auth(editor))).json()["items"]
        assert _find_node(editor_nav, "blog-create") is None
        admin_nav = (await client.get("/api/admin/navigation", headers=auth(admin))).json()["items"]
        assert _find_node(admin_nav, "blog-create") is not None
    finally:
        await client.patch(f"/api/admin/menus/{blog_create['id']}", headers=auth(admin), json={"permission_code": "post:write"})


async def test_dict_default_uniqueness(client: AsyncClient) -> None:
    admin = await login(client)
    types = (await client.get("/api/admin/dict-types", headers=auth(admin))).json()["items"]
    project_type = next(t for t in types if t["code"] == "inquiry_project_type")
    items = (await client.get(f"/api/admin/dict-types/{project_type['id']}/items", headers=auth(admin))).json()["items"]
    target = next(i for i in items if i["value"] == "admin-console")

    updated = await client.patch(
        f"/api/admin/dict-types/{project_type['id']}/items/{target['id']}",
        headers=auth(admin),
        json={"value": target["value"], "label": target["label"], "is_default": True},
    )
    assert updated.status_code == 200
    defaults = [
        i
        for i in (await client.get(f"/api/admin/dict-types/{project_type['id']}/items", headers=auth(admin))).json()["items"]
        if i["is_default"]
    ]
    assert len(defaults) == 1
    assert defaults[0]["value"] == "admin-console"

    duplicate = await client.post(
        f"/api/admin/dict-types/{project_type['id']}/items",
        headers=auth(admin),
        json={"value": "admin-console", "label": "重复"},
    )
    assert duplicate.status_code == 409


async def test_operation_logs_recorded(client: AsyncClient) -> None:
    admin = await login(client)
    await client.post("/api/admin/works", headers=auth(admin), json={"title": "日志作品", "slug": "log-work"})
    logs = (await client.get("/api/admin/logs", headers=auth(admin))).json()
    actions = [item["action"] for item in logs["items"]]
    assert "auth.login" in actions
    assert "work.create" in actions


async def test_error_bodies_match_contract_shape(client: AsyncClient) -> None:
    """契约声明 {detail: string}；401/403/404 的运行时响应必须一致。"""
    assert (await client.get("/api/admin/works")).json() == {"detail": "需要登录"}

    editor = await login(client, "editor@example.com")
    forbidden = await client.get("/api/admin/users", headers=auth(editor))
    assert forbidden.status_code == 403
    assert forbidden.json()["detail"].startswith("缺少权限：")

    missing = await client.get("/api/public/works/not-a-real-slug")
    assert missing.status_code == 404
    assert missing.json() == {"detail": "作品不存在"}

    invalid = await client.post("/api/admin/works", headers=auth(await login(client)), json={"title": "", "slug": "x"})
    assert invalid.status_code == 422
    assert isinstance(invalid.json()["detail"], list)


async def test_inquiry_notification_respects_smtp_config(client: AsyncClient, monkeypatch) -> None:
    import threading

    from app.core.config import get_settings
    from app.services import notify

    sent: list[tuple[object, object, object, object]] = []
    send_threads: list[int] = []
    main_thread = threading.get_ident()

    def fake_send(settings, message) -> None:  # noqa: ANN001
        send_threads.append(threading.get_ident())
        sent.append((message["To"], message["Subject"], message["Reply-To"], message.get_payload()))

    monkeypatch.setattr(notify, "_send", fake_send)

    payload = {"name": "通知", "email": "notify@example.com", "project_type": "内容站 / 博客", "budget": "2 万以内", "message": "测试通知"}
    res1 = await client.post("/api/public/inquiries", json=payload)
    assert res1.status_code == 201
    assert sent == []  # 未配置 SMTP 时静默跳过

    settings = get_settings()
    monkeypatch.setattr(settings, "smtp_host", "smtp.example.com")
    monkeypatch.setattr(settings, "smtp_from", "dx-hub <no-reply@example.com>")
    res2 = await client.post("/api/public/inquiries", json=payload)
    assert res2.status_code == 201
    assert [to for to, _, _, _ in sent] == [settings.owner_email]
    assert "新询盘" in str(sent[0][1])
    assert sent[0][2] == "notify@example.com"
    assert "测试通知" in str(sent[0][3])
    assert send_threads and all(tid != main_thread for tid in send_threads)


async def test_media_upload_and_delete(client: AsyncClient, db_session, tmp_path, monkeypatch) -> None:
    from app.core.config import get_settings
    from app.core.security import hash_password
    from app.db.models import AdminUser, Role

    settings = get_settings()
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path))

    viewer_role = (await db_session.execute(select(Role).where(Role.code == "viewer"))).scalar_one()
    db_session.add(
        AdminUser(email="viewer@example.com", display_name="只读", password_hash=hash_password("dxhub-dev-2026"), roles=[viewer_role])
    )
    await db_session.flush()

    viewer = await login(client, "viewer@example.com")
    assert (await client.get("/api/admin/media", headers=auth(viewer))).status_code == 403
    denied = await client.post(
        "/api/admin/media",
        headers=auth(viewer),
        files={"file": ("a.png", b"\x89PNG", "image/png")},
    )
    assert denied.status_code == 403  # viewer 没有 media:read / media:write

    editor = auth(await login(client, "editor@example.com"))
    assert (await client.get("/api/admin/media", headers=editor)).status_code == 200
    editor_upload = await client.post(
        "/api/admin/media",
        headers=editor,
        files={"file": ("editor.png", b"\x89PNG", "image/png")},
    )
    assert editor_upload.status_code == 201, editor_upload.text

    admin = await login(client)
    uploaded = await client.post(
        "/api/admin/media",
        headers=auth(admin),
        files={"file": ("cover.png", b"\x89PNG\r\n", "image/png")},
    )
    assert uploaded.status_code == 201, uploaded.text
    asset = uploaded.json()
    assert asset["mime_type"] == "image/png"
    assert asset["url"].endswith(f"/uploads/{asset['url'].rsplit('/', 1)[-1]}")
    assert len(list(tmp_path.iterdir())) == 2

    rejected = await client.post(
        "/api/admin/media",
        headers=auth(admin),
        files={"file": ("a.txt", b"hello", "text/plain")},
    )
    assert rejected.status_code == 422

    deleted = await client.delete(f"/api/admin/media/{asset['id']}", headers=auth(admin))
    assert deleted.status_code == 204
    assert len(list(tmp_path.iterdir())) == 1
    assert (await client.delete(f"/api/admin/media/{asset['id']}", headers=auth(admin))).status_code == 404


async def test_dashboard_summary(client: AsyncClient) -> None:
    admin = await login(client)
    summary = (await client.get("/api/admin/dashboard", headers=auth(admin))).json()
    assert summary["counts"] == {"works": 4, "posts": 5, "resumes": 3, "inquiries": 4}
    assert len(summary["recent_inquiries"]) == 4
    assert summary["recent_logs"]

    editor = await login(client, "editor@example.com")
    assert (await client.get("/api/admin/dashboard", headers=auth(editor))).status_code == 200
