"""把 OpenAPI 文档收成可比较的关键契约。

只保留路径、方法、operationId、响应码，以及响应体顶层字段的名字、类型、枚举和必填项。
不比较 $ref 名字、title、description、example、default、format、additionalProperties。
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

HTTP_METHODS = {"get", "post", "put", "patch", "delete", "head", "options"}

OperationView = dict[str, Any]
SpecView = dict[tuple[str, str], OperationView]


def _resolve_ref(spec: Mapping[str, Any], ref: str) -> Any:
    node: Any = spec
    for part in ref.removeprefix("#/").split("/"):
        if not isinstance(node, Mapping) or part not in node:
            raise KeyError(ref)
        node = node[part]
    return node


def _deref(spec: Mapping[str, Any], schema: Any) -> dict[str, Any]:
    if not isinstance(schema, Mapping):
        return {}
    if "$ref" in schema:
        return _deref(spec, _resolve_ref(spec, str(schema["$ref"])))
    if "allOf" in schema:
        # 契约常用 allOf 组合（A + 扩展字段），合并成一个对象形状再比较。
        merged: dict[str, Any] = {"type": "object", "properties": {}, "required": []}
        for part in schema["allOf"]:
            resolved = _deref(spec, part)
            merged["properties"].update(resolved.get("properties", {}))
            merged["required"] = sorted(set(merged["required"]) | set(resolved.get("required", [])))
            for key in ("type", "enum", "items", "anyOf", "oneOf"):
                if key in resolved and key not in merged:
                    merged[key] = resolved[key]
        return merged
    return dict(schema)


def _type_and_nullable(schema: Mapping[str, Any], spec: Mapping[str, Any] | None = None) -> tuple[Any, bool]:
    raw_type = schema.get("type")
    if isinstance(raw_type, list):
        nullable = "null" in raw_type
        remaining = [item for item in raw_type if item != "null"]
        collapsed: Any = remaining[0] if len(remaining) == 1 else remaining
        return collapsed, nullable
    for combinator in ("anyOf", "oneOf"):
        if combinator in schema:
            options = [item for item in schema[combinator] if isinstance(item, Mapping)]
            nullable = any(item.get("type") == "null" for item in options)
            concrete = [item for item in options if item.get("type") != "null"]
            if len(concrete) == 1:
                concrete_type = concrete[0].get("type")
                if concrete_type is None and "$ref" in concrete[0] and spec is not None:
                    ref_schema = _deref(spec, concrete[0])
                    concrete_type = ref_schema.get("type") if isinstance(ref_schema, Mapping) else None
                return concrete_type, nullable
    return raw_type, False


def schema_shape(spec: Mapping[str, Any], schema: Any, depth: int = 8) -> dict[str, Any] | None:
    if schema is None:
        return None
    resolved = _deref(spec, schema)
    value_type, nullable = _type_and_nullable(resolved, spec)
    properties: dict[str, Any] = {}
    raw_properties = resolved.get("properties") or {}
    if depth > 0 and isinstance(raw_properties, Mapping):
        for name, property_schema in raw_properties.items():
            properties[str(name)] = schema_shape(spec, property_schema, depth - 1)
    required = resolved.get("required") or []
    enum = resolved.get("enum")
    result: dict[str, Any] = {
        "type": value_type,
        "nullable": nullable,
        "required": sorted(str(item) for item in required),
        "properties": properties,
        "enum": sorted(enum) if isinstance(enum, list) else None,
    }
    if value_type == "array" and depth > 0 and "items" in resolved:
        result["items"] = schema_shape(spec, resolved["items"], depth - 1)
    return result


def _security_requirements(spec: Mapping[str, Any], operation: Mapping[str, Any]) -> dict[str, Any]:
    """把 operation 的 security 规范成两种实际语义，与声明顺序无关。

    - 要求认证：[{scheme: [scopes]}] 非空列表，来自 operation 声明或根级继承
    - 不要求认证：None。来源可能是显式 `security: []`，也可能是两级都没声明；
      根级没有 security 时两者对外行为相同，不必区分。

    差别在于「继承了非空的根级 security」——此时省略声明意味着要求认证，
    不会和显式空列表混为一谈。
    """
    has_operation_level = "security" in operation
    raw = operation.get("security") if has_operation_level else spec.get("security")
    if raw is None:
        return {"requirements": None}
    normalized: list[dict[str, list[str]]] = []
    for requirement in raw:
        if not isinstance(requirement, Mapping):
            continue
        normalized.append({str(name): sorted(str(scope) for scope in scopes or []) for name, scopes in requirement.items()})
    return {"requirements": sorted(normalized, key=lambda item: sorted(item)) or None}


def view(spec: Mapping[str, Any]) -> SpecView:
    result: SpecView = {}
    paths = spec.get("paths") or {}
    if not isinstance(paths, Mapping):
        return result
    for path, path_item in paths.items():
        if not isinstance(path_item, Mapping):
            continue
        for method, operation in path_item.items():
            if method not in HTTP_METHODS or not isinstance(operation, Mapping):
                continue
            responses: dict[str, Any] = {}
            raw_responses = operation.get("responses") or {}
            if isinstance(raw_responses, Mapping):
                for status_code, response in raw_responses.items():
                    content = response.get("content") if isinstance(response, Mapping) else None
                    json_body = content.get("application/json") if isinstance(content, Mapping) else None
                    json_schema = json_body.get("schema") if isinstance(json_body, Mapping) else None
                    responses[str(status_code)] = schema_shape(spec, json_schema)
            result[(str(path), str(method))] = {
                "operationId": operation.get("operationId"),
                "responses": responses,
                "security": _security_requirements(spec, operation),
            }
    return result


def diff_views(expected: SpecView, actual: SpecView) -> list[str]:
    mismatches: list[str] = []
    for key in sorted(set(expected) | set(actual)):
        path, method = key
        label = f"{method.upper()} {path}"
        if key not in expected:
            mismatches.append(f"{label} 只出现在实现里")
            continue
        if key not in actual:
            mismatches.append(f"{label} 在实现里缺失")
            continue
        expected_operation = expected[key]
        actual_operation = actual[key]
        if expected_operation["operationId"] != actual_operation["operationId"]:
            mismatches.append(
                f"{label} operationId 不一致：契约 {expected_operation['operationId']}，实现 {actual_operation['operationId']}"
            )
        expected_security = expected_operation["security"]
        actual_security = actual_operation["security"]
        if expected_security != actual_security:
            if actual_security["requirements"] is None:
                mismatches.append(f"{label} security 只在契约里有：契约 {expected_security}，实现未要求认证")
            elif expected_security["requirements"] is None:
                mismatches.append(f"{label} security 只在实现里有：实现 {actual_security}，契约未要求认证")
            else:
                mismatches.append(f"{label} security 不一致：契约 {expected_security}，实现 {actual_security}")
        expected_responses = expected_operation["responses"]
        actual_responses = actual_operation["responses"]
        for status_code in sorted(set(expected_responses) | set(actual_responses), key=str):
            if status_code not in expected_responses:
                mismatches.append(f"{label} 实现多了响应 {status_code}")
            elif status_code not in actual_responses:
                mismatches.append(f"{label} 实现缺少响应 {status_code}")
            elif expected_responses[status_code] != actual_responses[status_code]:
                mismatches.append(
                    f"{label} 响应 {status_code} 的顶层 schema 不一致："
                    f"契约 {expected_responses[status_code]}，实现 {actual_responses[status_code]}"
                )
    return mismatches
