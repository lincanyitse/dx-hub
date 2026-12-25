"""备份文件结构与恢复校验。"""

from __future__ import annotations

import re
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, Field, field_validator, model_validator

from app.schemas.common import ContentStatus, EntityStatus, InquiryStatus, MenuType, ResumeLanguage
from app.schemas.content import WorkGalleryItem
from app.schemas.system import SiteBuilderSettingsInput, SystemVarValueType, validate_var_value

_MEDIA_NAME_RE = re.compile(r"^[A-Za-z0-9._-]+$")
_MEDIA_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".pdf"}
_MEDIA_MIMES = {"image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf"}


def _ensure_aware(value: datetime) -> datetime:
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


AwareDateTime = Annotated[datetime, AfterValidator(_ensure_aware)]


class BackupCategory(BaseModel):
    slug: str = Field(min_length=2, max_length=80)
    name: str = Field(min_length=1, max_length=50)
    sort_order: int = 0
    created_at: AwareDateTime | None = None


class BackupTag(BaseModel):
    slug: str = Field(min_length=2, max_length=80)
    name: str = Field(min_length=1, max_length=50)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    created_at: AwareDateTime | None = None


class BackupWork(BaseModel):
    slug: str = Field(min_length=2, max_length=80)
    title: str = Field(min_length=1, max_length=200)
    summary: str | None = None
    body_md: str | None = None
    cover_url: str | None = None
    year: int | None = None
    role: str | None = None
    tech_stack: list[str] = Field(default_factory=list)
    gallery: list[WorkGalleryItem] = Field(default_factory=list)
    period: str | None = None
    external_url: str | None = None
    status: ContentStatus = ContentStatus.draft
    sort_order: int = 0
    published_at: AwareDateTime | None = None
    seo_title: str | None = None
    seo_description: str | None = None
    tags: list[str] = Field(default_factory=list)
    created_at: AwareDateTime | None = None
    updated_at: AwareDateTime | None = None


