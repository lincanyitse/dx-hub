"""认证与用户相关 schema。"""

from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, EmailStr, Field

from app.schemas.common import EntityStatus, Page, PermissionCode


class InitStatus(BaseModel):
    initialized: bool


class InitRequest(BaseModel):
    email: EmailStr
    display_name: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=8)
    site_name: str | None = Field(default=None, min_length=1, max_length=80)
    owner_email: EmailStr | None = None
    enable_public_site: bool = False


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8)


class RoleRef(BaseModel):
    id: int
    code: str
    name: str


class AdminUser(BaseModel):
    id: int
    email: str
    display_name: str
    last_login_at: datetime | None = None


class CurrentUser(AdminUser):
    status: EntityStatus
    roles: list[RoleRef]
    permissions: list[PermissionCode]


class LoginResponse(BaseModel):
    token: str
    user: CurrentUser


class UserSummary(BaseModel):
    id: int
    email: str
    display_name: str
    status: EntityStatus
    roles: list[RoleRef]
    last_login_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class UserDetail(UserSummary):
    pass


class UserCreate(BaseModel):
    email: EmailStr
    display_name: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=8)
    role_ids: list[int] = Field(default_factory=list)
    status: EntityStatus = EntityStatus.enabled


class UserUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=80)
    status: EntityStatus | None = None
    role_ids: list[int] | None = None


class ResetPasswordRequest(BaseModel):
    new_password: str = Field(min_length=8)


class UserList(Page[UserSummary]):
    pass


class RoleSummary(BaseModel):
    id: int
    code: str
    name: str
    description: str | None = None
    is_system: bool
    status: EntityStatus
    user_count: int
    permission_count: int
    created_at: datetime = None  # type: ignore[assignment]


class RoleDetail(RoleSummary):
    permission_codes: list[PermissionCode]


class RoleInput(BaseModel):
    code: str | None = Field(default=None, min_length=2, max_length=31, pattern=r"^[a-z][a-z0-9_-]{1,30}$")
    name: str | None = Field(default=None, min_length=1, max_length=50)
    description: str | None = None
    status: EntityStatus | None = None


class RoleList(BaseModel):
    items: list[RoleSummary]


class SetRolePermissions(BaseModel):
    permission_codes: list[PermissionCode]


class PermissionOut(BaseModel):
    code: PermissionCode
    name: str
    group_code: str
    group_name: str
    sort_order: int


class PermissionList(BaseModel):
    items: list[PermissionOut]
