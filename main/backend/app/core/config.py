"""应用配置：环境变量优先，开发时可读主仓库根目录的 .env。"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

_REPO_MARKER = Path("contracts") / "openapi.yaml"


def find_repo_root(start: Path | None = None) -> Path | None:
    here = (start or Path(__file__)).resolve()
    for parent in here.parents:
        if (parent / _REPO_MARKER).is_file():
            return parent
    return None


_REPO_ROOT = find_repo_root()
_ENV_FILE = _REPO_ROOT / ".env" if _REPO_ROOT is not None else None


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_ENV_FILE if _ENV_FILE is not None and _ENV_FILE.is_file() else None,
        extra="ignore",
    )

    database_url: str = ""
    cors_origins: str = ""
    log_level: str = "INFO"
    app_version: str = "0.1.0"
    app_env: str = "development"
    jwt_secret: str = "dev-only-change-me-please-32b"
    access_token_ttl_minutes: int = 720
    rate_limit_per_minute: int = 60
    # 公开询盘提交限流：分钟桶防连点/脚本突发，小时桶防持续刷接口；<=0 关闭对应窗口。
    inquiry_rate_limit_per_minute: int = 3
    inquiry_rate_limit_per_hour: int = 20
    seed_password: str = "dxhub-dev-2026"
    # SMTP 未配置时询盘邮件通知静默跳过，不影响提交。
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_use_tls: bool = True
    owner_email: str = "hi@example.com"
    site_url: str = "http://localhost:4321"
    # 管理后台入口路径（与前端容器 ADMIN_PATH 一致），用于邮件里的后台链接。
    admin_path: str = "/admin/"
    upload_dir: str = ""
    max_upload_mb: int = 10
    # 新上传媒体的默认存储后端；历史资产按 media.storage 各自解析。
    storage_backend: Literal["local", "s3"] = "local"
    s3_endpoint: str = ""
    s3_bucket: str = ""
    s3_region: str = "auto"
    s3_access_key: str = ""
    s3_secret_key: str = ""
    s3_prefix: str = "uploads"
    # 公开访问基址（CDN 或桶公开域名）；留空按 endpoint/bucket 推导。SSG 要求对象可长期公开读取。
    s3_public_url: str = ""
    s3_force_path_style: bool = False
    # 公开站构建器；留空表示未配置，手动重建返回 enabled=false。
    site_builder_url: str = ""
    site_builder_token: str = ""
    # 设置行尚未创建时的默认定时间隔（分钟）。
    site_builder_interval_minutes: int = 10
    # 全新部署是否默认启用公开站；已有设置行以数据库为准。
    public_site_enabled: bool = False

    @property
    def resolved_database_url(self) -> str:
        """DATABASE_URL wins; otherwise fall back to the dev database file."""
        if self.database_url:
            return self.database_url
        if _REPO_ROOT is None:
            raise RuntimeError("不在仓库目录里运行时必须设置 DATABASE_URL")
        url_file = _REPO_ROOT / "var" / "pg" / "dev" / "url.txt"
        if not url_file.is_file():
            raise RuntimeError("没有 DATABASE_URL，且未启动嵌入式数据库（python -m tools.devdb）")
        return url_file.read_text(encoding="utf-8").strip()

    @property
    def upload_path(self) -> Path:
        if self.upload_dir:
            return Path(self.upload_dir)
        if _REPO_ROOT is None:
            raise RuntimeError("不在仓库目录里运行时必须设置 UPLOAD_DIR")
        return _REPO_ROOT / "var" / "uploads"

    @property
    def cors_origin_list(self) -> list[str]:
        if self.cors_origins.strip():
            return [item.strip() for item in self.cors_origins.split(",") if item.strip()]
        return ["http://localhost:4321", "http://localhost:5173"]

    def validate_runtime(self) -> None:
        if self.app_env != "production":
            return
        if len(self.jwt_secret) < 32 or "change-me" in self.jwt_secret or self.jwt_secret.startswith("dev-only"):
            raise RuntimeError("生产环境必须设置至少 32 位的 JWT_SECRET")


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    settings.validate_runtime()
    return settings
