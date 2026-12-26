"""Les routes qui facturent vérifient droits et budget avant tout appel au modèle.

Régression (décembre 2026) : l'expansion d'arbre, l'évaluation de qualité et l'essai A/B
créaient leur client sans regarder le budget mensuel, et l'expansion n'avait aucun
plafond (profondeur 6, 8 choix : près de 300 000 appels). L'ouverture d'une scène n'était
jugée que sur un forfait, quel que soit son prompt.
"""
from __future__ import annotations

from typing import Any, Iterator
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_cost_governance_service
from api.main import app
from api.middleware.cost_governance import CostGovernanceMiddleware
from api.routers import graph_expansion, graph_generation_stream, graph_quality, templates
from api.schemas.generation_jobs import GenerationJobResponse
from api.services.generation_job_manager import GenerationJobManager
from factories.llm_factory import LLMClientFactory
from services.llm_cost_estimation import usd_to_eur
from services.llm_pricing_service import LLMPricingService
from services.token_estimation_service import (
    DEFAULT_COMPLETION_TOKENS_PER_NODE,
    REASONING_TOKENS_BY_EFFORT,
    TokenEstimationService,
    expected_completion_tokens,
)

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
OPENING: dict[str, Any] = {
    "user_instructions": "Une rencontre courte.",
    "context_selections": CONTEXTE,
    "llm_model_identifier": "gpt-6.1-terra",
}
JOB_LANCE = GenerationJobResponse(job_id="job-1", stream_url="/flux")
EVALUATION: dict[str, Any] = {
    "nodes": [{"id": "A", "type": "dialogueNode", "data": {"id": "A", "line": "Bonjour."}}],
    "edges": [],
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
    for module in (graph_expansion, graph_quality, templates):
        monkeypatch.setattr(module, "create_llm_client_for_router", fabrique)
    monkeypatch.setattr(LLMClientFactory, "create_client", fabrique)
    monkeypatch.setattr(LLMClientFactory, "create_client_with_fallback", fabrique)
    return fabrique


@pytest.mark.p0
@pytest.mark.parametrize(
    "path,body",
    [
        (f"{GRAPH}/expand-tree", EXPANSION),
        (f"{GRAPH}/evaluate-dialogue-quality", EVALUATION),
        (f"{GRAPH}/opening/jobs", OPENING),
    ],
)
def test_budget_epuise_refuse_avant_tout_appel(
    client: TestClient,
    budget_epuise: MagicMock,
    aucun_client_llm: MagicMock,
    path: str,
    body: dict[str, Any],
) -> None:
    """429 et aucun client créé ; le budget a été interrogé avec un coût réel."""
    response = client.post(path, json=body)

    assert response.status_code == 429, response.text
    assert response.json()["error"]["code"] == "QUOTA_EXCEEDED"
    aucun_client_llm.assert_not_called()
    assert budget_epuise.check_budget.call_args.kwargs["estimated_cost"] > 0


def test_ouverture_refusee_ne_cree_aucun_job(
    client: TestClient, budget_epuise: MagicMock, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Le refus précède le job : rien à suivre ni à annuler."""
    create_job = MagicMock()
    monkeypatch.setattr(GenerationJobManager, "create_job", create_job)

    assert client.post(f"{GRAPH}/opening/jobs", json=OPENING).status_code == 429
    create_job.assert_not_called()


def test_ouverture_estimee_sur_son_prompt_et_non_au_forfait(
    client: TestClient, budget_epuise: MagicMock, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Le budget n'est interrogé qu'une fois, avec le coût du prompt que l'ouverture enverra."""
    pre_filter = MagicMock(side_effect=AssertionError("forfait du middleware interrogé"))
    monkeypatch.setattr(CostGovernanceMiddleware, "_estimate_cost", pre_filter)

    def estimated_cost(**changes: Any) -> float:
        budget_epuise.check_budget.reset_mock()
        response = client.post(f"{GRAPH}/opening/jobs", json={**OPENING, **changes})
        assert response.status_code == 429, response.text
        budget_epuise.check_budget.assert_called_once()
        return budget_epuise.check_budget.call_args.kwargs["estimated_cost"]

    pricing = LLMPricingService()
    base = estimated_cost()
    longer = estimated_cost(user_instructions=OPENING["user_instructions"] + " encore" * 4_000)
    assert longer - base >= pricing.calculate_cost("gpt-6.1-terra", 4_000, 0)
    with_system_prompt = estimated_cost(system_prompt_override=" encore" * 4_000)
    assert with_system_prompt - base > pricing.calculate_cost("gpt-6.1-terra", 3_000, 0)
    expected = expected_completion_tokens(DEFAULT_COMPLETION_TOKENS_PER_NODE, "gpt-6.1-terra")
    assert base - estimated_cost(max_completion_tokens=100) == pytest.approx(
        pricing.calculate_cost("gpt-6.1-terra", 0, expected - 100)
    )
    assert estimated_cost(reasoning_effort="max") - base == pytest.approx(
        pricing.calculate_cost(
            "gpt-6.1-terra", 0, REASONING_TOKENS_BY_EFFORT["max"] - REASONING_TOKENS_BY_EFFORT["medium"]
        )
    )


@pytest.mark.parametrize(
    "changes",
    [
        {},
        {"system_prompt_override": " encore" * 4_000},
        {"max_context_tokens": 10_000, "reasoning_effort": "max"},
        {"max_completion_tokens": 100, "scene_type": "first_meeting"},
    ],
    ids=["reglages-par-defaut", "prompt-systeme-long", "budget-court-raisonnement-max", "reponse-courte"],
)
def test_ouverture_annoncee_au_cout_oppose_au_budget(
    client: TestClient, budget_epuise: MagicMock, aucun_client_llm: MagicMock, changes: dict[str, Any]
) -> None:
    """L'auteur lit, avant de générer, le montant même que le budget refuse.

    L'annonce venait d'un second constructeur : sans prompt système et à longueur de réponse fixe.
    """
    body = {**OPENING, **changes}

    announced = client.post(f"{GRAPH}/opening/estimate-cost", json=body)
    budget_epuise.check_budget.assert_not_called()
    refused = client.post(f"{GRAPH}/opening/jobs", json=body)

    assert announced.status_code == 200, announced.text
    assert refused.status_code == 429, refused.text
    opposed = budget_epuise.check_budget.call_args.kwargs["estimated_cost"]
    assert announced.json()["estimated_cost_usd"] == opposed
    assert announced.json()["estimated_cost_eur"] == usd_to_eur(opposed) > 0
    aucun_client_llm.assert_not_called()


@pytest.mark.parametrize("route", ["estimate-cost", "jobs"])
def test_ouverture_sans_personnage_n_est_ni_chiffree_ni_lancee(client: TestClient, route: str) -> None:
    """Une demande que la génération refuse n'annonce pas de coût."""
    response = client.post(f"{GRAPH}/opening/{route}", json={**OPENING, "context_selections": {}})

    assert response.status_code == 422, response.text


@pytest.mark.parametrize("longueur_maximale", [None, 64_000])
def test_ouverture_auto_passe_loin_du_plafond(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
    longueur_maximale: int | None,
) -> None:
    """La longueur maximale (celle du modèle sur AUTO) ne compte pas comme une réponse attendue.

    Comptée en entier sur Sol, elle vaudrait 0,64 $ à elle seule et refuserait un auteur à qui il
    reste 0,20 $.
    """
    budget = MagicMock()
    budget.check_budget.side_effect = lambda *, user_id, estimated_cost: {
        "allowed": estimated_cost < 0.2,
        "percentage": 98.0,
        "warning": "Budget mensuel atteint",
    }
    app.dependency_overrides[get_cost_governance_service] = lambda: budget
    monkeypatch.setattr(graph_generation_stream, "_launch_job", MagicMock(return_value=JOB_LANCE))
    try:
        response = client.post(
            f"{GRAPH}/opening/jobs",
            json={**OPENING, "llm_model_identifier": "gpt-6.2-sol", "max_completion_tokens": longueur_maximale},
        )
    finally:
        app.dependency_overrides.pop(get_cost_governance_service, None)

    assert response.status_code == 202, response.text
    budget.check_budget.assert_called_once()
    assert 0 < budget.check_budget.call_args.kwargs["estimated_cost"] < 0.2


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

    reasoning = REASONING_TOKENS_BY_EFFORT["medium"]
    assert pricing_service.calculate_cost.call_args.args[1:] == (7_000, 7 * (100 + reasoning))
