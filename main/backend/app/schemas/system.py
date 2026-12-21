"""菜单、导航、字典、偏好、日志 schema。"""

from __future__ import annotations

import re
from datetime import datetime
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, Field, field_validator, model_validator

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


SystemVarValueType = Literal["text", "textarea", "url", "email", "number", "boolean"]
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_URL_RE = re.compile(r"^(https?://[^\s]+|/[^\s]*)$")


def validate_var_value(value: str, value_type: SystemVarValueType) -> str:
    if value_type == "email" and value and not _EMAIL_RE.match(value):
        raise ValueError("邮箱格式不正确")
    if value_type == "url" and value and not _URL_RE.match(value):
        raise ValueError("链接需以 http(s):// 或 / 开头")
    if value_type == "number" and value:
        try:
            float(value)
        except ValueError as exc:
            raise ValueError("需为数字") from exc
    if value_type == "boolean" and value not in ("", "true", "false"):
        raise ValueError("布尔值仅支持 true / false")
    return value


class SystemVar(BaseModel):
    id: int
    code: str
    name: str
    value: str
    value_type: SystemVarValueType
    group_code: str
    description: str | None = None
    is_public: bool
    is_system: bool
    status: EntityStatus
    sort_order: int
    created_at: datetime = None  # type: ignore[assignment]
    updated_at: datetime = None  # type: ignore[assignment]


class SystemVarCreate(BaseModel):
    code: str = Field(min_length=2, max_length=80, pattern=r"^[a-z][a-z0-9_.]{1,79}$")
    name: str = Field(min_length=1, max_length=100)
    value: str = ""
    value_type: SystemVarValueType = "text"
    group_code: str = Field(default="site", min_length=1, max_length=32, pattern=r"^[a-z][a-z0-9_]{0,31}$")
    description: str | None = Field(default=None, max_length=255)
    is_public: bool = True
    status: EntityStatus = EntityStatus.enabled
    sort_order: int = 0

    @model_validator(mode="after")
    def _check_value(self) -> SystemVarCreate:
        self.value = validate_var_value(self.value, self.value_type)
        return self


class SystemVarUpdate(BaseModel):
    code: str | None = Field(default=None, min_length=2, max_length=80, pattern=r"^[a-z][a-z0-9_.]{1,79}$")
    name: str | None = Field(default=None, min_length=1, max_length=100)
    value: str | None = None
    value_type: SystemVarValueType | None = None
    group_code: str | None = Field(default=None, min_length=1, max_length=32, pattern=r"^[a-z][a-z0-9_]{0,31}$")
    description: str | None = Field(default=None, max_length=255)
    is_public: bool | None = None
    status: EntityStatus | None = None
    sort_order: int | None = None


class SystemVarList(Page[SystemVar]):
    pass


class PublicSystemVar(BaseModel):
    code: str
    value: str


class PublicSystemVars(BaseModel):
    items: list[PublicSystemVar]


class PublicSiteInfo(BaseModel):
    site_enabled: bool


class MediaAsset(BaseModel):
    id: int
    url: str
    original_name: str
    mime_type: str
    size_bytes: int
    storage: Literal["local", "s3"]
    created_at: datetime


class MediaAssetList(Page[MediaAsset]):
    # 当前默认上传后端与访问策略，供后台页头展示。
    default_storage: Literal["local", "s3"]
    access_policy: Literal["public", "private"]


class MediaReference(BaseModel):
    target_type: Literal["post", "work", "resume"]
    id: int
    title: str


class MediaDetail(MediaAsset):
    references: list[MediaReference]


SECRET_MASK = "********"


class StorageSettingsInput(BaseModel):
    backend: Literal["local", "s3"] = "local"
    max_upload_mb: int = Field(default=10, ge=1, le=1024)
    s3_endpoint: str = Field(default="", max_length=255)
    s3_bucket: str = Field(default="", max_length=128)
    s3_region: str = Field(default="auto", max_length=64)
    s3_access_key: str = Field(default="", max_length=255)
    s3_secret_key: str = Field(default="", max_length=255)
    s3_prefix: str = Field(default="uploads", max_length=128)
    s3_public_url: str = Field(default="", max_length=512)
    s3_force_path_style: bool = False
    access_policy: Literal["public", "private"] = "public"
    presign_ttl_seconds: int = Field(default=300, ge=60, le=3600)
    # 从公开切换到私有时，是否把正文/封面里的旧公开链接替换为站内签名跳转地址。
    rewrite_links: bool = False

    @field_validator("s3_endpoint", "s3_bucket", "s3_region", "s3_access_key", "s3_prefix", "s3_public_url")
    @classmethod
    def _strip(cls, value: str) -> str:
        return value.strip()

    @field_validator("s3_prefix")
    @classmethod
    def _clean_prefix(cls, value: str) -> str:
        cleaned = value.strip("/")
        if ".." in cleaned:
            raise ValueError("路径前缀不合法")
        return cleaned

    @field_validator("s3_endpoint", "s3_public_url")
    @classmethod
    def _valid_url(cls, value: str) -> str:
        if value and not value.startswith(("http://", "https://")):
            raise ValueError("需以 http:// 或 https:// 开头")
        return value.rstrip("/")

    @model_validator(mode="after")
    def _check_s3_required(self) -> StorageSettingsInput:
        if self.backend == "s3" and (not self.s3_bucket or not self.s3_access_key):
            raise ValueError("使用 S3 存储时必须填写 Bucket 与 AccessKey")
        return self


