"""Tests pour l'endpoint POST /api/v1/unity-dialogues/graph/estimate-cost."""
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from unittest.mock import MagicMock

from api.main import app
from api.dependencies import (
    get_config_service,
    get_llm_pricing_service,
)
from api.routers import graph_cost
from api.routers.graph_cost import _prompt_cache
from constants import ModelNames
from core.errors import AuthorFacingError
from services.configuration_service import ConfigurationService
from services.llm_cost_estimation import usd_to_eur
from services.llm_pricing_service import LLMPricingService
from services.token_estimation_service import INTENT_NOTE_COMPLETION_TOKENS, REASONING_TOKENS_BY_EFFORT


@pytest.fixture(autouse=True)
def clear_estimate_cache():
    """Vide le cache TTL entre chaque test pour éviter les faux positifs (M2)."""
    _prompt_cache.clear()
    yield
    _prompt_cache.clear()


@pytest.fixture
def mock_config_service():
    """Mock du ConfigurationService pour estimate-cost."""
    mock = MagicMock(spec=ConfigurationService)
    mock.get_available_llm_models.return_value = [
        {"api_identifier": "gpt-4o", "model_identifier": "gpt-4o"},
    ]
    return mock


@pytest.fixture
def pricing_config_path(tmp_path):
    """Fichier de prix temporaire pour tests prévisibles (gpt-4o + mistral pour comparaison)."""
    config_file = tmp_path / "llm_pricing.json"
    config_file.write_text("""{
  "models": {
    "gpt-4o": {
      "input_price_per_1M": 2.50,
      "output_price_per_1M": 10.00
    },
    "mistral-small-latest": {
      "input_price_per_1M": 0.10,
      "output_price_per_1M": 0.30
    }
  }
}""")
    return config_file


@pytest.fixture
def client(mock_config_service, pricing_config_path):
    """Client de test avec config et pricing injectés."""
    app.dependency_overrides[get_config_service] = lambda: mock_config_service
    app.dependency_overrides[get_llm_pricing_service] = lambda: LLMPricingService(
        config_path=pricing_config_path
    )
    # TokenEstimationService par défaut (pas de mock)
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture
def valid_estimate_body():
    """Body valide pour estimate-cost (aligné sur GenerateNodeRequest)."""
    return {
        "parent_node_id": "NODE_1",
        "parent_node_content": {
            "id": "NODE_1",
            "speaker": "PNJ",
            "line": "Bonjour.",
            "choices": [{"text": "Réponse A", "targetNode": None}],
        },
        "user_instructions": "Continue.",
        "context_selections": {},
        "generate_all_choices": False,
        "llm_model_identifier": "gpt-4o",
    }


def test_estimate_cost_returns_200_and_shape(client, valid_estimate_body):
    """POST /estimate-cost retourne 200 et le schéma de réponse attendu."""
    response = client.post(
        "/api/v1/unity-dialogues/graph/estimate-cost",
        json=valid_estimate_body,
    )
    assert response.status_code == 200
    data = response.json()
    assert "estimated_cost_eur" in data
    assert "prompt_tokens" in data
    assert "completion_tokens" in data
    assert "model_id" in data
    assert "provider" in data
    assert data["model_id"] == "gpt-4o"
    assert data["provider"] in ("openai", "mistral")
    assert isinstance(data["prompt_tokens"], int)
    assert isinstance(data["completion_tokens"], int)
    assert data["prompt_tokens"] >= 0
    assert data["completion_tokens"] >= 1
    assert isinstance(data["estimated_cost_eur"], (int, float))


def test_estimate_cost_batch_count(client, valid_estimate_body):
    """En generate_all_choices avec plusieurs choix, batch_count et breakdown présents."""
    valid_estimate_body["parent_node_content"]["choices"] = [
        {"text": "A", "targetNode": None},
        {"text": "B", "targetNode": None},
    ]
    valid_estimate_body["generate_all_choices"] = True
    response = client.post(
        "/api/v1/unity-dialogues/graph/estimate-cost",
        json=valid_estimate_body,
    )
    assert response.status_code == 200
    data = response.json()
    assert data.get("batch_count") == 2
    assert "per_node_breakdown" in data
    assert data["per_node_breakdown"] is not None
    assert len(data["per_node_breakdown"]) == 2


def test_estimate_cost_default_model(client, valid_estimate_body):
    """Sans llm_model_identifier, le modèle estimé est celui que ``generate-node`` appelle."""
    del valid_estimate_body["llm_model_identifier"]
    response = client.post(
        "/api/v1/unity-dialogues/graph/estimate-cost",
        json=valid_estimate_body,
    )
    assert response.status_code == 200
    assert response.json()["model_id"] == ModelNames.STANDARD


def test_estimate_cost_unknown_model_returns_zero_cost(client, valid_estimate_body):
    """Modèle absent du pricing → coût 0.0, pas de 500 (L3)."""
    valid_estimate_body["llm_model_identifier"] = "modele-inexistant"
    response = client.post(
        "/api/v1/unity-dialogues/graph/estimate-cost",
        json=valid_estimate_body,
    )
    assert response.status_code == 200
    data = response.json()
    assert data["estimated_cost_eur"] == 0.0


def test_estimate_cost_provider_comparison_present(client, valid_estimate_body):
    """La réponse contient les champs de comparaison inter-providers (AC #3)."""
    response = client.post(
        "/api/v1/unity-dialogues/graph/estimate-cost",
        json=valid_estimate_body,
    )
    assert response.status_code == 200
    data = response.json()
    assert "alternative_provider" in data
    assert "alternative_cost_eur" in data
    assert "cost_difference_pct" in data
    assert data["alternative_provider"] == "mistral"
    assert isinstance(data["cost_difference_pct"], float)


