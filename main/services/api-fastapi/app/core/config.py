"""应用配置。只从环境变量读取，开发时可以额外加载仓库根目录的 .env。"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

_REPO_MARKER = Path("contracts") / "openapi.yaml"


def find_repo_root(start: Path | None = None, marker: Path = _REPO_MARKER) -> Path | None:
    """从 start（默认是本文件）向上找带有 marker 文件的目录，那就是仓库根。

    容器镜像里只有 /app，没有仓库结构，此时返回 None，配置只靠环境变量。
    不能按固定层数去数 parents：本文件在仓库里和在镜像里的深度不一样。
    """
    here = (start or Path(__file__)).resolve()
    for parent in here.parents:
        if (parent / marker).is_file():
            return parent
    return None


_REPO_ROOT = find_repo_root()
_ENV_FILE = _REPO_ROOT / ".env" if _REPO_ROOT is not None else None


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_ENV_FILE if _ENV_FILE is not None and _ENV_FILE.is_file() else None,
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
        if _REPO_ROOT is None:
            raise RuntimeError("不在仓库目录里运行时必须设置 UPLOAD_DIR")
        return _REPO_ROOT / "var" / "uploads"

    def validate_runtime(self) -> None:
        # 容器里没有仓库目录可以回退，缺 UPLOAD_DIR 要在启动时就失败，而不是等到第一次上传。
        if not self.upload_dir and _REPO_ROOT is None:
            raise RuntimeError("不在仓库目录里运行时必须设置 UPLOAD_DIR")
        if self.app_env != "production":
            return
        secret = self.jwt_secret
        if len(secret) < 32 or "change-me" in secret or secret.startswith("dev-only"):
            raise RuntimeError("生产环境必须设置至少 32 位的 JWT_SECRET")


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.validate_runtime()
    return settings
