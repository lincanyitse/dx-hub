from __future__ import annotations

from app.main import create_app
from tests.contract_compare import diff_views, view
from tests.openapi_loader import load_contract


def _health_spec(*, use_ref: bool, operation_id: str = "getHealth") -> dict[str, object]:
    health = {
        "type": "object",
        "required": ["status", "database", "version"],
        "properties": {
            "status": {"type": "string", "enum": ["ok", "degraded"], "title": "ignored"},
            "database": {"type": "string", "enum": ["down", "up"]},
            "version": {"type": "string", "example": "0.1.0"},
        },
    }
    if use_ref:
        schema: dict[str, object] = {"$ref": "#/components/schemas/HealthResponse"}
        components: dict[str, object] = {"schemas": {"HealthResponse": health}}
    else:
        schema = health
        components = {}
    return {
        "paths": {
            "/api/v1/health": {
                "get": {
                    "operationId": operation_id,
                    "summary": "ignored",
                    "responses": {
                        "200": {
                            "description": "ok",
                            "content": {"application/json": {"schema": schema}},
                        },
                        "503": {
                            "description": "down",
                            "content": {"application/json": {"schema": schema}},
                        },
                    },
                }
            }
        },
        "components": components,
    }


def test_health_200_and_503_match_across_ref_styles() -> None:
    mismatches = diff_views(view(_health_spec(use_ref=True)), view(_health_spec(use_ref=False)))
    assert mismatches == []


def test_renamed_field_is_reported() -> None:
    generated = _health_spec(use_ref=False)
    properties = generated["paths"]["/api/v1/health"]["get"]["responses"]["200"]["content"][
        "application/json"
    ]["schema"]["properties"]
    properties["state"] = properties.pop("status")
    mismatches = diff_views(view(_health_spec(use_ref=True)), view(generated))
    assert mismatches
    assert any("status" in item or "state" in item for item in mismatches)


def test_changed_operation_id_is_reported() -> None:
    mismatches = diff_views(
        view(_health_spec(use_ref=True)),
        view(_health_spec(use_ref=False, operation_id="fetchHealth")),
    )
    assert any("operationId" in item for item in mismatches)


def test_missing_503_is_reported() -> None:
    generated = _health_spec(use_ref=False)
    del generated["paths"]["/api/v1/health"]["get"]["responses"]["503"]
    mismatches = diff_views(view(_health_spec(use_ref=True)), view(generated))
    assert any("503" in item for item in mismatches)


def test_nullable_union_shapes_match() -> None:
    left = {
        "paths": {
            "/widgets": {
                "get": {
                    "operationId": "listWidgets",
                    "responses": {
                        "200": {
                            "content": {
                                "application/json": {
                                    "schema": {
                                        "type": "object",
                                        "properties": {"note": {"type": ["string", "null"]}},
                                    }
                                }
                            }
                        }
                    },
                }
            }
        }
    }
    right = {
        "paths": {
            "/widgets": {
                "get": {
                    "operationId": "listWidgets",
                    "responses": {
                        "200": {
                            "content": {
                                "application/json": {
                                    "schema": {
                                        "type": "object",
                                        "properties": {
                                            "note": {
                                                "anyOf": [{"type": "string"}, {"type": "null"}],
                                                "format": "ignored",
                                            }
                                        },
                                    }
                                }
                            }
                        }
                    },
                }
            }
        }
    }
    assert diff_views(view(left), view(right)) == []


def test_running_app_matches_contract() -> None:
    mismatches = diff_views(view(load_contract()), view(create_app().openapi()))
    assert mismatches == [], "\n".join(mismatches)
