"""媒体存储抽象：本地磁盘与 S3 兼容对象存储，支持数据库动态配置与公开/私有访问策略。"""

from __future__ import annotations

import asyncio
import secrets
import time
from dataclasses import asdict, dataclass
from datetime import datetime
from functools import cached_property, lru_cache
from pathlib import Path
from typing import Literal, Protocol, cast

import boto3
from botocore.client import Config
from botocore.exceptions import ClientError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import AppError
from app.db.models import Media, StorageSettings
from app.schemas.system import SECRET_MASK, StorageSettingsInput, StorageSettingsOut, StorageTestResult


@dataclass(frozen=True)
class StorageConfig:
    backend: Literal["local", "s3"]
    upload_root: Path
    max_upload_mb: int
    s3_endpoint: str
    s3_bucket: str
    s3_region: str
    s3_access_key: str
    s3_secret_key: str
    s3_prefix: str
    s3_public_url: str
    s3_force_path_style: bool
    access_policy: Literal["public", "private"]
    presign_ttl_seconds: int

    @property
    def s3_configured(self) -> bool:
        return bool(self.s3_bucket and self.s3_access_key and self.s3_secret_key)

    @classmethod
    def from_settings(cls, settings: Settings) -> StorageConfig:
        return cls(
            backend=settings.storage_backend,
            upload_root=settings.upload_path,
            max_upload_mb=settings.max_upload_mb,
            s3_endpoint=settings.s3_endpoint.strip().rstrip("/"),
            s3_bucket=settings.s3_bucket.strip(),
            s3_region=settings.s3_region.strip() or "auto",
            s3_access_key=settings.s3_access_key.strip(),
            s3_secret_key=settings.s3_secret_key.strip(),
            s3_prefix=settings.s3_prefix.strip().strip("/"),
            s3_public_url=settings.s3_public_url.strip().rstrip("/"),
            s3_force_path_style=settings.s3_force_path_style,
            access_policy="public",
            presign_ttl_seconds=300,
        )

    @classmethod
    def from_row(cls, row: StorageSettings, upload_root: Path) -> StorageConfig:
        return cls(
            backend=cast(Literal["local", "s3"], row.backend),
            upload_root=upload_root,
            max_upload_mb=row.max_upload_mb,
            s3_endpoint=row.s3_endpoint,
            s3_bucket=row.s3_bucket,
            s3_region=row.s3_region,
            s3_access_key=row.s3_access_key,
            s3_secret_key=row.s3_secret_key,
            s3_prefix=row.s3_prefix,
            s3_public_url=row.s3_public_url,
            s3_force_path_style=row.s3_force_path_style,
            access_policy=cast(Literal["public", "private"], row.access_policy),
            presign_ttl_seconds=row.presign_ttl_seconds,
        )

    def to_out(self, updated_at: datetime) -> StorageSettingsOut:
        fields = {k: v for k, v in asdict(self).items() if k not in {"upload_root", "s3_secret_key"}}
        return StorageSettingsOut(
            **fields,
            s3_secret_key=SECRET_MASK if self.s3_secret_key else "",
            s3_configured=self.s3_configured,
            updated_at=updated_at,
        )

    def s3_key(self, stored_name: str) -> str:
        return f"{self.s3_prefix}/{stored_name}" if self.s3_prefix else stored_name

    def s3_public_base(self) -> str:
        if self.s3_public_url:
            return self.s3_public_url
        if self.s3_endpoint:
            return f"{self.s3_endpoint}/{self.s3_bucket}"
        host = "s3.amazonaws.com" if self.s3_region in {"auto", "us-east-1"} else f"s3.{self.s3_region}.amazonaws.com"
        return f"https://{self.s3_bucket}.{host}"


class MediaStorage(Protocol):
    async def put(self, stored_name: str, data: bytes, mime_type: str) -> None: ...

    async def read(self, stored_name: str) -> bytes | None: ...

    async def exists(self, stored_name: str) -> bool: ...

    async def delete(self, stored_name: str) -> None: ...

    def url(self, stored_name: str, base_url: str) -> str: ...


class LocalStorage:
    def __init__(self, root: Path) -> None:
        self._root = root

    async def put(self, stored_name: str, data: bytes, mime_type: str) -> None:
        self._root.mkdir(parents=True, exist_ok=True)
        (self._root / stored_name).write_bytes(data)

    async def read(self, stored_name: str) -> bytes | None:
        path = self._root / stored_name
        return path.read_bytes() if path.is_file() else None

    async def exists(self, stored_name: str) -> bool:
        return (self._root / stored_name).is_file()

    async def delete(self, stored_name: str) -> None:
        (self._root / stored_name).unlink(missing_ok=True)

    def url(self, stored_name: str, base_url: str) -> str:
        return f"{base_url.rstrip('/')}/uploads/{stored_name}"


