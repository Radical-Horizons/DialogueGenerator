"""Les routes qui facturent vérifient droits et budget avant tout appel au modèle.

Régression (décembre 2026) : l'expansion d'arbre, la régénération, l'évaluation de qualité et
l'essai A/B créaient leur client sans regarder le budget mensuel, et l'expansion n'avait aucun
plafond (profondeur 6, 8 choix : près de 300 000 appels).
"""
from __future__ import annotations

from typing import Any, Iterator
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_cost_governance_service
from api.main import app
from api.routers import graph_expansion, graph_node_history, graph_quality, templates
from services.llm_pricing_service import LLMPricingService
from services.token_estimation_service import TokenEstimationService

GRAPH = "/api/v1/unity-dialogues/graph"

CONTEXTE = {"characters_full": ["char-alpha"], "locations_full": ["loc-alpha"]}

EXPANSION: dict[str, Any] = {
    "user_instructions": "Une rencontre courte.",
    "context_selections": CONTEXTE,
    "max_depth": 1,
    "max_choices": 2,
    "title": "Budget",
    "persist": False,
}
EVALUATION: dict[str, Any] = {
    "nodes": [{"id": "A", "type": "dialogueNode", "data": {"id": "A", "line": "Bonjour."}}],
    "edges": [],
}
REGENERATION: dict[str, Any] = {
    "dialogue_id": "jamais-enregistre",
    "new_instructions": "Plus sec.",
    "parent_node_id": "START",
    "parent_node_content": {"id": "START", "speaker": "PNJ", "line": "Bonjour.", "choices": []},
    "context_selections": CONTEXTE,
}


@pytest.fixture
def budget_epuise() -> Iterator[MagicMock]:
    """Service de budget qui refuse toute dépense."""
    service = MagicMock()
    service.check_budget.return_value = {
        "allowed": False,
        "percentage": 100.0,
        "warning": "Budget mensuel atteint",
    }
    app.dependency_overrides[get_cost_governance_service] = lambda: service
    yield service
    app.dependency_overrides.pop(get_cost_governance_service, None)


@pytest.fixture
def aucun_client_llm(monkeypatch: pytest.MonkeyPatch) -> MagicMock:
    """Espion : la fabrique de client ne doit pas être appelée par une requête refusée."""
    fabrique = MagicMock(side_effect=AssertionError("client LLM créé malgré le refus"))
    for module in (graph_expansion, graph_node_history, graph_quality, templates):
        monkeypatch.setattr(module, "create_llm_client_for_router", fabrique)
    return fabrique


@pytest.mark.p0
@pytest.mark.parametrize(
    "path,body",
    [
        (f"{GRAPH}/expand-tree", EXPANSION),
        (f"{GRAPH}/evaluate-dialogue-quality", EVALUATION),
        (f"{GRAPH}/nodes/NODE_A/regenerate", REGENERATION),
    ],
)
def test_budget_epuise_refuse_avant_tout_appel(
    client: TestClient,
    budget_epuise: MagicMock,
    aucun_client_llm: MagicMock,
    monkeypatch: pytest.MonkeyPatch,
    path: str,
    body: dict[str, Any],
) -> None:
    """429 et aucun client créé ; le budget a été interrogé avec un coût réel."""
    monkeypatch.setattr(graph_node_history, "_validate_dialogue_exists", lambda *_a, **_k: None)
    response = client.post(path, json=body)

    assert response.status_code == 429, response.text
    assert response.json()["error"]["code"] == "QUOTA_EXCEEDED"
    aucun_client_llm.assert_not_called()
    assert budget_epuise.check_budget.call_args.kwargs["estimated_cost"] > 0


def test_expansion_trop_grande_refusee(client: TestClient, aucun_client_llm: MagicMock) -> None:
    """Profondeur 6 à 8 choix est refusée, même en estimation."""
    response = client.post(
        f"{GRAPH}/expand-tree",
        json={**EXPANSION, "max_depth": 6, "max_choices": 8, "dry_run": True},
    )
    assert response.status_code == 422, response.text
    aucun_client_llm.assert_not_called()


def test_expansion_de_quatre_niveaux_a_quatre_choix_reste_permise(client: TestClient) -> None:
    """Le plafond laisse passer 341 appels, la plus grande taille utile."""
    response = client.post(
        f"{GRAPH}/expand-tree",
        json={**EXPANSION, "max_depth": 4, "max_choices": 4, "dry_run": True},
    )
    assert response.status_code == 200, response.text
    assert response.json()["llm_calls_estimated"] == 341


def test_estimation_d_un_arbre_compte_le_prompt_de_chaque_appel() -> None:
    """Le prompt complet repart à chaque appel ; il n'était compté qu'une fois."""
    token_service = MagicMock(spec=TokenEstimationService)
    token_service.estimate_tokens.return_value = (1_000, 100)
    pricing_service = MagicMock(spec=LLMPricingService)
    request_data = graph_expansion.ExpandTreeRequest(**{**EXPANSION, "max_depth": 2})

    graph_expansion._estimate_tree_cost_usd(
        request_data=request_data,
        config_service=MagicMock(),
        token_service=token_service,
        pricing_service=pricing_service,
    )

    assert pricing_service.calculate_cost.call_args.args[1:] == (7_000, 700)
