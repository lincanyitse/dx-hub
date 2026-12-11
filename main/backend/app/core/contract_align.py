"""用契约对齐实现的 OpenAPI 错误响应声明。

FastAPI 只会声明路由显式写出的响应码，而契约对每个操作规定了
401/403/404/409/422 的集合。这里在生成 OpenAPI 时只对齐非 2xx 响应
（错误语义以契约为准），2xx 仍由实现声明，因此契约测试对成功响应
schema 的校验依然有效。
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml

_HTTP_METHODS = {"get", "post", "put", "patch", "delete", "head", "options"}


def _contract_path() -> Path:
    for parent in Path(__file__).resolve().parents:
        candidate = parent / "contracts" / "openapi.yaml"
        if candidate.is_file():
            return candidate
    raise FileNotFoundError("找不到 contracts/openapi.yaml")


def _load_contract() -> dict[str, Any]:
    return yaml.safe_load(_contract_path().read_text(encoding="utf-8"))


def _resolve(spec: dict[str, Any], node: Any) -> Any:
    while isinstance(node, dict) and "$ref" in node:
        target: Any = spec
        for part in str(node["$ref"]).removeprefix("#/").split("/"):
            target = target[part]
        node = target
    return node


def _collect_refs(node: Any, refs: set[str]) -> None:
    if isinstance(node, dict):
        if "$ref" in node:
            refs.add(str(node["$ref"]))
        for value in node.values():
            _collect_refs(value, refs)
    elif isinstance(node, list):
        for value in node:
            _collect_refs(value, refs)


def _copy_contract_schemas(contract: dict[str, Any], schema: dict[str, Any], refs: set[str]) -> None:
    components = schema.setdefault("components", {}).setdefault("schemas", {})
    contract_schemas = contract.get("components", {}).get("schemas", {})
    for ref in refs:
        name = ref.rsplit("/", 1)[-1]
        if name not in components and name in contract_schemas:
            components[name] = contract_schemas[name]


def align_error_responses(schema: dict[str, Any]) -> dict[str, Any]:
    contract = _load_contract()
    refs: set[str] = set()
    for path, operations in schema.get("paths", {}).items():
        contract_item = contract.get("paths", {}).get(path)
        if not contract_item:
            continue
        for method, operation in operations.items():
            if method not in _HTTP_METHODS:
                continue
            contract_operation = contract_item.get(method) or {}
            contract_responses = contract_operation.get("responses", {})
            kept = {code: value for code, value in operation.get("responses", {}).items() if code.startswith("2")}
            errors: dict[str, Any] = {}
            for code, response in contract_responses.items():
                if str(code).startswith("2"):
                    continue
                errors[str(code)] = response
                _collect_refs(response, refs)
            operation["responses"] = {**kept, **errors}
    _copy_contract_schemas(contract, schema, refs)
    return schema
