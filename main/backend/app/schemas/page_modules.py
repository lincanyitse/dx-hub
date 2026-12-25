"""页面模块模板 schema：控制公开站页面的模块组成、顺序、开关与内容来源。"""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

PageKey = Literal["home", "blog"]
ModuleType = Literal["hero", "nav_cards", "series_list", "series_chapters", "post_list", "post_timeline", "work_list"]


class PageModuleConfig(BaseModel):
    """模块数据源与展示参数；具体必填项在 service 层按 module_type 校验。"""

    model_config = ConfigDict(extra="forbid")

    source: str | None = None
    series_id: int | None = None
    series_ids: list[int] | None = None
    mode: str | None = None
    category: str | None = None
    tag: str | None = None
    work_slugs: list[str] | None = None
    limit: int | None = Field(default=None, ge=1, le=30)
    show_intro: bool = True


class PageModuleInput(BaseModel):
    module_type: str = Field(max_length=32)
    title: str | None = Field(default=None, max_length=80)
    enabled: bool = True
    config: PageModuleConfig = Field(default_factory=PageModuleConfig)


class PageModulesSaveRequest(BaseModel):
    page: str
    items: list[PageModuleInput] = Field(max_length=30)


class AdminPageModule(BaseModel):
    id: int
    module_type: str
    title: str | None = None
    enabled: bool
    sort_order: int
    config: PageModuleConfig
    updated_at: datetime


class PublicPageModule(BaseModel):
    id: int
    module_type: str
    title: str | None = None
    sort_order: int
    config: PageModuleConfig


class AdminPageModuleList(BaseModel):
    items: list[AdminPageModule]


class PublicPageModuleList(BaseModel):
    items: list[PublicPageModule]


def config_to_out(config: dict[str, Any] | None) -> PageModuleConfig:
    """DB JSON → 输出模型：剔除不属于已知字段的脏键后按默认值补齐。"""
    data = {k: v for k, v in (config or {}).items() if k in PageModuleConfig.model_fields}
    return PageModuleConfig(**data)
