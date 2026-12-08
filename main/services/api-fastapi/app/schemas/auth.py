"""认证请求与响应。"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)


class TokenResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    access_token: str = Field(alias="accessToken")
    token_type: str = Field(default="bearer", alias="tokenType")
    expires_in: int = Field(alias="expiresIn")


class AdminProfile(BaseModel):
    id: int
    email: EmailStr


class PasswordChange(BaseModel):
    current_password: str = Field(alias="currentPassword", min_length=8)
    new_password: str = Field(alias="newPassword", min_length=8)

    model_config = ConfigDict(populate_by_name=True)
