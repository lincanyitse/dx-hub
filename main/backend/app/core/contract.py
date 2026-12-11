"""契约文件的定位与引用解析，运行期与测试共用。"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml


def find_contract() -> Path:
    for parent in Path(__file__).resolve().parents:
        candidate = parent / "contracts" / "openapi.yaml"
        if candidate.is_file():
            return candidate
    raise FileNotFoundError("找不到 contracts/openapi.yaml")


@lru_cache(maxsize=1)
def load_contract() -> dict[str, Any]:
    """契约在进程内不可变，解析一次即可（80KB YAML 每次解析约 0.24s）。"""
    loaded = yaml.safe_load(find_contract().read_text(encoding="utf-8"))
    if not isinstance(loaded, dict):
        raise TypeError("contracts/openapi.yaml 的根节点必须是对象")
    return loaded


def resolve_ref(spec: dict[str, Any], ref: str) -> Any:
    node: Any = spec
    for part in ref.removeprefix("#/").split("/"):
        node = node[part]
    return node
