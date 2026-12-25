"""通用 schema：枚举、分页、错误。"""

from __future__ import annotations

from enum import StrEnum
from typing import Literal

from pydantic import BaseModel

from app.core.rbac import ALL_PERMISSION_CODES


class ContentStatus(StrEnum):
    draft = "draft"
    published = "published"


class PostStatusFilter(StrEnum):
    draft = "draft"
    published = "published"
    scheduled = "scheduled"


class EntityStatus(StrEnum):
    enabled = "enabled"
    disabled = "disabled"


class InquiryStatus(StrEnum):
    new = "new"
    following = "following"
    won = "won"
    closed = "closed"


class ResumeLanguage(StrEnum):
    zh_CN = "zh-CN"
    en = "en"


class MenuType(StrEnum):
    module = "module"
    group = "group"
    service = "service"
    button = "button"


class Layout(StrEnum):
    sidebar = "sidebar"
    topnav = "topnav"


class Page[T](BaseModel):
    items: list[T]
    total: int
    page: int
    size: int


class Items[T](BaseModel):
    items: list[T]


PERMISSION_CODES = (
    "dashboard:read",
    "work:read",
    "work:write",
    "post:read",
    "post:write",
    "post:publish",
    "taxonomy:read",
    "taxonomy:write",
    "resume:read",
    "resume:write",
    "inquiry:read",
    "inquiry:update",
    "user:read",
    "user:manage",
    "role:read",
    "role:manage",
    "menu:read",
    "menu:manage",
    "dict:read",
    "dict:manage",
    "log:read",
)

LOG_ACTIONS = (
    "auth.login",
    "auth.init",
    "work.create",
    "work.update",
    "work.delete",
    "post.create",
    "post.update",
    "post.delete",
    "post.publish",
    "post.import",
    "post.batch_update",
    "category.create",
    "category.update",
    "category.delete",
    "tag.create",
    "tag.update",
    "tag.delete",
    "resume.create",
    "resume.update",
    "resume.delete",
    "resume.set_default",
    "inquiry.update_status",
    "inquiry.add_note",
    "user.create",
    "user.update",
    "user.reset_password",
    "user.change_status",
    "role.create",
    "role.update",
    "role.delete",
    "role.set_permissions",
    "menu.create",
    "menu.update",
    "menu.delete",
    "dict_type.create",
    "dict_type.update",
    "dict_type.delete",
    "dict_item.create",
    "dict_item.update",
    "dict_item.delete",
    "media.create",
    "media.delete",
    "site.rebuild",
    "site.update_settings",
    "backup.restore",
    "sysvar.create",
    "sysvar.update",
    "sysvar.delete",
    "series.create",
    "series.update",
    "series.delete",
    "storage.update",
    "storage.test",
    "page_modules.update",
    "column_items.update",
    "site_nav.update",
)

PermissionCode = Literal[ALL_PERMISSION_CODES]  # type: ignore[valid-type]
LogActionCode = Literal[LOG_ACTIONS]  # type: ignore[valid-type]
