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

    @property
    def cors_origin_list(self) -> list[str]:
        return [item.strip() for item in self.cors_origins.split(",") if item.strip()]


@lru_cache
def get_settings() -> Settings:
    if not (_REPO_ROOT / "contracts" / "openapi.yaml").is_file():
        raise RuntimeError(f"仓库根目录解析错误：{_REPO_ROOT}")
    return Settings()
