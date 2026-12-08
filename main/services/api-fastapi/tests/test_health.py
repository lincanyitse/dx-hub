from __future__ import annotations

from fastapi.testclient import TestClient

from app.api.v1.health import database_is_up
from app.main import create_app
from tests.openapi_loader import schema_validator


def test_health_ok_returns_health_response() -> None:
    app = create_app()

    async def database_up() -> bool:
        return True

    app.dependency_overrides[database_is_up] = database_up
    response = TestClient(app).get("/api/v1/health")

    assert response.status_code == 200
    body = response.json()
    schema_validator("HealthResponse").validate(body)
    assert body == {"status": "ok", "database": "up", "version": "0.1.0"}
    assert "code" not in body


def test_health_reports_database_down_without_error_envelope() -> None:
    app = create_app()

    async def database_down() -> bool:
        return False

    app.dependency_overrides[database_is_up] = database_down
    response = TestClient(app).get("/api/v1/health")

    assert response.status_code == 503
    body = response.json()
    schema_validator("HealthResponse").validate(body)
    assert body["status"] == "degraded"
    assert body["database"] == "down"
    assert body["version"] == "0.1.0"
    assert "code" not in body
