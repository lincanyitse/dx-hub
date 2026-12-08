"""契约响应模型的公共基类：camelCase 别名 + 从 ORM 对象读取。"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict


def _camel(name: str) -> str:
    parts = name.split("_")
    return parts[0] + "".join(part[:1].upper() + part[1:] for part in parts[1:])


class APIModel(BaseModel):
    model_config = ConfigDict(alias_generator=_camel, populate_by_name=True, from_attributes=True)