class S3Storage:
    def __init__(self, config: StorageConfig) -> None:
        if not config.s3_configured:
            raise AppError(422, "S3 存储配置不完整：需填写 Bucket、AccessKey 与 SecretKey")
        self._config = config

    @cached_property
    def _client(self):
        config = self._config
        return boto3.client(
            "s3",
            endpoint_url=config.s3_endpoint or None,
            region_name=config.s3_region,
            aws_access_key_id=config.s3_access_key,
            aws_secret_access_key=config.s3_secret_key,
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path" if config.s3_force_path_style else "virtual"},
            ),
        )

    async def put(self, stored_name: str, data: bytes, mime_type: str) -> None:
        key = self._config.s3_key(stored_name)
        await asyncio.to_thread(self._client.put_object, Bucket=self._config.s3_bucket, Key=key, Body=data, ContentType=mime_type)

    async def read(self, stored_name: str) -> bytes | None:
        key = self._config.s3_key(stored_name)

        def _read() -> bytes | None:
            try:
                response = self._client.get_object(Bucket=self._config.s3_bucket, Key=key)
            except ClientError as exc:
                if exc.response.get("Error", {}).get("Code") in {"NoSuchKey", "NotFound", "404"}:
                    return None
                raise
            return response["Body"].read()

        return await asyncio.to_thread(_read)

    async def exists(self, stored_name: str) -> bool:
        key = self._config.s3_key(stored_name)

        def _exists() -> bool:
            try:
                self._client.head_object(Bucket=self._config.s3_bucket, Key=key)
                return True
            except ClientError as exc:
                if exc.response.get("Error", {}).get("Code") in {"NoSuchKey", "NotFound", "404"}:
                    return False
                raise

        return await asyncio.to_thread(_exists)

    async def delete(self, stored_name: str) -> None:
        key = self._config.s3_key(stored_name)
        await asyncio.to_thread(self._client.delete_object, Bucket=self._config.s3_bucket, Key=key)

    def presign_get(self, stored_name: str, ttl: int) -> str:
        return self._client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self._config.s3_bucket, "Key": self._config.s3_key(stored_name)},
            ExpiresIn=ttl,
        )

    def url(self, stored_name: str, base_url: str) -> str:
        return f"{self._config.s3_public_base()}/{self._config.s3_key(stored_name)}"


@lru_cache(maxsize=16)
def get_storage(config: StorageConfig, backend: str | None = None) -> MediaStorage:
    selected = backend or config.backend
    if selected == "s3":
        return S3Storage(config)
    return LocalStorage(config.upload_root)


def private_media_url(base_url: str, media_id: int) -> str:
    return f"{base_url.rstrip('/')}/api/public/media/{media_id}"


def media_url(config: StorageConfig, asset: Media, base_url: str) -> str:
    if asset.storage == "s3" and config.access_policy == "private":
        return private_media_url(base_url, asset.id)
    return get_storage(config, asset.storage).url(asset.stored_name, base_url)


def s3_private_redirect(config: StorageConfig, stored_name: str) -> tuple[str, str]:
    url = cast(S3Storage, get_storage(config, "s3")).presign_get(stored_name, config.presign_ttl_seconds)
    return url, f"private, max-age={max(0, config.presign_ttl_seconds - 60)}"


async def get_storage_row(session: AsyncSession, settings: Settings, *, persist: bool = False) -> StorageSettings:
    row = (await session.execute(select(StorageSettings).order_by(StorageSettings.id).limit(1))).scalar_one_or_none()
    if row is None:
        env = StorageConfig.from_settings(settings)
        row = StorageSettings(**{k: v for k, v in asdict(env).items() if k != "upload_root"})
        session.add(row)
        if persist:
            await session.commit()
            await session.refresh(row)
        else:
            await session.flush()
    return row


async def resolve_storage_config(session: AsyncSession, settings: Settings) -> StorageConfig:
    row = await get_storage_row(session, settings)
    return StorageConfig.from_row(row, settings.upload_path)


def config_from_input(body: StorageSettingsInput, saved_secret: str, upload_root: Path) -> StorageConfig:
    secret = saved_secret if not body.s3_secret_key or body.s3_secret_key == SECRET_MASK else body.s3_secret_key
    fields = body.model_dump(exclude={"rewrite_links", "s3_secret_key"})
    return StorageConfig(**fields, upload_root=upload_root, s3_secret_key=secret)


def apply_storage_input(row: StorageSettings, body: StorageSettingsInput) -> None:
    for key, value in body.model_dump(exclude={"rewrite_links", "s3_secret_key"}).items():
        setattr(row, key, value)
    if body.s3_secret_key and body.s3_secret_key != SECRET_MASK:
        row.s3_secret_key = body.s3_secret_key


async def test_s3_connection(config: StorageConfig) -> StorageTestResult:
    start = time.perf_counter()
    probe = f".dxhub-probe-{secrets.token_hex(8)}.txt"
    try:
        storage = get_storage(config, "s3")
        await storage.put(probe, b"dxhub storage probe", "text/plain")
        await storage.delete(probe)
        ok, message = True, "连接成功，读写权限正常"
    except AppError as exc:
        ok, message = False, exc.detail
    except Exception as exc:  # noqa: BLE001 — boto3 网络/鉴权错误统一转成可读摘要，不回显凭证
        code = exc.response.get("Error", {}).get("Code") if isinstance(exc, ClientError) else type(exc).__name__
        ok, message = False, f"连接失败：{code}"
    ms = int((time.perf_counter() - start) * 1000)
    if ok:
        message = f"{message}（{ms} ms）"
    return StorageTestResult(ok=ok, message=message, latency_ms=ms)
