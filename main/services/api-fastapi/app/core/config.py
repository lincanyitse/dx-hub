"""应用配置。只从环境变量读取，开发时可以额外加载仓库根目录的 .env。"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# 本文件位于 main/services/api-fastapi/app/core/，向上 5 级是仓库根。
_REPO_ROOT = Path(__file__).resolve().parents[5]
_ENV_FILE = _REPO_ROOT / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_ENV_FILE if _ENV_FILE.is_file() else None,
        extra="ignore",
    )

    database_url: str = "postgresql+psycopg://dxhub:dxhub@127.0.0.1:5432/dxhub"
    cors_origins: str = ""
    log_level: str = "INFO"
    app_version: str = "0.1.0"
    app_env: str = "development"
    jwt_secret: str = "dev-only-change-me-please-32b"
    access_token_ttl_minutes: int = 15
    refresh_token_ttl_days: int = 14
    upload_dir: str = ""
    site_url: str = "http://127.0.0.1:5173"
    api_internal_url: str = "http://127.0.0.1:8000"

    @property
    def cors_origin_list(self) -> list[str]:
        return [item.strip() for item in self.cors_origins.split(",") if item.strip()]

    @property
    def upload_path(self) -> Path:
        if self.upload_dir:
            return Path(self.upload_dir)
        return _REPO_ROOT / "var" / "uploads"

    def validate_runtime(self) -> None:
        if self.app_env != "production":
            return
        secret = self.jwt_secret
        if len(secret) < 32 or "change-me" in secret or secret.startswith("dev-only"):
            raise RuntimeError("生产环境必须设置至少 32 位的 JWT_SECRET")


@lru_cache
def get_settings() -> Settings:
    if not (_REPO_ROOT / "contracts" / "openapi.yaml").is_file():
        raise RuntimeError(f"仓库根目录解析错误：{_REPO_ROOT}")
    settings = Settings()
    settings.validate_runtime()
    return settings
