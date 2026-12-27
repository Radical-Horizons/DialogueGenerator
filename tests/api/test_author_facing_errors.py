"""Une erreur métier levée sous l'API arrive à l'auteur avec son statut, son code et son message."""
from __future__ import annotations

from collections.abc import Iterator
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_config_service
from api.main import app
from core.errors import AuthorFacingError, INTERNAL_ERROR_MESSAGE, public_error_message
from core.llm.errors import AllLLMProvidersUnavailableError, LLMProviderError


@pytest.fixture
def raising_client() -> Iterator[tuple[TestClient, MagicMock]]:
    """Client dont le service de configuration lève ce que le test lui demande."""
    config_service = MagicMock()
    app.dependency_overrides[get_config_service] = lambda: config_service
    yield TestClient(app, raise_server_exceptions=False), config_service
    app.dependency_overrides.pop(get_config_service, None)


@pytest.mark.parametrize(
    ("error", "status", "code"),
    [
        (LLMProviderError(429), 429, "LLM_PROVIDER_ERROR"),
        (LLMProviderError(400), 502, "LLM_PROVIDER_ERROR"),
        (AllLLMProvidersUnavailableError("Le service est saturé."), 503, "ALL_LLM_PROVIDERS_UNAVAILABLE"),
        (AuthorFacingError("Refusé.", status_code=422, code="VALIDATION_ERROR"), 422, "VALIDATION_ERROR"),
    ],
)
def test_a_domain_error_crosses_a_route_unchanged(
    raising_client: tuple[TestClient, MagicMock], error: AuthorFacingError, status: int, code: str
) -> None:
    """Le ``except Exception`` de la route ne la change pas en erreur interne 500."""
    client, config_service = raising_client
    config_service.get_unity_dialogues_path.side_effect = error

    response = client.get("/api/v1/documents/scene-test")

    assert (response.status_code, response.json()["error"]["code"]) == (status, code)
    assert response.json()["error"]["message"] == str(error) == public_error_message(error)


def test_a_missing_unity_folder_names_its_setting(
    raising_client: tuple[TestClient, MagicMock],
) -> None:
    """Le refus d'un service garde le champ que l'interface montre."""
    client, config_service = raising_client
    config_service.get_unity_dialogues_path.return_value = None

    response = client.get("/api/v1/documents/scene-test")

    assert response.status_code == 422
    assert response.json()["error"]["details"] == {"field": "unity_dialogues_path"}


def test_other_exceptions_stay_in_the_logs_in_production(monkeypatch: pytest.MonkeyPatch) -> None:
    """Le texte d'une exception Python n'est montré qu'en développement."""
    error = PermissionError("[Errno 13] /srv/app/data/app.db")
    monkeypatch.setenv("ENVIRONMENT", "production")
    assert public_error_message(error) == INTERNAL_ERROR_MESSAGE
    monkeypatch.setenv("ENVIRONMENT", "development")
    assert "/srv/app" in public_error_message(error)
