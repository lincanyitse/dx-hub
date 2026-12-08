from __future__ import annotations

import asyncio
import os

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.session import reset_engine
from app.main import create_app
from app.services.health import probe_database
from tests.openapi_loader import schema_validator


def test_unknown_path_uses_error_envelope() -> None:
    response = TestClient(create_app()).get("/api/v1/missing")

    assert response.status_code == 404
    body = response.json()
    schema_validator("ErrorResponse").validate(body)
    assert body["code"] == "not_found"
    assert body["message"]


def test_validation_error_uses_error_envelope() -> None:
    app = create_app()

    @app.get("/api/v1/_test/echo")
    def echo(q: int) -> dict[str, int]:
        return {"q": q}

    response = TestClient(app).get("/api/v1/_test/echo")

    assert response.status_code == 422
    body = response.json()
    schema_validator("ErrorResponse").validate(body)
    assert body["code"] == "validation_error"
    assert body["details"] == [{"field": "q", "message": body["details"][0]["message"]}]


@pytest.mark.integration
def test_health_against_configured_database() -> None:
    if not os.environ.get("DATABASE_URL"):
        pytest.skip("DATABASE_URL is not set")
    get_settings.cache_clear()
    reset_engine()
    reachable = asyncio.run(probe_database(get_settings()))
    if not reachable:
        pytest.skip("DATABASE_URL is not reachable")

    response = TestClient(create_app()).get("/api/v1/health")
    assert response.status_code == 200
    assert response.json()["database"] == "up"