class StorageSettingsOut(BaseModel):
    backend: Literal["local", "s3"]
    max_upload_mb: int
    s3_endpoint: str
    s3_bucket: str
    s3_region: str
    s3_access_key: str
    # 只返回掩码，绝不输出明文密钥。
    s3_secret_key: str
    s3_prefix: str
    s3_public_url: str
    s3_force_path_style: bool
    access_policy: Literal["public", "private"]
    presign_ttl_seconds: int
    s3_configured: bool
    updated_at: datetime


class StorageTestResult(BaseModel):
    ok: bool
    message: str
    latency_ms: int


class SiteBuildStatus(BaseModel):
    enabled: bool
    building: bool
    last_built_at: datetime | None = None
    last_result: str | None = None
    last_error: str | None = None
    next_scheduled_at: datetime | None = None


class SiteBuilderSettings(BaseModel):
    site_enabled: bool = False
    schedule_enabled: bool
    interval_minutes: int = Field(ge=1, le=1440)
    skip_unchanged: bool
    max_retries: int = Field(ge=0, le=5)
    build_timeout_minutes: int = Field(ge=1, le=60)
    schedule_days: list[int]
    schedule_start: str
    schedule_end: str
    timezone: str
    next_scheduled_at: datetime | None = None
    updated_at: datetime | None = None


_TIME_PATTERN = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


class SiteBuilderSettingsInput(BaseModel):
    site_enabled: bool = False
    schedule_enabled: bool
    interval_minutes: int = Field(ge=1, le=1440)
    skip_unchanged: bool = True
    max_retries: int = Field(default=1, ge=0, le=5)
    build_timeout_minutes: int = Field(default=10, ge=1, le=60)
    schedule_days: list[int] = Field(default_factory=list)
    schedule_start: str = "00:00"
    schedule_end: str = "23:59"
    timezone: str = "Asia/Shanghai"

    @field_validator("schedule_days")
    @classmethod
    def _valid_days(cls, value: list[int]) -> list[int]:
        if any(day < 0 or day > 6 for day in value):
            raise ValueError("星期取值需在 0–6 之间")
        return sorted(set(value))

    @field_validator("schedule_start", "schedule_end")
    @classmethod
    def _valid_time(cls, value: str) -> str:
        if not _TIME_PATTERN.match(value):
            raise ValueError("时间格式需为 HH:MM")
        return value

    @field_validator("timezone")
    @classmethod
    def _valid_timezone(cls, value: str) -> str:
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as exc:
            raise ValueError("未知时区") from exc
        return value

    @model_validator(mode="after")
    def _window(self) -> SiteBuilderSettingsInput:
        if self.schedule_start >= self.schedule_end:
            raise ValueError("结束时间需晚于起始时间")
        return self


class SiteBuildRun(BaseModel):
    id: int
    started_at: datetime
    finished_at: datetime | None = None
    result: Literal["running", "success", "failed", "skipped"]
    trigger: Literal["scheduled", "manual"]
    attempt: int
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


class DashboardViews(BaseModel):
    today: int
    last_7_days: int
    total: int


class TopContent(BaseModel):
    slug: str
    title: str
    views: int


class DailyViews(BaseModel):
    date: str
    count: int


class SourceViews(BaseModel):
    source: str
    label: str
    views: int


class PageViewCreate(BaseModel):
    target_type: Literal["post", "work"]
    slug: str = Field(min_length=1, max_length=80)
    referrer: str | None = Field(default=None, max_length=512)
    utm_source: str | None = Field(default=None, max_length=80)


class DashboardSummary(BaseModel):
    counts: DashboardCounts
    recent_inquiries: list[DashboardRecentInquiry]
    recent_logs: list[DashboardRecentLog]
    views: DashboardViews
    top_posts: list[TopContent]
    top_works: list[TopContent]
    top_sources: list[SourceViews]
    daily_views: list[DailyViews]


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
