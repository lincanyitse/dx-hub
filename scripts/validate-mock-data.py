#!/usr/bin/env python3
"""校验 mock fixture 与 OpenAPI 契约一致。

用法（仓库根执行）：
    python scripts/validate-mock-data.py

依赖：pyyaml、jsonschema。
"""

import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
OPENAPI = ROOT / "contracts" / "openapi.yaml"
DATA = ROOT / "docs" / "design" / "mockups" / "data"

try:
    import yaml
except ImportError:
    sys.exit("缺少 pyyaml：pip install pyyaml jsonschema")

try:
    from jsonschema import Draft202012Validator
except ImportError:
    sys.exit("缺少 jsonschema：pip install pyyaml jsonschema")


FIXTURES = {
    "admin/works.list": "WorkList",
    "admin/work.1": "WorkDetail",
    "admin/posts.list": "PostList",
    "admin/post.1": "PostDetail",
    "admin/resumes.list": None,
    "admin/resume.1": "ResumeDetail",
    "admin/inquiries.list": "InquiryList",
    "admin/inquiry.1": "InquiryDetail",
    "admin/auth.me": "CurrentUser",
    "admin/auth.me.editor": "CurrentUser",
    "admin/auth.login": "LoginResponse",
    "admin/auth.login.editor": "LoginResponse",
    "admin/users.list": "UserList",
    "admin/user.1": "UserDetail",
    "admin/user.2": "UserDetail",
    "admin/roles.list": "RoleList",
    "admin/role.1": "RoleDetail",
    "admin/role.2": "RoleDetail",
    "admin/role.3": "RoleDetail",
    "admin/permissions.list": "PermissionList",
    "admin/menus.list": "MenuTree",
    "admin/dict-types.list": "DictTypeList",
    "admin/dict-items.list": "DictItemList",
    "admin/logs.list": "OperationLogList",
    "public/works.list": "WorkList",
    "public/work.self-serve-publisher": "PublicWorkDetail",
    "public/posts.list": "PostList",
    "public/post.why-astro": "PublicPostDetail",
    "public/resume": "PublicResume",
    "public/resume.en": "PublicResume",
    "shared/categories.list": None,
    "shared/tags.list": None,
}

ITEM_SCHEMAS = {
    "categories.list": "Category",
    "tags.list": "Tag",
    "resumes.list": "ResumeSummary",
}

PUBLIC_LISTS = ("public/works.list", "public/posts.list")

# 页面 -> 所需权限（全部满足），用于校验菜单可达性与权限映射自洽
PAGE_PERMS = {
    "dashboard.html": ["dashboard:read"],
    "works.html": ["work:read"],
    "blog.html": ["post:read"],
    "media.html": ["media:read"],
    "inquiries.html": ["inquiry:read"],
    "resume-list.html": ["resume:read"],
    "users.html": ["user:read"],
    "user-editor.html": ["user:manage", "role:read"],
    "roles.html": ["role:read"],
    "role-editor.html": ["role:read"],
    "menus.html": ["menu:read"],
    "dict-types.html": ["dict:read"],
    "dict-items.html": ["dict:read"],
    "logs.html": ["log:read"],
    "site.html": ["site:read"],
    "backup.html": ["backup:read"],
    "sysvars.html": ["sysvar:read"],
    "storage.html": ["storage:read"],
}


