"""实现生成的 OpenAPI 与契约的一致性检查。"""

from __future__ import annotations

from app.main import create_app
from tests.contract_compare import diff_views, view
from tests.openapi_loader import load_contract

# /api/health 是部署探测接口，契约不对外承诺。
_IGNORED_PATHS = {"/api/health"}


def test_implementation_matches_contract() -> None:
    expected = view(load_contract())
    actual = view(create_app().openapi())
    for path in _IGNORED_PATHS:
        actual.pop((path, "get"), None)
    mismatches = diff_views(expected, actual)
    assert mismatches == [], "\n".join(mismatches)
