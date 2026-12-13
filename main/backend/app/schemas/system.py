"""菜单、导航、字典、偏好、日志 schema。"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import EntityStatus, InquiryStatus, Layout, LogActionCode, MenuType, Page, PermissionCode


class MenuNode(BaseModel):
    id: int
    code: str
    menu_type: MenuType
    label: str
    parent_id: int | None = None
    path: str | None = None
    icon: str | None = None
    sort_order: int
    permission_code: PermissionCode | None = None
    hidden: bool
    children: list[MenuNode] = Field(default_factory=list)


class MenuTree(BaseModel):
    items: list[MenuNode]


class NavigationTree(MenuTree):
    pass


class MenuInput(BaseModel):
    parent_id: int | None = None
    code: str | None = Field(default=None, min_length=2, max_length=50, pattern=r"^[a-z][a-z0-9_-]{1,49}$")
    menu_type: MenuType | None = None
    label: str | None = Field(default=None, min_length=1, max_length=50)
    path: str | None = None
    icon: str | None = None
    sort_order: int | None = None
    permission_code: PermissionCode | None = None
    hidden: bool | None = None


class LayoutPreference(BaseModel):
    layout: Layout


class DictType(BaseModel):
    id: int
    code: str
    name: str
    description: str | None = None
    is_system: bool
    status: EntityStatus
    item_count: int
    created_at: datetime = None  # type: ignore[assignment]
    updated_at: datetime = None  # type: ignore[assignment]


class DictTypeInput(BaseModel):
    code: str | None = Field(default=None, min_length=2, max_length=51, pattern=r"^[a-z][a-z0-9_]{1,50}$")
    name: str | None = Field(default=None, min_length=1, max_length=50)
    description: str | None = None
    status: EntityStatus | None = None


class DictTypeList(BaseModel):
    items: list[DictType]


class DictItem(BaseModel):
    id: int
    type_id: int
    value: str
    label: str
    sort_order: int
    is_default: bool
    status: EntityStatus
    created_at: datetime = None  # type: ignore[assignment]
    updated_at: datetime = None  # type: ignore[assignment]


class DictItemInput(BaseModel):
    value: str = Field(min_length=1, max_length=50)
    label: str = Field(min_length=1, max_length=50)
    sort_order: int | None = None
    is_default: bool | None = None
    status: EntityStatus | None = None


class DictItemList(BaseModel):
    items: list[DictItem]


class PublicDictItem(BaseModel):
    value: str
    label: str
    is_default: bool = None  # type: ignore[assignment]


class PublicDictGroup(BaseModel):
    code: str
    name: str
    items: list[PublicDictItem]


class PublicDicts(BaseModel):
    items: list[PublicDictGroup]


class MediaAsset(BaseModel):
    id: int
    url: str
    mime_type: str
    size_bytes: int
    created_at: datetime


class SiteBuildStatus(BaseModel):
    enabled: bool
    building: bool
    last_built_at: datetime | None = None
    last_result: str | None = None
    last_error: str | None = None
    next_scheduled_at: datetime | None = None


class SiteBuilderSettings(BaseModel):
    schedule_enabled: bool
    interval_minutes: int = Field(ge=1, le=1440)
    next_scheduled_at: datetime | None = None
    updated_at: datetime | None = None


class SiteBuilderSettingsInput(BaseModel):
    schedule_enabled: bool
    interval_minutes: int = Field(ge=1, le=1440)


class SiteBuildRun(BaseModel):
    id: int
    started_at: datetime
    finished_at: datetime | None = None
    result: Literal["running", "success", "failed"]
    trigger: Literal["scheduled", "manual"]
    duration_ms: int | None = None
    error: str | None = None
    triggered_by: str | None = None


class SiteBuildRunList(Page[SiteBuildRun]):
    pass


class DashboardCounts(BaseModel):
    works: int
    posts: int
    resumes: int
    inquiries: int


class DashboardRecentInquiry(BaseModel):
    id: int
    name: str
    status: InquiryStatus
    created_at: datetime


class DashboardRecentLog(BaseModel):
    id: int
    user_email: str
    action: LogActionCode
    summary: str
    created_at: datetime


class DashboardSummary(BaseModel):
    counts: DashboardCounts
    recent_inquiries: list[DashboardRecentInquiry]
    recent_logs: list[DashboardRecentLog]


class OperationLog(BaseModel):
    id: int
    user_id: int | None = None
    user_email: str
    action: LogActionCode
    target_type: str | None = None
    target_id: str | None = None
    summary: str
    ip: str | None = None
    user_agent: str | None = None
    created_at: datetime


class OperationLogList(Page[OperationLog]):
    pass