class BackupPostSeries(BaseModel):
    slug: str = Field(min_length=2, max_length=80, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    title: str = Field(min_length=1, max_length=120)
    summary: str | None = None
    cover_url: str | None = None
    status: Literal["ongoing", "completed"] = "ongoing"
    sort_order: int = 0
    created_at: AwareDateTime | None = None
    updated_at: AwareDateTime | None = None


class BackupPost(BaseModel):
    slug: str = Field(min_length=2, max_length=80)
    title: str = Field(min_length=1, max_length=200)
    body_md: str | None = None
    cover_url: str | None = None
    category: str | None = None
    series: str | None = None
    series_order: int | None = None
    status: ContentStatus = ContentStatus.draft
    published_at: AwareDateTime | None = None
    seo_title: str | None = None
    seo_description: str | None = None
    tags: list[str] = Field(default_factory=list)
    created_at: AwareDateTime | None = None
    updated_at: AwareDateTime | None = None


class BackupResume(BaseModel):
    slug: str = Field(min_length=2, max_length=80)
    name: str = Field(min_length=1, max_length=80)
    full_name: str = Field(min_length=1, max_length=80)
    headline: str = Field(min_length=1, max_length=160)
    language: ResumeLanguage = ResumeLanguage.zh_CN
    email: str
    location: str | None = None
    summary: str | None = None
    content: dict = Field(default_factory=dict)
    pdf_url: str | None = None
    is_default: bool = False
    created_at: AwareDateTime | None = None
    updated_at: AwareDateTime | None = None


class BackupInquiryNote(BaseModel):
    body: str
    created_at: AwareDateTime | None = None


class BackupInquiry(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: str
    project_type: str = Field(min_length=1, max_length=50)
    budget: str = Field(min_length=1, max_length=50)
    message: str
    status: InquiryStatus = InquiryStatus.new
    created_at: AwareDateTime | None = None
    updated_at: AwareDateTime | None = None
    notes: list[BackupInquiryNote] = Field(default_factory=list)


class BackupPermission(BaseModel):
    code: str = Field(min_length=1, max_length=40)
    name: str = Field(min_length=1, max_length=50)
    group_code: str = Field(min_length=1, max_length=40)
    group_name: str = Field(min_length=1, max_length=50)
    sort_order: int = 0


class BackupRole(BaseModel):
    code: str = Field(min_length=1, max_length=32)
    name: str = Field(min_length=1, max_length=50)
    description: str | None = None
    is_system: bool = False
    status: EntityStatus = EntityStatus.enabled
    permissions: list[str] = Field(default_factory=list)
    updated_at: AwareDateTime | None = None


class BackupMenu(BaseModel):
    code: str = Field(min_length=2, max_length=50)
    parent: str | None = None
    menu_type: MenuType
    label: str = Field(min_length=1, max_length=50)
    path: str | None = None
    icon: str | None = None
    sort_order: int = 0
    permission_code: str | None = None
    hidden: bool = False
    updated_at: AwareDateTime | None = None

    @model_validator(mode="before")
    @classmethod
    def _migrate_legacy_menu_type(cls, data: Any) -> Any:
        """兼容旧版备份里的 directory/menu 类型：顶层 directory→module，其余 directory→group，menu→service。"""
        if not isinstance(data, dict):
            return data
        raw = data.get("menu_type")
        if isinstance(raw, MenuType):
            return data
        mapped = raw
        if raw == "menu":
            mapped = "service"
        elif raw == "directory":
            mapped = "module" if not data.get("parent") else "group"
        if mapped != raw:
            return {**data, "menu_type": mapped}
        return data


class BackupDictItem(BaseModel):
    value: str = Field(min_length=1, max_length=50)
    label: str = Field(min_length=1, max_length=50)
    sort_order: int = 0
    is_default: bool = False
    status: EntityStatus = EntityStatus.enabled
    updated_at: AwareDateTime | None = None


class BackupDictType(BaseModel):
    code: str = Field(min_length=2, max_length=51)
    name: str = Field(min_length=1, max_length=50)
    description: str | None = None
    is_system: bool = False
    status: EntityStatus = EntityStatus.enabled
    updated_at: AwareDateTime | None = None
    items: list[BackupDictItem] = Field(default_factory=list)

    @model_validator(mode="after")
    def _one_default(self) -> BackupDictType:
        if sum(1 for item in self.items if item.is_default) > 1:
            raise ValueError(f"字典 {self.code} 只能有一个默认条目")
        return self


class BackupMedia(BaseModel):
    stored_name: str = Field(min_length=1, max_length=80)
    original_name: str = Field(min_length=1, max_length=255)
    mime_type: str = Field(min_length=1, max_length=80)
    size_bytes: int = Field(ge=0)
    created_at: AwareDateTime | None = None
    content_base64: str | None = None

    @field_validator("stored_name")
    @classmethod
    def _safe_name(cls, value: str) -> str:
        if ".." in value or not _MEDIA_NAME_RE.match(value):
            raise ValueError("媒体文件名不合法")
        return value

    @model_validator(mode="after")
    def _allowed_type(self) -> BackupMedia:
        if self.content_base64 and (
            self.stored_name.rsplit(".", 1)[-1].lower() not in {s.lstrip(".") for s in _MEDIA_SUFFIXES}
            or self.mime_type not in _MEDIA_MIMES
        ):
            raise ValueError("备份媒体仅支持 PNG/JPEG/WebP/GIF 图片与 PDF")
        return self


class BackupSystemVar(BaseModel):
    code: str = Field(min_length=2, max_length=80, pattern=r"^[a-z][a-z0-9_.]{1,79}$")
    name: str = Field(min_length=1, max_length=100)
    value: str = ""
    value_type: SystemVarValueType = "text"
    group_code: str = Field(default="site", min_length=1, max_length=32)
    description: str | None = Field(default=None, max_length=255)
    is_public: bool = True
    is_system: bool = False
    status: EntityStatus = EntityStatus.enabled
    sort_order: int = 0
    created_at: AwareDateTime | None = None
    updated_at: AwareDateTime | None = None

    @model_validator(mode="after")
    def _check_value(self) -> BackupSystemVar:
        self.value = validate_var_value(self.value, self.value_type)
        return self


class BackupData(BaseModel):
    categories: list[BackupCategory] = Field(default_factory=list)
    tags: list[BackupTag] = Field(default_factory=list)
    works: list[BackupWork] = Field(default_factory=list)
    post_series: list[BackupPostSeries] = Field(default_factory=list)
    posts: list[BackupPost] = Field(default_factory=list)
    resumes: list[BackupResume] = Field(default_factory=list)
    inquiries: list[BackupInquiry] = Field(default_factory=list)
    permissions: list[BackupPermission] = Field(default_factory=list)
    roles: list[BackupRole] = Field(default_factory=list)
    menus: list[BackupMenu] = Field(default_factory=list)
    dict_types: list[BackupDictType] = Field(default_factory=list)
    site_settings: SiteBuilderSettingsInput | None = None
    system_variables: list[BackupSystemVar] = Field(default_factory=list)
    media: list[BackupMedia] = Field(default_factory=list)

    @model_validator(mode="after")
    def _one_default_resume(self) -> BackupData:
        if sum(1 for r in self.resumes if r.is_default) > 1:
            raise ValueError("简历只能有一个默认版本")
        return self


class BackupFile(BaseModel):
    """导入请求体：强类型校验 data。"""

    format: Literal["dxhub-backup"] = "dxhub-backup"
    version: int = Field(default=1, ge=1, le=1)
    exported_at: AwareDateTime
    app_version: str | None = None
    data: BackupData


class BackupFileOut(BaseModel):
    """导出响应模型：data 保持不透明，契约只描述外层信封。"""

    format: Literal["dxhub-backup"]
    version: int
    exported_at: AwareDateTime
    app_version: str | None = None
    data: dict[str, Any]


class BackupCounts(BaseModel):
    categories: int
    tags: int
    works: int
    post_series: int = 0
    posts: int
    resumes: int
    inquiries: int
    roles: int
    menus: int
    dict_types: int
    dict_items: int
    site_settings: int
    system_variables: int
    media: int


class BackupRestoreResult(BaseModel):
    created: BackupCounts
    updated: BackupCounts
