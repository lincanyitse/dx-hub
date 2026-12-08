"""契约文件定位与错误信封校验。"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml
from jsonschema import Draft202012Validator


def find_contract() -> Path:
    for parent in Path(__file__).resolve().parents:
        candidate = parent / "contracts" / "openapi.yaml"
        if candidate.is_file():
            return candidate
    raise FileNotFoundError("找不到 contracts/openapi.yaml")


def load_contract() -> dict[str, Any]:
    loaded = yaml.safe_load(find_contract().read_text(encoding="utf-8"))
    if not isinstance(loaded, dict):
        raise TypeError("contracts/openapi.yaml 的根节点必须是对象")
    return loaded


def schema_validator(name: str) -> Draft202012Validator:
    contract = load_contract()
    schema = contract["components"]["schemas"][name]
    return Draft202012Validator(schema)
