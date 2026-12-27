"""Tests handler global APIException (redaction prod)."""

from __future__ import annotations

import asyncio
import json
from typing import Any
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException
from fastapi.responses import JSONResponse

from api.exceptions import InternalServerException, NotFoundException, ValidationException
from core.errors import INTERNAL_ERROR_MESSAGE
from core.llm.errors import AllLLMProvidersUnavailableError
from api.main import (
    REFUSED_VALUE_MESSAGE,
    api_exception_handler,
    app,
    http_exception_handler,
    unreadable_budget_handler,
)
from services.repositories.cost_budget_repository import CostBudgetUnreadableError


def test_api_exception_handler_redacts_internal_details_in_production(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("ENVIRONMENT", "production")
    request = MagicMock()
    request.state.request_id = "req-1"
    exc = InternalServerException(
        message="Erreur interne",
        details={"error": "boom"},
        request_id="req-1",
    )

    response = asyncio.run(api_exception_handler(request, exc))

    payload = json.loads(response.body.decode("utf-8"))
    assert payload["error"]["details"] == {}


def test_api_exception_handler_keeps_internal_details_in_development(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("ENVIRONMENT", "development")
    request = MagicMock()
    request.state.request_id = "req-1"
    exc = InternalServerException(
        message="Erreur interne",
        details={"error": "boom"},
        request_id="req-1",
    )

    response = asyncio.run(api_exception_handler(request, exc))

    payload = json.loads(response.body.decode("utf-8"))
    assert payload["error"]["details"] == {"error": "boom"}


def test_api_exception_handler_keeps_non_internal_details_in_production(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("ENVIRONMENT", "production")
    request = MagicMock()
    request.state.request_id = "req-2"
    exc = ValidationException(message="Refusé", details={"field": "titre"}, request_id="req-2")

    assert _error(asyncio.run(api_exception_handler(request, exc)))["details"] == {"field": "titre"}


def test_a_missing_resource_is_named_once_and_in_french() -> None:
    """Sans ``details`` : l'interface les recopie sous le message, qui dit déjà tout."""
    exc = NotFoundException(resource_type="Scène", resource_id="port_brumeux")

    error = _error(asyncio.run(api_exception_handler(_request(), exc)))

    assert (error["message"], error["details"]) == ("Scène introuvable.", {})


def _request(request_id: str = "req-9") -> MagicMock:
    request = MagicMock()
    request.state.request_id = request_id
    return request


def _error(response: JSONResponse) -> dict[str, Any]:
    return json.loads(response.body.decode("utf-8"))["error"]


def test_internal_exception_text_is_hidden_in_production_and_logged(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """Le texte d'une exception interne part au journal avec le ``request_id``, jamais au client."""
    exc = InternalServerException(
        message="[Errno 13] /srv/app/data/app.db", details={"error": "sqlite"}, request_id="req-9"
    )
    monkeypatch.setenv("ENVIRONMENT", "production")
    caplog.clear()

    error = _error(asyncio.run(api_exception_handler(_request(), exc)))

    assert error == {
        "code": "INTERNAL_ERROR",
        "message": INTERNAL_ERROR_MESSAGE,
        "details": {},
        "request_id": "req-9",
    }
    logged = caplog.text
    assert "req-9" in logged and "/srv/app/data/app.db" in logged and "sqlite" in logged

    monkeypatch.setenv("ENVIRONMENT", "development")
    assert _error(asyncio.run(api_exception_handler(_request(), exc)))["message"] == "[Errno 13] /srv/app/data/app.db"


def test_provider_error_keeps_its_message_in_production(monkeypatch: pytest.MonkeyPatch) -> None:
    """Un 5xx à code métier (fournisseur LLM) garde le message que l'interface lit."""
    monkeypatch.setenv("ENVIRONMENT", "production")
    exc = AllLLMProvidersUnavailableError(message="Limite du fournisseur atteinte")

    error = _error(asyncio.run(api_exception_handler(_request(), exc)))

    assert (error["code"], error["message"]) == (
        "ALL_LLM_PROVIDERS_UNAVAILABLE",
        "Limite du fournisseur atteinte",
    )


def test_plain_http_500_text_is_hidden_in_production(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """``HTTPException(500, detail=str(e))`` : même règle, un 4xx garde son message métier."""
    exc = HTTPException(status_code=500, detail="Error loading preset: /srv/app/data/presets")
    monkeypatch.setenv("ENVIRONMENT", "production")

    error = _error(asyncio.run(http_exception_handler(_request(), exc)))

    assert error["message"] == INTERNAL_ERROR_MESSAGE
    assert "/srv/app/data/presets" in caplog.text and "req-9" in caplog.text
    business = HTTPException(status_code=409, detail="Username déjà utilisé")
    assert _error(asyncio.run(http_exception_handler(_request(), business)))["message"] == "Username déjà utilisé"

    monkeypatch.setenv("ENVIRONMENT", "development")
    assert "/srv/app" in _error(asyncio.run(http_exception_handler(_request(), exc)))["message"]


@pytest.mark.parametrize(
    ("detail", "expected"),
    [
        (
            {"code": "canonical_revision_required", "message": "Déjà pris.", "document_id": "forgeron"},
            {"code": "canonical_revision_required", "message": "Déjà pris.", "details": {"document_id": "forgeron"}},
        ),
        (
            {"code": "revision_stale", "expected_revision": 4, "request_id": "req-9"},
            {
                "code": "revision_stale",
                "message": "La demande a été refusée par le serveur.",
                "details": {"expected_revision": 4},
            },
        ),
        ({"message": "Sans code."}, {"code": "CONFLICT", "message": "Sans code.", "details": {}}),
        ("Texte simple", {"code": "CONFLICT", "message": "Texte simple", "details": {}}),
        (
            [{"msg": "champ requis"}],
            {"code": "CONFLICT", "message": REFUSED_VALUE_MESSAGE, "details": {"detail": [{"msg": "champ requis"}]}},
        ),
    ],
)
def test_http_exception_detail_shapes(detail: Any, expected: dict[str, Any]) -> None:
    """Un détail en dictionnaire donne son code et son message, jamais sa représentation Python."""
    response = asyncio.run(http_exception_handler(_request(), HTTPException(status_code=409, detail=detail)))

    assert response.status_code == 409
    assert _error(response) == {**expected, "request_id": "req-9"}


def test_unreadable_budget_says_why_the_call_is_blocked(monkeypatch: pytest.MonkeyPatch) -> None:
    """Budget illisible hors du middleware : même message que lui, chemin du fichier au journal."""
    monkeypatch.setenv("ENVIRONMENT", "production")
    request = MagicMock()
    request.state.request_id = "req-9"

    response = asyncio.run(
        unreadable_budget_handler(request, CostBudgetUnreadableError("Budgets LLM illisibles dans /opt/x.json"))
    )

    error = json.loads(response.body.decode("utf-8"))["error"]
    assert response.status_code == 500
    assert error["code"] == "BUDGET_CHECK_ERROR"
    assert error["message"].startswith("Budget illisible")
    assert error["details"] == {}
    assert error["request_id"] == "req-9"
    assert app.exception_handlers[CostBudgetUnreadableError] is unreadable_budget_handler
