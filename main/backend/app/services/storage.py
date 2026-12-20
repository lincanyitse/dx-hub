"""媒体存储抽象：本地磁盘与 S3 兼容对象存储。"""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Protocol

import boto3
from botocore.client import Config
from botocore.exceptions import ClientError

from app.core.config import Settings
from app.core.errors import AppError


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
    def __init__(self, settings: Settings) -> None:
        if not settings.s3_bucket or not settings.s3_access_key or not settings.s3_secret_key:
            raise AppError(500, "S3 存储配置不完整：需设置 S3_BUCKET、S3_ACCESS_KEY、S3_SECRET_KEY")
        self._bucket = settings.s3_bucket
        self._prefix = settings.s3_prefix.strip("/")
        self._public_url = settings.s3_public_url.rstrip("/")
        self._endpoint = settings.s3_endpoint.rstrip("/")
        self._region = settings.s3_region or "auto"
        self._client = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint or None,
            region_name=self._region,
            aws_access_key_id=settings.s3_access_key,
            aws_secret_access_key=settings.s3_secret_key,
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path" if settings.s3_force_path_style else "virtual"},
            ),
        )

    def _key(self, stored_name: str) -> str:
        return f"{self._prefix}/{stored_name}" if self._prefix else stored_name

    async def put(self, stored_name: str, data: bytes, mime_type: str) -> None:
        await asyncio.to_thread(self._client.put_object, Bucket=self._bucket, Key=self._key(stored_name), Body=data, ContentType=mime_type)

    async def read(self, stored_name: str) -> bytes | None:
        def _read() -> bytes | None:
            try:
                response = self._client.get_object(Bucket=self._bucket, Key=self._key(stored_name))
            except ClientError as exc:
                if exc.response.get("Error", {}).get("Code") in {"NoSuchKey", "NotFound", "404"}:
                    return None
                raise
            return response["Body"].read()

        return await asyncio.to_thread(_read)

    async def exists(self, stored_name: str) -> bool:
        def _exists() -> bool:
            try:
                self._client.head_object(Bucket=self._bucket, Key=self._key(stored_name))
                return True
            except ClientError as exc:
                if exc.response.get("Error", {}).get("Code") in {"NoSuchKey", "NotFound", "404"}:
                    return False
                raise

        return await asyncio.to_thread(_exists)

    async def delete(self, stored_name: str) -> None:
        await asyncio.to_thread(self._client.delete_object, Bucket=self._bucket, Key=self._key(stored_name))

    def url(self, stored_name: str, base_url: str) -> str:
        key = self._key(stored_name)
        if self._public_url:
            return f"{self._public_url}/{key}"
        if self._endpoint:
            return f"{self._endpoint}/{self._bucket}/{key}"
        host = "s3.amazonaws.com" if self._region in {"auto", "us-east-1"} else f"s3.{self._region}.amazonaws.com"
        return f"https://{self._bucket}.{host}/{key}"


def get_storage(settings: Settings, backend: str | None = None) -> MediaStorage:
    selected = backend or settings.storage_backend
    if selected == "s3":
        return S3Storage(settings)
    return LocalStorage(settings.upload_path)
