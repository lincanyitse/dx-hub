"""模板三层管理（模板/栏目/内容关联）与公开站导航 schema。"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.content import SLUG_PATTERN

PageKey = Literal["home", "blog"]
LayoutType = Literal["list", "grid", "hero", "nav_cards", "post_timeline"]
TargetType = Literal["post", "work", "series"]

_SAFE_URL_RE = re.compile(r'(?:https?://[^\s<>"/\\][^\s<>\\]*|/[^\s<>\\]*)', re.IGNORECASE)


def validate_safe_url(value: str | None) -> str | None:
    """只允许站内绝对路径（非 //）或 http(s) 外链，阻断 javascript:/data: 等伪协议。"""
    if value is None:
        return None
    v = value.strip()
    if not v or v.startswith("//") or _SAFE_URL_RE.fullmatch(v) is None:
        raise ValueError("链接必须以单个 / 或 http(s):// 开头的合法地址")
    return v


class SectionConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    show_title: bool = True
    limit: int | None = Field(default=None, ge=1, le=50)
    show_summary: bool = False
    more_url: str | None = Field(default=None, max_length=200)
    more_text: str | None = Field(default=None, max_length=30)

    @field_validator("more_url")
    @classmethod
    def _check_more_url(cls, v: str | None) -> str | None:
        return validate_safe_url(v)


def config_to_section_config(config: dict[str, Any] | None) -> SectionConfig:
    data = {k: v for k, v in (config or {}).items() if k in SectionConfig.model_fields}
    return SectionConfig(**data)


# ---- 模板 ------------------------------------------------------------------


class PageTemplateInput(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    code: str = Field(min_length=2, max_length=80, pattern=SLUG_PATTERN)
    page_key: PageKey
    description: str | None = None
    copy_from_id: int | None = None


class PageTemplateUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    code: str | None = Field(default=None, min_length=2, max_length=80, pattern=SLUG_PATTERN)
    description: str | None = None
    sort_order: int | None = Field(default=None, ge=0)


class PageTemplateOut(BaseModel):
    id: int
    name: str
    code: str
    page_key: str
    description: str | None
    is_active: bool
    sort_order: int
    column_count: int
    created_at: datetime
    updated_at: datetime


class PageTemplateListOut(BaseModel):
    items: list[PageTemplateOut]


# ---- 栏目 ------------------------------------------------------------------


class PageColumnInput(BaseModel):
    template_id: int
    name: str = Field(min_length=1, max_length=80)
    layout_type: LayoutType
    description: str | None = Field(default=None, max_length=300)
    enabled: bool = True
    config: SectionConfig = Field(default_factory=SectionConfig)


class PageColumnUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    layout_type: LayoutType | None = None
    description: str | None = Field(default=None, max_length=300)
    enabled: bool | None = None
    config: SectionConfig | None = None
    sort_order: int | None = Field(default=None, ge=0)


class PageColumnOut(BaseModel):
    id: int
    template_id: int
    template_name: str
    template_page_key: str
    name: str
    layout_type: str
    description: str | None
    enabled: bool
    sort_order: int
    config: SectionConfig
    item_count: int
    created_at: datetime
    updated_at: datetime


class PageColumnListOut(BaseModel):
    items: list[PageColumnOut]


# ---- 内容关联 ---------------------------------------------------------------


class ColumnItemAddRequest(BaseModel):
    column_id: int
    target_type: TargetType
    target_ids: list[int] = Field(min_length=1, max_length=200)


class RemoveItemsRequest(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=500)


class ColumnItemUpdate(BaseModel):
    enabled: bool | None = None
    sort_order: int | None = Field(default=None, ge=0)


class RemovedCountOut(BaseModel):
    removed: int


class ColumnItemOut(BaseModel):
    id: int
    column_id: int
    target_type: str
    target_id: int
    sort_order: int
    enabled: bool
    title: str
    slug: str | None
    summary: str | None
    cover_url: str | None
    meta: str
    is_public: bool
    missing: bool
    created_at: datetime


class ColumnItemListOut(BaseModel):
    items: list[ColumnItemOut]


# ---- 导航 ------------------------------------------------------------------


class SiteNavItemInput(BaseModel):
    label: str = Field(min_length=1, max_length=40)
    template_id: int | None = None
    url: str | None = Field(default=None, max_length=300)
    target_blank: bool = False
    enabled: bool = True

    @field_validator("url")
    @classmethod
    def _check_url(cls, v: str | None) -> str | None:
        return validate_safe_url(v)


class SiteNavItemUpdate(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=40)
    template_id: int | None = None
    url: str | None = Field(default=None, max_length=300)
    target_blank: bool | None = None
    enabled: bool | None = None
    sort_order: int | None = Field(default=None, ge=0)

    @field_validator("url")
    @classmethod
    def _check_url(cls, v: str | None) -> str | None:
        return validate_safe_url(v)


class SiteNavItemOut(BaseModel):
    id: int
    label: str
    template_id: int | None
    template_name: str | None
    url: str
    target_blank: bool
    enabled: bool
    sort_order: int
    created_at: datetime
    updated_at: datetime


class SiteNavItemListOut(BaseModel):
    items: list[SiteNavItemOut]


# ---- 公开响应 ---------------------------------------------------------------


class PublicNavItem(BaseModel):
    label: str
    url: str
    target_blank: bool


class PublicNavigationOut(BaseModel):
    items: list[PublicNavItem]


class PublicTemplateBrief(BaseModel):
    code: str
    name: str


class PublicTemplateBriefList(BaseModel):
    items: list[PublicTemplateBrief]


class PublicSectionItem(BaseModel):
    target_type: str
    id: int
    slug: str
    title: str
    url: str
    cover_url: str | None
    summary: str | None
    meta: str


class PublicSectionOut(BaseModel):
    id: int
    layout_type: str
    name: str
    description: str | None
    config: SectionConfig
    items: list[PublicSectionItem]


class PublicPageLayoutOut(BaseModel):
    template_id: int
    template_code: str
    template_name: str
    template_description: str | None
    page_key: str
    url: str
    sections: list[PublicSectionOut]