def test_estimate_cost_eur_is_converted_from_usd(client, valid_estimate_body):
    """Le coût EUR est inférieur au coût USD brut (facteur 0.92 appliqué — H2)."""
    response = client.post(
        "/api/v1/unity-dialogues/graph/estimate-cost",
        json=valid_estimate_body,
    )
    assert response.status_code == 200
    data = response.json()
    tokens_in = data["prompt_tokens"]
    tokens_out = data["completion_tokens"]
    # Calcul USD brut gpt-4o : 2.50/1M input + 10.00/1M output
    cost_usd = (tokens_in / 1_000_000) * 2.50 + (tokens_out / 1_000_000) * 10.00
    cost_eur_expected = round(cost_usd * 0.92, 6)
    assert abs(data["estimated_cost_eur"] - cost_eur_expected) < 1e-5
    assert usd_to_eur(data["estimated_cost_usd"]) == data["estimated_cost_eur"]


def test_estimate_cost_single_test_outcome(client, valid_estimate_body):
    """Story 20.8 lot B : une issue visée compte 1 appel, un test vide en compte 4."""
    valid_estimate_body["parent_node_content"]["choices"] = [
        {"text": "Convaincre", "test": "Raison+Rhétorique:8", "targetNode": "END"},
    ]
    valid_estimate_body["target_choice_index"] = 0
    url = "/api/v1/unity-dialogues/graph/estimate-cost"

    all_outcomes = client.post(url, json=valid_estimate_body).json()
    one = client.post(url, json={**valid_estimate_body, "target_outcome": "failure"}).json()

    assert all_outcomes["batch_count"] == 4
    assert one["batch_count"] is None
    assert one["prompt_tokens"] < all_outcomes["prompt_tokens"]


def test_estimate_cost_rejects_unknown_outcome(client, valid_estimate_body):
    """Une issue inconnue est refusée par le schéma."""
    response = client.post(
        "/api/v1/unity-dialogues/graph/estimate-cost",
        json={**valid_estimate_body, "target_outcome": "draw"},
    )
    assert response.status_code == 422


def test_estimate_cost_batch_skips_intended_end(client, valid_estimate_body):
    """Lot de choix : une réponse en fin voulue n'est ni écrite ni comptée."""
    valid_estimate_body["parent_node_content"]["choices"] = [
        {"text": "A", "targetNode": None},
        {"text": "B", "targetNode": None},
        {"text": "Partir", "targetNode": "END", "intendedEnd": True},
    ]
    valid_estimate_body["generate_all_choices"] = True
    data = client.post(
        "/api/v1/unity-dialogues/graph/estimate-cost", json=valid_estimate_body
    ).json()
    assert data["batch_count"] == 2


def _completion_tokens(client, body, **changes):
    response = client.post(
        "/api/v1/unity-dialogues/graph/estimate-cost",
        json={**body, "llm_model_identifier": "gpt-6.1-terra", **changes},
    )
    assert response.status_code == 200, response.text
    return response.json()["completion_tokens"]


def test_estimate_cost_follows_reasoning_effort(client, valid_estimate_body):
    """Le raisonnement est facturé avec la réponse : l'estimation suit l'effort choisi."""
    without = _completion_tokens(client, valid_estimate_body, reasoning_effort="none")

    for effort, tokens in REASONING_TOKENS_BY_EFFORT.items():
        assert _completion_tokens(client, valid_estimate_body, reasoning_effort=effort) == without + tokens


def test_estimate_cost_counts_intent_notes(client, mock_config_service, valid_estimate_body):
    """Notes demandées, ou ouvertes par défaut au serveur : la note s'ajoute à la réponse estimée."""
    mock_config_service.get_llm_setting.return_value = False
    without = _completion_tokens(client, valid_estimate_body)
    assert _completion_tokens(client, valid_estimate_body, intent_notes=True) == (
        without + INTENT_NOTE_COMPLETION_TOKENS
    )

    mock_config_service.get_llm_setting.return_value = True
    assert _completion_tokens(client, valid_estimate_body) == without + INTENT_NOTE_COMPLETION_TOKENS
    assert _completion_tokens(client, valid_estimate_body, intent_notes=False) == without


@pytest.mark.parametrize("route", ["estimate-cost", "prompt-preview"])
@pytest.mark.parametrize(
    ("raised", "status_code", "code"),
    [
        (HTTPException(status_code=403, detail="Lecture seule en invité."), 403, "AUTHORIZATION_ERROR"),
        (AuthorFacingError("Scène trop longue.", status_code=422, code="SCENE_TOO_LONG"), 422, "SCENE_TOO_LONG"),
        (ValueError("contexte de génération non résolu"), 500, "INTERNAL_ERROR"),
        (RuntimeError("panne"), 500, "INTERNAL_ERROR"),
    ],
    ids=["interdit", "cause écrite", "valeur interne", "imprévu"],
)
def test_a_written_cause_reaches_the_author(
    client, valid_estimate_body, monkeypatch, route, raised, status_code, code
):
    """Une cause écrite pour l'auteur passe telle quelle ; tout le reste demeure une erreur interne."""
    monkeypatch.setattr(graph_cost, "build_request_prompt", MagicMock(side_effect=raised))

    response = client.post(f"/api/v1/unity-dialogues/graph/{route}", json=valid_estimate_body)

    error = response.json()["error"]
    assert (response.status_code, error["code"]) == (status_code, code)
    if status_code != 500:
        assert error["message"] == str(raised.detail)
