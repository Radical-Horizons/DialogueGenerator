"""Budget hors lot : un choix testé coûte un appel par issue vide, compté et opposé au budget.

Aucun appel LLM : l'orchestrateur est factice et l'estimation à tokens fixes.
"""
from __future__ import annotations

from typing import Any, Callable, Dict, Iterator
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import (
    get_config_service,
    get_context_builder,
    get_cost_governance_service,
    get_graph_node_orchestrator,
    get_graph_prompt_context_factory,
    get_llm_pricing_service,
    get_llm_usage_service,
    get_token_estimation_service,
)
from api.main import app
from api.routers.auth import get_current_user
from api.routers.graph_cost import _prompt_cache
from constants import ModelNames
from core.prompt.prompt_engine import SystemPromptMissingError
from services.token_estimation_service import expected_completion_tokens

BASE = "/api/v1/unity-dialogues/graph"
PROMPT_TOKENS = 12_500
WRITTEN_TOKENS = 800
# Le modèle par défaut raisonne : son raisonnement est facturé avec la réponse.
COMPLETION_TOKENS = expected_completion_tokens(WRITTEN_TOKENS, ModelNames.STANDARD)
ONE_CALL_USD = (PROMPT_TOKENS + COMPLETION_TOKENS) / 1_000_000

TESTED_CHOICE: Dict[str, Any] = {"text": "Convaincre.", "test": "Sociabilité+Rhétorique:8"}
PLAIN_CHOICE: Dict[str, Any] = {"text": "Partir."}

ON_TESTED_CHOICE: Dict[str, Any] = {
    "parent_node_id": "n0",
    "parent_node_content": {
        "speaker": "PNJ",
        "line": "Alors ?",
        "choices": [TESTED_CHOICE, PLAIN_CHOICE],
    },
    "target_choice_index": 0,
}
ON_TEST_NODE: Dict[str, Any] = {
    "parent_node_id": "test-node-n0-choice-0",
    "parent_node_content": {"type": "testNode", "test": TESTED_CHOICE["test"]},
}
ON_PLAIN_CHOICE: Dict[str, Any] = {**ON_TESTED_CHOICE, "target_choice_index": 1}
HALF_WRITTEN: Dict[str, Any] = {
    **TESTED_CHOICE,
    "testSuccessNode": "NODE_S",
    "testFailureNode": "NODE_F",
}
ON_HALF_WRITTEN_CHOICE: Dict[str, Any] = {
    **ON_TESTED_CHOICE,
    "parent_node_content": {"speaker": "PNJ", "line": "Alors ?", "choices": [HALF_WRITTEN]},
}
ON_HALF_WRITTEN_TEST_NODE: Dict[str, Any] = {
    **ON_TEST_NODE,
    "dialogue_nodes": [{"id": "n0", "speaker": "PNJ", "line": "Alors ?", "choices": [HALF_WRITTEN]}],
}

CASES = pytest.mark.parametrize(
    ("target", "calls"),
    [
        (ON_TESTED_CHOICE, 4),
        (ON_TEST_NODE, 4),
        (ON_HALF_WRITTEN_CHOICE, 2),
        (ON_HALF_WRITTEN_TEST_NODE, 2),
        (ON_PLAIN_CHOICE, 1),
    ],
    ids=["choix-testé", "barre-de-test", "choix-à-moitié", "barre-à-moitié", "choix-simple"],
)


def _provide(value: Any) -> Callable[[], Any]:
    """Override sans paramètre : FastAPI lirait un défaut comme un paramètre de requête."""
    return lambda: value


