#!/usr/bin/env python3
"""校验 mock fixture 与 OpenAPI 契约一致。

用法：
    python scripts/validate-mock-data.py

依赖：pyyaml、jsonschema（未安装时先 pip install）。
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


# fixture 路径 -> OpenAPI schema 名；None 表示 {"items": [...]} 包装，
# 由 ITEM_SCHEMAS 决定逐项校验的 schema。
FIXTURES = {
    "admin/works.list": "WorkList",
    "admin/work.1": "WorkDetail",
    "admin/posts.list": "PostList",
    "admin/post.1": "PostDetail",
    "admin/resumes.list": None,
    "admin/resume.1": "ResumeDetail",
    "admin/inquiries.list": "InquiryList",
    "admin/inquiry.1": "InquiryDetail",
    "admin/auth.me": "AdminUser",
    "admin/auth.login": "LoginResponse",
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

# 公开接口不得返回草稿
PUBLIC_LISTS = ("public/works.list", "public/posts.list")


def main():
    with OPENAPI.open(encoding="utf-8") as f:
        doc = yaml.safe_load(f)

    errors = []
    for e in Draft202012Validator(doc).iter_errors(doc):
        errors.append(f"openapi: {e.message}")

    defs = json.loads(json.dumps(doc["components"]["schemas"]))
    _rewrite_refs(defs)

    def build_validator(schema_name, label):
        if schema_name not in doc["components"]["schemas"]:
            errors.append(f"{label}: schema {schema_name} 不存在")
            return None
        schema = json.loads(json.dumps(doc["components"]["schemas"][schema_name]))
        _rewrite_refs(schema)
        # 全部 schema 挂到 $defs 上，#/$defs/... 可自解析。
        schema["$defs"] = defs
        return Draft202012Validator(schema)

    validators = {}

    def validate(value, schema_name, label):
        if schema_name not in validators:
            validators[schema_name] = build_validator(schema_name, label)
        v = validators[schema_name]
        if v is None:
            return
        for e in v.iter_errors(value):
            loc = ".".join(str(p) for p in e.absolute_path) or "<root>"
            errors.append(f"{label}: {loc}: {e.message}")

    checked = 0
    loaded = {}
    for name, schema_name in FIXTURES.items():
        path = DATA / (name + ".json")
        if not path.exists():
            errors.append(f"缺少 fixture: {path.relative_to(ROOT)}")
            continue
        value = json.loads(path.read_text(encoding="utf-8"))
        loaded[name] = value
        checked += 1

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

    # admin 与 public 同一 slug 的标题必须一致
    def titles(prefix, kind):
        data = loaded.get(f"{prefix}/{kind}.list", {})
        return {i["slug"]: i["title"] for i in data.get("items", [])}

    for kind in ("works", "posts"):
        admin = titles("admin", kind)
        for slug, title in titles("public", kind).items():
            if slug in admin and admin[slug] != title:
                errors.append(f"{kind}/{slug}: admin 标题与 public 不一致")

    if errors:
        print("FAIL: mock data validation failed")
        for e in errors:
            print("  -", e)
        return 1

    print(f"OK: {checked} fixtures match the OpenAPI contract.")
    return 0


def _rewrite_refs(node):
    """OpenAPI 的 #/components/schemas/X 在独立 schema 文档里是 #/$defs/X。"""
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