def main():
    with OPENAPI.open(encoding="utf-8") as f:
        doc = yaml.safe_load(f)
    schemas = doc["components"]["schemas"]
    errors = []

    for e in Draft202012Validator(doc).iter_errors(doc):
        errors.append(f"openapi: {e.message}")

    defs = json.loads(json.dumps(schemas))
    _rewrite_refs(defs)
    validators = {}

    def validate(value, schema_name, label):
        if schema_name not in schemas:
            errors.append(f"{label}: schema {schema_name} 不存在")
            return
        if schema_name not in validators:
            schema = json.loads(json.dumps(schemas[schema_name]))
            _rewrite_refs(schema)
            schema["$defs"] = defs
            validators[schema_name] = Draft202012Validator(schema)
        for e in validators[schema_name].iter_errors(value):
            loc = ".".join(str(p) for p in e.absolute_path) or "<root>"
            errors.append(f"{label}: {loc}: {e.message}")

    loaded = {}
    for name, schema_name in FIXTURES.items():
        path = DATA / (name + ".json")
        if not path.exists():
            errors.append(f"缺少 fixture: {path.relative_to(ROOT)}")
            continue
        value = json.loads(path.read_text(encoding="utf-8"))
        loaded[name] = value

        if schema_name is not None:
            validate(value, schema_name, name)
            continue

        item_schema = ITEM_SCHEMAS[name.split("/")[-1]]
        for i, item in enumerate(value.get("items", [])):
            validate(item, item_schema, f"{name}.items[{i}]")

        if "total" in value:
            if value["total"] < len(value["items"]):
                errors.append(f"{name}: total {value['total']} < items {len(value['items'])}")
            if value.get("size") and len(value["items"]) > value["size"]:
                errors.append(f"{name}: items 超过 size")

    for name in PUBLIC_LISTS:
        for item in loaded.get(name, {}).get("items", []):
            if item.get("status") != "published":
                errors.append(f"{name}: 公开列表包含非 published 的 {item['slug']}")

    def titles(prefix, kind):
        return {i["slug"]: i["title"] for i in loaded.get(f"{prefix}/{kind}.list", {}).get("items", [])}

    for kind in ("works", "posts"):
        admin = titles("admin", kind)
        for slug, title in titles("public", kind).items():
            if slug in admin and admin[slug] != title:
                errors.append(f"{kind}/{slug}: admin 标题与 public 不一致")

    # ---- 权限码与接口声明 ----
    perm_codes = {p["code"] for p in loaded.get("admin/permissions.list", {}).get("items", [])}
    expected_perms = schemas["PermissionCode"]["enum"]
    if perm_codes != set(expected_perms):
        errors.append("permissions.list 与 PermissionCode 枚举不一致")

    log_actions = set(schemas["LogAction"]["enum"])
    for op in _operations(doc):
        op_id = op.get("operationId", "?")
        path = op["__path"]
        perms = op.get("x-required-permissions")
        if path.startswith("/api/admin/") and not path.startswith("/api/admin/auth/"):
            if perms is None:
                errors.append(f"{op_id}: /api/admin 接口缺少 x-required-permissions")
            else:
                for code in perms:
                    if code not in perm_codes:
                        errors.append(f"{op_id}: 未知权限码 {code}")
        for cond in op.get("x-conditional-permissions", []) or []:
            for code in cond.get("permissions", []):
                if code not in perm_codes:
                    errors.append(f"{op_id}: 条件权限码未知 {code}")

    # ---- 角色权限 ----
    all_codes = set(expected_perms)
    admin_role = loaded.get("admin/role.1", {})
    if set(admin_role.get("permission_codes", [])) != all_codes:
        errors.append("admin 角色权限应为全部权限码")
    editor_role = loaded.get("admin/role.2", {})
    editor_codes = set(editor_role.get("permission_codes", []))
    if len(editor_codes) != 14:
        errors.append(f"editor 角色应有 14 条权限，实际 {len(editor_codes)}")
    if any(c.startswith(("user:", "role:", "menu:", "dict:", "log:")) for c in editor_codes):
        errors.append("editor 角色不应包含 system 组权限")

    # ---- 菜单 ----
    menu_codes = []

    def walk(nodes, depth=0):
        for n in nodes:
            menu_codes.append(n["code"])
            if n.get("permission_code") and n["permission_code"] not in perm_codes:
                errors.append(f"menu {n['code']}: 未知权限码 {n['permission_code']}")
            if n.get("path") and n["path"] not in PAGE_PERMS and n["path"] not in ("work-editor.html", "post-editor.html", "inquiry-detail.html", "resume-editor.html", "user-editor.html"):
                errors.append(f"menu {n['code']}: 未知页面 {n['path']}")
            walk(n.get("children", []), depth + 1)

    walk(loaded.get("admin/menus.list", {}).get("items", []))
    if len(menu_codes) != len(set(menu_codes)):
        errors.append("菜单 code 重复")

    # ---- 日志动作 ----
    for log in loaded.get("admin/logs.list", {}).get("items", []):
        if log["action"] not in log_actions:
            errors.append(f"log {log['id']}: 未知动作 {log['action']}")

    # ---- 字典默认项唯一 ----
    by_type = {}
    for item in loaded.get("admin/dict-items.list", {}).get("items", []):
        if item["is_default"]:
            by_type[item["type_id"]] = by_type.get(item["type_id"], 0) + 1
    for tid, count in by_type.items():
        if count > 1:
            errors.append(f"dict type {tid}: 存在多个默认项")

    if errors:
        print("FAIL: mock data validation failed")
        for e in errors:
            print("  -", e)
        return 1

    print(f"OK: {len(loaded)} fixtures match the OpenAPI contract.")
    return 0


def _operations(doc):
    for path, item in doc.get("paths", {}).items():
        for method in ("get", "post", "put", "patch", "delete"):
            op = item.get(method)
            if op:
                yield {**op, "__path": path}


def _rewrite_refs(node):
    if isinstance(node, dict):
        ref = node.get("$ref")
        if isinstance(ref, str) and ref.startswith("#/components/schemas/"):
            node["$ref"] = ref.replace("#/components/schemas/", "#/$defs/")
        for v in node.values():
            _rewrite_refs(v)
    elif isinstance(node, list):
        for v in node:
            _rewrite_refs(v)


if __name__ == "__main__":
    sys.exit(main())