@pytest.fixture
def services() -> Iterator[Dict[str, MagicMock]]:
    """API avec estimation à tokens fixes, tarif linéaire et budget pilotable."""
    config = MagicMock()
    config.get_available_llm_models.return_value = []
    context_builder = MagicMock()
    context_builder.get_characters_names.return_value = []
    factory = MagicMock()
    factory.default_system_prompt.return_value = "système"
    factory.build.return_value.render.return_value = "prompt"
    tokens = MagicMock()
    tokens.estimate_tokens.return_value = (PROMPT_TOKENS, WRITTEN_TOKENS)
    pricing = MagicMock()
    pricing.calculate_cost.side_effect = lambda *args, **kwargs: (
        sum(args[1:3]) if args[1:] else kwargs["prompt_tokens"] + kwargs["completion_tokens"]
    ) / 1_000_000
    pricing.get_model_pricing.return_value = None
    cost = MagicMock()
    cost.check_budget.return_value = {
        "allowed": False,
        "percentage": 104.0,
        "warning": "Monthly quota reached",
    }
    orchestrator = MagicMock()
    orchestrator.generate = AsyncMock(side_effect=AssertionError("appel LLM non attendu"))

    overrides = {
        get_config_service: config,
        get_llm_usage_service: MagicMock(),
        get_context_builder: context_builder,
        get_graph_prompt_context_factory: factory,
        get_token_estimation_service: tokens,
        get_llm_pricing_service: pricing,
        get_cost_governance_service: cost,
        get_graph_node_orchestrator: orchestrator,
    }
    for dependency, value in overrides.items():
        app.dependency_overrides[dependency] = _provide(value)
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "writer-1",
        "username": "writer-1",
        "role": "writer",
        "is_active": True,
    }
    _prompt_cache.clear()
    try:
        yield {"cost": cost, "orchestrator": orchestrator, "factory": factory}
    finally:
        app.dependency_overrides.clear()
        _prompt_cache.clear()


def _body(target: Dict[str, Any]) -> Dict[str, Any]:
    return {**target, "user_instructions": "Continue.", "context_selections": {}}


@CASES
def test_estimate_counts_one_call_per_written_node(
    services: Dict[str, MagicMock], target: Dict[str, Any], calls: int
) -> None:
    """``estimate-cost`` annonce autant de prompts que d'appels."""
    response = TestClient(app).post(f"{BASE}/estimate-cost", json=_body(target))

    assert response.status_code == 200, response.text
    data = response.json()
    assert data["prompt_tokens"] == PROMPT_TOKENS * calls
    assert data["completion_tokens"] == COMPLETION_TOKENS * calls


@CASES
def test_generate_node_budget_is_checked_on_the_real_estimate(
    services: Dict[str, MagicMock], target: Dict[str, Any], calls: int
) -> None:
    """Le refus porte sur l'estimation réelle, pas sur le forfait, avant tout appel."""
    response = TestClient(app).post(f"{BASE}/generate-node", json=_body(target))

    assert response.status_code == 429, response.text
    assert services["cost"].check_budget.call_args.kwargs["estimated_cost"] == pytest.approx(
        calls * ONE_CALL_USD
    )
    assert not services["orchestrator"].generate.called


@pytest.mark.parametrize("route", ["estimate-cost", "generate-node", "generate-node/jobs"])
def test_a_missing_system_prompt_refuses_the_generation(services: Dict[str, MagicMock], route: str) -> None:
    """Sans prompt système, l'auteur lit quoi faire et aucun appel ne part ; le sien suffit."""
    services["factory"].default_system_prompt.side_effect = SystemPromptMissingError()

    refused = TestClient(app).post(f"{BASE}/{route}", json=_body(ON_PLAIN_CHOICE))
    own = TestClient(app).post(
        f"{BASE}/{route}", json={**_body(ON_PLAIN_CHOICE), "system_prompt_override": "Écris."}
    )

    assert refused.status_code == 503, refused.text
    error = refused.json()["error"]
    assert error["code"] == "SYSTEM_PROMPT_MISSING"
    assert "Réglages › Modèles et budget" in error["message"]
    assert own.status_code == (200 if route == "estimate-cost" else 429)
    assert not services["orchestrator"].generate.called
