"""Tests API A/B templates (Story 6.7 — matrice I/O)."""
from __future__ import annotations

import asyncio
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, Iterator
from unittest.mock import AsyncMock, MagicMock, Mock
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from api.dependencies import (
    get_cost_governance_service,
    get_dialogue_tree_expansion_service,
    get_graph_prompt_context_factory,
    get_llm_pricing_service,
    get_llm_quality_judge_service,
    get_template_ab_test_job_manager,
    get_template_ab_testing_service,
    get_template_service,
    get_token_estimation_service,
)
from core.errors import INTERNAL_ERROR_MESSAGE
from api.main import app
from api.routers.auth import get_current_user
from models.dialogue_quality import (
    DialogueQualityCriterionDetail,
    EvaluateDialogueQualityResponse,
)
from api.services.template_ab_test_job_manager import TemplateABTestJobManager
from constants import ModelNames
from core.llm.answers import UnusableAnswer, UnusableReason
from core.llm.llm_client import ILLMClient
from models.llm_usage import LLMUsageRecord
from models.dialogue_structure.unity_dialogue_node import UnityDialogueGenerationResponse
from services.dialogue_tree_expansion_service import (
    DialogueTreeExpansionService,
    TreeExpansionError,
    TreeExpansionResult,
)
from services.graph_node_orchestrator import GraphNodeOrchestrator
from services.llm_cost_estimation import USD_TO_EUR_RATE
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_service import LLMUsageService
from services.preset_service import PresetService
from services.repositories.llm_usage_repository import FileLLMUsageRepository
from services.template_ab_testing_service import (
    AB_TEST_USAGE_ENDPOINT,
    INTERRUPTED_MESSAGE,
    TemplateABTestingService,
)
from services.template_service import TemplateService
from services.token_estimation_service import expected_completion_tokens


def _sample_create_payload(**overrides: Any) -> Dict[str, Any]:
    """Payload POST custom avec lieu + brief."""
    payload: Dict[str, Any] = {
        "name": "Template A/B",
        "description": "Desc",
        "category": "Confrontation",
        "icon": "⚔️",
        "configuration": {
            "characters": ["char-alpha"],
            "locations": ["loc-alpha"],
            "region": "loc-alpha",
            "sceneType": "Generic",
            "instructions": "Brief A/B",
        },
    }
    payload.update(overrides)
    return payload


def _user(user_id: str, role: str = "writer") -> dict[str, object]:
    """Identité active pour override ``get_current_user``."""
    return {
        "id": user_id,
        "username": user_id,
        "role": role,
        "is_active": True,
    }


def _judge_response(score: int) -> EvaluateDialogueQualityResponse:
    """Rapport juge 4.7 minimal."""
    criteria = [
        DialogueQualityCriterionDetail(
            criterion_id="narrative_coherence",
            label="Cohérence narrative",
            score=score,
        ),
        DialogueQualityCriterionDetail(
            criterion_id="characterization",
            label="Caractérisation",
            score=score,
        ),
        DialogueQualityCriterionDetail(
            criterion_id="agency",
            label="Agentivité",
            score=score,
        ),
        DialogueQualityCriterionDetail(
            criterion_id="style",
            label="Style",
            score=score,
        ),
    ]
    return EvaluateDialogueQualityResponse(
        overall_score=score,
        score_variance_note="Variance ±1",
        criteria=criteria,
        model_id="dummy",
        provider="dummy",
    )


def _tree_result() -> TreeExpansionResult:
    """Arbre Unity minimal convertible en graphe."""
    return TreeExpansionResult(
        document={
            "schemaVersion": "1.2.0",
            "nodes": [
                {
                    "id": "START",
                    "speaker": "PNJ",
                    "line": "Bonjour.",
                    "choices": [],
                }
            ],
        },
        node_count=1,
        llm_calls=1,
        levels_expanded=1,
    )


@pytest.fixture
def mock_context_builder() -> Mock:
    """ContextBuilder mocké avec IDs génériques."""
    from services.gdd_loader import GDDData
    from services.gdd_name_resolver import GddNameResolver

    gdd_data = GDDData(
        characters=[{"Nom": "char-alpha", "id": "char-001"}],
        locations=[{"Nom": "loc-alpha", "id": "loc-001"}],
    )
    builder = Mock()
    builder.name_resolver.return_value = GddNameResolver(gdd_data)
    builder.get_characters_names.return_value = ["char-alpha"]
    builder.get_locations_names.return_value = ["loc-alpha"]
    return builder


@pytest.fixture
def prebuilt_catalog(tmp_path: Path) -> Path:
    """Catalogue pré-built avec lieu + brief."""
    path = tmp_path / "prebuilt_templates.json"
    path.write_text(
        """
{
  "templates": [
    {
      "id": "salutation",
      "name": "Salutation test",
      "description": "Desc",
      "category": "Salutation",
      "icon": "👋",
      "gddSystem": "Flags",
      "sceneTypeHint": "rencontre_initiale",
      "addedAt": "2026-08-16T00:00:00Z",
      "configuration": {
        "characters": ["char-alpha"],
        "locations": ["loc-alpha"],
        "region": "loc-alpha",
        "sceneType": "Generic",
        "instructions": "Brief pré-built"
      }
    }
  ]
}
""",
        encoding="utf-8",
    )
    return path


@pytest.fixture
def template_service(
    tmp_path: Path,
    mock_context_builder: Mock,
    prebuilt_catalog: Path,
) -> TemplateService:
    """TemplateService réel sur tmp_path."""
    preset_service = PresetService(
        config_service=Mock(),
        context_builder=mock_context_builder,
        presets_dir=tmp_path / "presets",
    )
    return TemplateService(
        preset_service=preset_service,
        templates_dir=tmp_path / "templates" / "custom",
        prebuilt_path=prebuilt_catalog,
    )


@pytest.fixture
def ab_client(
    template_service: TemplateService,
    tmp_path: Path,
) -> Iterator[TestClient]:
    """Client API A/B avec expansion et juge mockés."""
    ab_service = TemplateABTestingService(
        template_service=template_service,
        storage_dir=tmp_path / "ab-tests",
    )
    job_manager = TemplateABTestJobManager()
    expansion = Mock()
    expansion.expand = AsyncMock(return_value=_tree_result())
    judge = Mock()
    scores = [8, 5, 8, 5]
    judge.evaluate_graph = AsyncMock(
        side_effect=[_judge_response(score) for score in scores]
    )
    judge.resolve_default_model_id = Mock(return_value="dummy")

    app.dependency_overrides[get_template_service] = lambda: template_service
    app.dependency_overrides[get_template_ab_testing_service] = lambda: ab_service
    app.dependency_overrides[get_template_ab_test_job_manager] = lambda: job_manager
    app.dependency_overrides[get_dialogue_tree_expansion_service] = lambda: expansion
    app.dependency_overrides[get_llm_quality_judge_service] = lambda: judge
    app.dependency_overrides[get_current_user] = lambda: _user("writer-a")
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.pop(get_template_service, None)
        app.dependency_overrides.pop(get_template_ab_testing_service, None)
        app.dependency_overrides.pop(get_template_ab_test_job_manager, None)
        app.dependency_overrides.pop(get_dialogue_tree_expansion_service, None)
        app.dependency_overrides.pop(get_llm_quality_judge_service, None)
        app.dependency_overrides.pop(get_current_user, None)


def _create_custom(client: TestClient, **overrides: Any) -> str:
    """Crée un custom et retourne son id."""
    response = client.post("/api/v1/templates", json=_sample_create_payload(**overrides))
    assert response.status_code == 201, response.text
    return str(response.json()["id"])


def test_ab_test_list_empty_not_uuid_collision(ab_client: TestClient) -> None:
    """GET /ab-test liste vide, pas 422 UUID."""
    response = ab_client.get("/api/v1/templates/ab-test")
    assert response.status_code == 200
    assert response.json() == []


def test_ab_test_launch_completes_with_winner(ab_client: TestClient) -> None:
    """Two templates, N=1 → 202 puis completed + gagnant + totaux."""
    id_a = _create_custom(ab_client, name="Alpha")
    id_b = _create_custom(ab_client, name="Beta")
    created = ab_client.post(
        "/api/v1/templates/ab-test",
        json={
            "templateAId": id_a,
            "templateBId": id_b,
            "generationsPerTemplate": 1,
            "maxDepth": 1,
        },
    )
    assert created.status_code == 202, created.text
    test_id = created.json()["testId"]
    detail = ab_client.get(f"/api/v1/templates/ab-test/{test_id}")
    assert detail.status_code == 200
    body = detail.json()
    assert body["status"] == "completed"
    assert body["winnerTemplateId"] == id_a
    assert len(body["generations"]) == 2
    assert body["totals"]["templateA"]["meanOverall"] == 8
    assert body["totals"]["templateB"]["meanOverall"] == 5


def test_ab_test_budget_epuise_refuse_lancement_et_relance(ab_client: TestClient) -> None:
    """Un essai compte tous ses appels contre le budget mensuel avant de démarrer.

    Refusé, il ne laisse aucun essai en attente dans la liste.
    """
    ids = {
        "templateAId": _create_custom(ab_client, name="Budget A"),
        "templateBId": _create_custom(ab_client, name="Budget B"),
    }
    lancement = {**ids, "generationsPerTemplate": 1, "maxDepth": 1}
    premier = ab_client.post("/api/v1/templates/ab-test", json=lancement)
    assert premier.status_code == 202, premier.text

    budget = Mock()
    budget.check_budget.return_value = {
        "allowed": False,
        "percentage": 100.0,
        "warning": "Budget mensuel atteint",
    }
    app.dependency_overrides[get_cost_governance_service] = lambda: budget
    try:
        refuses = [
            ab_client.post("/api/v1/templates/ab-test", json=lancement),
            ab_client.post(f"/api/v1/templates/ab-test/{premier.json()['testId']}/rerun"),
        ]
    finally:
        app.dependency_overrides.pop(get_cost_governance_service, None)

    for refus in refuses:
        assert refus.status_code == 429, refus.text
        assert refus.json()["error"]["code"] == "QUOTA_EXCEEDED"
    # Deux arbres d'un niveau à 3 réponses (4 appels chacun), puis deux notes du juge.
    assert refuses[0].json()["error"]["details"]["llm_calls"] == 10
    assert len(ab_client.get("/api/v1/templates/ab-test").json()) == 1


def test_ab_test_budget_compte_les_fiches_de_chaque_template(ab_client: TestClient) -> None:
    """Chaque réplique d'un arbre porte les fiches de son template : le budget compte ce prompt."""
    ids = {
        "templateAId": _create_custom(ab_client, name="Fiches A"),
        "templateBId": _create_custom(ab_client, name="Fiches B"),
    }
    selections: list[dict[str, Any]] = []
    factory = Mock()
    factory.default_system_prompt.return_value = "Système."

    def build(context_selections: dict[str, Any], **_: Any) -> Mock:
        selections.append(context_selections)
        return Mock(render_built=lambda *_args: Mock(raw_prompt="Prompt avec fiches."))

    factory.build.side_effect = build
    tokens = Mock()
    tokens.estimate_tokens.return_value = (40_000, 350)
    pricing = Mock()
    pricing.calculate_cost.return_value = 0.0
    overrides = {
        get_graph_prompt_context_factory: lambda: factory,
        get_token_estimation_service: lambda: tokens,
        get_llm_pricing_service: lambda: pricing,
    }
    app.dependency_overrides.update(overrides)
    try:
        lancement = ab_client.post(
            "/api/v1/templates/ab-test", json={**ids, "generationsPerTemplate": 2, "maxDepth": 1}
        )
    finally:
        for dependency in overrides:
            app.dependency_overrides.pop(dependency, None)

    assert lancement.status_code == 202, lancement.text
    assert len(selections) == 2
    for selection in selections:
        assert "char-alpha" in selection["characters_full"] and "loc-alpha" in selection["locations_full"]
    # Un niveau à 3 réponses = 4 appels par arbre, deux arbres par template.
    generations = [call.args[1:] for call in pricing.calculate_cost.call_args_list if call.args[1] == 40_000 * 8]
    completion_tokens = expected_completion_tokens(350, ModelNames.ECONOMY)
    assert generations == [(320_000, 8 * completion_tokens)] * 2


def test_ab_test_guest_is_refused(ab_client: TestClient) -> None:
    """Guest POST /ab-test → 403.

    Un run lance N × 2 générations. Le mode invité est une démonstration en lecture :
    il ne doit pas pouvoir engager le budget LLM du projet.
    """
    # Les templates sont créés par un compte : un invité ne peut plus rien écrire,
    # et c'est bien le lancement du run qu'on veut voir refusé ici, pas la création.
    id_a = _create_custom(ab_client, name="Guest A")
    id_b = _create_custom(ab_client, name="Guest B")

    app.dependency_overrides[get_current_user] = lambda: _user("guest-1", role="guest")
    try:
        created = ab_client.post(
            "/api/v1/templates/ab-test",
            json={
                "templateAId": id_a,
                "templateBId": id_b,
                "generationsPerTemplate": 1,
                "maxDepth": 1,
            },
        )
        assert created.status_code == 403, created.text
    finally:
        app.dependency_overrides[get_current_user] = lambda: _user("writer-a")


@pytest.mark.p0
def test_ab_test_without_owner_key_is_admin_only(ab_client: TestClient) -> None:
    """Given un run sans ownerKey, when un writer GET, then 404 ; l'admin voit.

    Régression : le repli ``not stored -> True`` de ``_is_visible`` rendait tout
    run antérieur au scoping 6.7 lisible par n'importe quel compte. Le routeur
    pose toujours un ownerKey, donc seul un run orphelin est concerné.
    """
    ab_service = app.dependency_overrides[get_template_ab_testing_service]()
    id_a = _create_custom(ab_client, name="Orphan A")
    id_b = _create_custom(ab_client, name="Orphan B")
    orphan = ab_service.create_queued_test(
        template_a_id=id_a,
        template_b_id=id_b,
        generations_per_template=1,
        max_depth=1,
    )
    assert orphan.get("ownerKey") is None

    assert ab_client.get(f"/api/v1/templates/ab-test/{orphan['testId']}").status_code == 404

    app.dependency_overrides[get_current_user] = lambda: _user("admin-1", role="admin")
    try:
        seen = ab_client.get(f"/api/v1/templates/ab-test/{orphan['testId']}")
        assert seen.status_code == 200
    finally:
        app.dependency_overrides[get_current_user] = lambda: _user("writer-a")


def test_ab_test_failure_hides_the_exception_text_in_production(
    ab_client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Ni le job, ni le document du test relu après un redémarrage ne rendent le texte interne."""
    monkeypatch.setenv("ENVIRONMENT", "production")
    ab_service = app.dependency_overrides[get_template_ab_testing_service]()
    monkeypatch.setattr(
        ab_service, "_compute_totals", Mock(side_effect=PermissionError("[Errno 13] '/srv/app/data/ab_tests'"))
    )
    created = ab_client.post(
        "/api/v1/templates/ab-test",
        json={
            "templateAId": _create_custom(ab_client, name="Alpha"),
            "templateBId": _create_custom(ab_client, name="Beta"),
            "generationsPerTemplate": 1,
            "maxDepth": 1,
        },
    )
    url = f"/api/v1/templates/ab-test/{created.json()['testId']}"

    during = ab_client.get(url).json()
    app.dependency_overrides[get_template_ab_test_job_manager] = lambda: TemplateABTestJobManager()
    after_restart = ab_client.get(url).json()

    assert (during["status"], during["error"]) == ("failed", INTERNAL_ERROR_MESSAGE)
    assert (after_restart["status"], after_restart["error"]) == ("failed", INTERNAL_ERROR_MESSAGE)


def test_ab_test_partial_generation_error(ab_client: TestClient) -> None:
    """Une gen expand KO → entrée error, l'autre scorée, gagnant si ≥1/côté."""
    expansion = app.dependency_overrides[get_dialogue_tree_expansion_service]()
    cause = "Arbre arrêté à la réplique « Ouverture » : Le service du modèle est saturé."
    expansion.expand = AsyncMock(side_effect=[_tree_result(), TreeExpansionError(cause)])
    id_a = _create_custom(ab_client, name="Partiel A")
    id_b = _create_custom(ab_client, name="Partiel B")
    created = ab_client.post(
        "/api/v1/templates/ab-test",
        json={
            "templateAId": id_a,
            "templateBId": id_b,
            "generationsPerTemplate": 1,
            "maxDepth": 1,
        },
    )
    assert created.status_code == 202
    body = ab_client.get(f"/api/v1/templates/ab-test/{created.json()['testId']}").json()
    assert body["status"] == "completed"
    assert [row["error"] for row in body["generations"]] == [None, cause]
    assert any(row["overallScore"] is not None for row in body["generations"])


def test_ab_test_same_id_and_invalid_n(ab_client: TestClient) -> None:
    """Même ID → 400 (règle métier) ; N hors 1–5 → 422 (borne Pydantic)."""
    template_id = _create_custom(ab_client, name="Solo")
    same = ab_client.post(
        "/api/v1/templates/ab-test",
        json={
            "templateAId": template_id,
            "templateBId": template_id,
            "generationsPerTemplate": 1,
        },
    )
    assert same.status_code == 400
    bad_n = ab_client.post(
        "/api/v1/templates/ab-test",
        json={
            "templateAId": template_id,
            "templateBId": str(uuid4()),
            "generationsPerTemplate": 9,
        },
    )
    assert bad_n.status_code == 422


def test_ab_test_missing_location_or_brief(ab_client: TestClient) -> None:
    """Lieu ou brief manquant → 400 avant le job."""
    id_ok = _create_custom(ab_client, name="OK")
    id_no_loc = _create_custom(
        ab_client,
        name="Sans lieu",
        configuration={
            "characters": ["char-alpha"],
            "locations": [],
            "region": "",
            "sceneType": "Generic",
            "instructions": "Brief sans lieu",
        },
    )
    no_loc = ab_client.post(
        "/api/v1/templates/ab-test",
        json={"templateAId": id_ok, "templateBId": id_no_loc, "generationsPerTemplate": 1},
    )
    assert no_loc.status_code == 400
    id_no_brief = _create_custom(
        ab_client,
        name="Sans brief",
        configuration={
            "characters": ["char-alpha"],
            "locations": ["loc-alpha"],
            "region": "loc-alpha",
            "sceneType": "Generic",
            "instructions": "   ",
        },
    )
    no_brief = ab_client.post(
        "/api/v1/templates/ab-test",
        json={"templateAId": id_ok, "templateBId": id_no_brief, "generationsPerTemplate": 1},
    )
    assert no_brief.status_code == 400


def test_ab_test_history_and_feedback_and_rerun(ab_client: TestClient) -> None:
    """Historique, pouce (gagnant inchangé), relance parent_test_id."""
    id_a = _create_custom(ab_client, name="Hist A")
    id_b = _create_custom(ab_client, name="Hist B")
    created = ab_client.post(
        "/api/v1/templates/ab-test",
        json={
            "templateAId": id_a,
            "templateBId": id_b,
            "generationsPerTemplate": 1,
            "maxDepth": 1,
        },
    )
    test_id = created.json()["testId"]
    listed = ab_client.get("/api/v1/templates/ab-test")
    assert listed.status_code == 200
    assert any(item["testId"] == test_id for item in listed.json())

    detail = ab_client.get(f"/api/v1/templates/ab-test/{test_id}").json()
    winner = detail["winnerTemplateId"]
    gen_id = detail["generations"][0]["id"]
    patched = ab_client.patch(
        f"/api/v1/templates/ab-test/{test_id}/feedback",
        json={"generationId": gen_id, "thumb": "up"},
    )
    assert patched.status_code == 200
    assert patched.json()["winnerTemplateId"] == winner
    assert patched.json()["generations"][0]["thumb"] == "up"

    missing_gen = ab_client.patch(
        f"/api/v1/templates/ab-test/{test_id}/feedback",
        json={"generationId": str(uuid4()), "thumb": "down"},
    )
    assert missing_gen.status_code == 404

    rerun = ab_client.post(f"/api/v1/templates/ab-test/{test_id}/rerun")
    assert rerun.status_code == 202
    child = ab_client.get(f"/api/v1/templates/ab-test/{rerun.json()['testId']}").json()
    assert child["parentTestId"] == test_id
    assert child["status"] == "completed"

    missing_parent = ab_client.post(f"/api/v1/templates/ab-test/{uuid4()}/rerun")
    assert missing_parent.status_code == 404


def test_ab_test_prebuilt_id(ab_client: TestClient) -> None:
    """prebuilt:salutation vs UUID → résolu ; slug inconnu → 404."""
    custom_id = _create_custom(ab_client, name="Custom vs prebuilt")
    created = ab_client.post(
        "/api/v1/templates/ab-test",
        json={
            "templateAId": "prebuilt:salutation",
            "templateBId": custom_id,
            "generationsPerTemplate": 1,
            "maxDepth": 1,
        },
    )
    assert created.status_code == 202, created.text
    body = ab_client.get(f"/api/v1/templates/ab-test/{created.json()['testId']}").json()
    assert body["templateAId"] == "prebuilt:salutation"
    unknown = ab_client.post(
        "/api/v1/templates/ab-test",
        json={
            "templateAId": "prebuilt:inconnu",
            "templateBId": custom_id,
            "generationsPerTemplate": 1,
        },
    )
    assert unknown.status_code == 404


def test_ab_test_equality_has_no_winner(ab_client: TestClient) -> None:
    """Moyennes égales → winnerTemplateId null."""
    judge = app.dependency_overrides[get_llm_quality_judge_service]()
    judge.evaluate_graph = AsyncMock(side_effect=[_judge_response(7), _judge_response(7)])
    id_a = _create_custom(ab_client, name="Eq A")
    id_b = _create_custom(ab_client, name="Eq B")
    created = ab_client.post(
        "/api/v1/templates/ab-test",
        json={
            "templateAId": id_a,
            "templateBId": id_b,
            "generationsPerTemplate": 1,
            "maxDepth": 1,
        },
    )
    assert created.status_code == 202, created.text
    body = ab_client.get(f"/api/v1/templates/ab-test/{created.json()['testId']}").json()
    assert body["winnerTemplateId"] is None


@pytest.mark.parametrize("max_depth", [0, 9])
def test_ab_test_invalid_max_depth(ab_client: TestClient, max_depth: int) -> None:
    """maxDepth hors 1–4 → 422 (borne Pydantic, avant toute dépense LLM)."""
    id_a = _create_custom(ab_client, name="Depth A")
    id_b = _create_custom(ab_client, name="Depth B")
    response = ab_client.post(
        "/api/v1/templates/ab-test",
        json={
            "templateAId": id_a,
            "templateBId": id_b,
            "generationsPerTemplate": 1,
            "maxDepth": max_depth,
        },
    )
    assert response.status_code == 422


def test_ab_test_judge_failure_is_partial(ab_client: TestClient) -> None:
    """Juge KO sur une gen → error, l'autre scorée, completed."""
    judge = app.dependency_overrides[get_llm_quality_judge_service]()
    judge.evaluate_graph = AsyncMock(
        side_effect=[RuntimeError("juge"), _judge_response(8)]
    )
    id_a = _create_custom(ab_client, name="Juge A")
    id_b = _create_custom(ab_client, name="Juge B")
    created = ab_client.post(
        "/api/v1/templates/ab-test",
        json={
            "templateAId": id_a,
            "templateBId": id_b,
            "generationsPerTemplate": 1,
            "maxDepth": 1,
        },
    )
    assert created.status_code == 202, created.text
    body = ab_client.get(f"/api/v1/templates/ab-test/{created.json()['testId']}").json()
    assert body["status"] == "completed"
    assert any(row["error"] for row in body["generations"])
    assert any(row["overallScore"] is not None for row in body["generations"])


def test_ab_test_thumb_does_not_elect_winner(ab_client: TestClient) -> None:
    """Pouce sur un match nul ne désigne pas de gagnant."""
    judge = app.dependency_overrides[get_llm_quality_judge_service]()
    judge.evaluate_graph = AsyncMock(side_effect=[_judge_response(6), _judge_response(6)])
    id_a = _create_custom(ab_client, name="Thumb A")
    id_b = _create_custom(ab_client, name="Thumb B")
    created = ab_client.post(
        "/api/v1/templates/ab-test",
        json={
            "templateAId": id_a,
            "templateBId": id_b,
            "generationsPerTemplate": 1,
            "maxDepth": 1,
        },
    )
    assert created.status_code == 202, created.text
    test_id = created.json()["testId"]
    detail = ab_client.get(f"/api/v1/templates/ab-test/{test_id}").json()
    assert detail["winnerTemplateId"] is None
    gen_id = detail["generations"][0]["id"]
    patched = ab_client.patch(
        f"/api/v1/templates/ab-test/{test_id}/feedback",
        json={"generationId": gen_id, "thumb": "up"},
    )
    assert patched.json()["winnerTemplateId"] is None
    assert patched.json()["generations"][0]["thumb"] == "up"


def test_ab_test_path_traversal_rejected(ab_client: TestClient) -> None:
    """test_id hors UUID → 404."""
    response = ab_client.get("/api/v1/templates/ab-test/not-a-uuid")
    assert response.status_code == 404
    missing = ab_client.get(f"/api/v1/templates/ab-test/{uuid4()}")
    assert missing.status_code == 404


def test_ab_test_feedback_while_running_rejected(ab_client: TestClient) -> None:
    """Pouce pendant queued → 400."""
    ab_service = app.dependency_overrides[get_template_ab_testing_service]()
    id_a = _create_custom(ab_client, name="Run A")
    id_b = _create_custom(ab_client, name="Run B")
    queued = ab_service.create_queued_test(
        template_a_id=id_a,
        template_b_id=id_b,
        generations_per_template=1,
        max_depth=1,
        owner_key="writer-a",
    )
    response = ab_client.patch(
        f"/api/v1/templates/ab-test/{queued['testId']}/feedback",
        json={"generationId": str(uuid4()), "thumb": "up"},
    )
    assert response.status_code == 400


def test_ab_test_cut_by_a_server_stop_reads_interrupted(
    ab_client: TestClient, template_service: TemplateService
) -> None:
    """Serveur arrêté pendant l'essai : interrompu partout, noté, relançable ; jamais « en cours » sans fin."""
    running = app.dependency_overrides[get_template_ab_testing_service]()
    queued = running.create_queued_test(
        template_a_id=_create_custom(ab_client, name="Coupé A"),
        template_b_id=_create_custom(ab_client, name="Coupé B"),
        generations_per_template=2,
        max_depth=1,
        owner_key="writer-a",
    )
    expand_calls = 0

    async def expand(**_kwargs: Any) -> TreeExpansionResult:
        nonlocal expand_calls
        expand_calls += 1
        if expand_calls == 3:
            raise asyncio.CancelledError
        return _tree_result()

    async def run_until_the_stop() -> None:
        with pytest.raises(asyncio.CancelledError):
            await running.run_ab_test(
                str(queued["testId"]),
                expansion_service=Mock(expand=expand),
                generation_llm_client=Mock(),
                judge_llm_client=Mock(),
                judge_service=Mock(evaluate_graph=AsyncMock(return_value=_judge_response(7))),
                config_service=Mock(),
            )

    asyncio.run(run_until_the_stop())
    restarted = TemplateABTestingService(template_service=template_service, storage_dir=running._storage_dir)
    app.dependency_overrides[get_template_ab_testing_service] = lambda: restarted
    app.dependency_overrides[get_template_ab_test_job_manager] = lambda: TemplateABTestJobManager()

    url = f"/api/v1/templates/ab-test/{queued['testId']}"
    detail = ab_client.get(url).json()
    assert (detail["status"], detail["current"], len(detail["generations"])) == ("interrupted", 2, 2)
    assert detail["error"] == INTERRUPTED_MESSAGE
    assert [item["status"] for item in ab_client.get("/api/v1/templates/ab-test").json()] == ["interrupted"]
    rated = ab_client.patch(f"{url}/feedback", json={"generationId": detail["generations"][0]["id"], "thumb": "up"})
    assert rated.status_code == 200
    assert ab_client.post(f"{url}/rerun").status_code == 202


def test_ab_test_expand_uses_luna(ab_client: TestClient) -> None:
    """expand est appelé avec le modèle économique (gpt-6-luna)."""
    expansion = app.dependency_overrides[get_dialogue_tree_expansion_service]()
    id_a = _create_custom(ab_client, name="Luna A")
    id_b = _create_custom(ab_client, name="Luna B")
    created = ab_client.post(
        "/api/v1/templates/ab-test",
        json={
            "templateAId": id_a,
            "templateBId": id_b,
            "generationsPerTemplate": 1,
            "maxDepth": 1,
        },
    )
    assert created.status_code == 202, created.text
    assert expansion.expand.await_count >= 1
    kwargs = expansion.expand.await_args.kwargs
    assert kwargs["llm_model_identifier"] == "gpt-6-luna"
    assert kwargs["allow_partial"] is False


@pytest.mark.asyncio
async def test_ab_test_cost_counts_the_start(
    ab_client: TestClient, template_service: TemplateService, tmp_path: Path
) -> None:
    """Le coût d'une génération couvre tout l'arbre, première réplique comprise."""
    usage = LLMUsageService(
        repository=FileLLMUsageRepository(storage_dir=str(tmp_path / "usage")),
        pricing_service=LLMPricingService(),
    )

    class PaidClient(ILLMClient):
        """Un nœud à deux réponses par appel, inscrit sous l'essai A/B."""

        model_name = "gpt-6-luna"

        async def generate_variants(self, *_args: Any, **_kwargs: Any) -> list[Any]:
            """Inscrit l'appel, puis rend le nœud."""
            usage.track_usage(
                request_id="ab", model_name=self.model_name, prompt_tokens=1000, completion_tokens=100,
                total_tokens=1100, duration_ms=1, success=True, endpoint=AB_TEST_USAGE_ENDPOINT,
            )
            node = {"line": "« Soit. »", "choices": [{"text": "A"}, {"text": "B"}]}
            return [UnityDialogueGenerationResponse.model_validate({"title": "Scène", "node": node})]

    ab_service = TemplateABTestingService(
        template_service=template_service, storage_dir=tmp_path / "ab-tests"
    )
    queued = ab_service.create_queued_test(
        template_a_id=_create_custom(ab_client, name="Alpha"),
        template_b_id=_create_custom(ab_client, name="Beta"),
        generations_per_template=1,
        max_depth=1,
    )
    context_builder = MagicMock()
    context_builder.get_characters_names.return_value = ["char-alpha"]
    result = await ab_service.run_ab_test(
        str(queued["testId"]),
        expansion_service=DialogueTreeExpansionService(
            GraphNodeOrchestrator(prompt_context_factory=MagicMock()), context_builder
        ),
        generation_llm_client=PaidClient(),
        judge_llm_client=Mock(),
        judge_service=Mock(evaluate_graph=AsyncMock(return_value=_judge_response(8))),
        config_service=Mock(),
        usage_service=usage,
    )

    records = usage.repository.get_all()
    nodes = sum(len(row["document"]["nodes"]) for row in result["generations"])
    assert len(records) == nodes == 6
    spent = sum(record.estimated_cost for record in records) * USD_TO_EUR_RATE
    assert sum(row["costEur"] for row in result["generations"]) == pytest.approx(spent, rel=1e-3)


def test_ab_test_cost_spans_midnight_utc(template_service: TemplateService, tmp_path: Path) -> None:
    """Les appels sont rangés au jour UTC : un essai à cheval sur minuit garde tout son coût."""
    usage = LLMUsageService(
        repository=FileLLMUsageRepository(storage_dir=str(tmp_path / "usage")),
        pricing_service=LLMPricingService(),
    )
    midnight = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    for minutes in (-20, -5, 0):
        usage.repository.save(
            LLMUsageRecord(
                request_id="ab", timestamp=midnight + timedelta(minutes=minutes), model_name="gpt-6-luna",
                prompt_tokens=1000, completion_tokens=100, total_tokens=1100, estimated_cost=0.01,
                duration_ms=1, success=True, endpoint=AB_TEST_USAGE_ENDPOINT,
            )
        )
    ab_service = TemplateABTestingService(
        template_service=template_service, storage_dir=tmp_path / "ab-tests"
    )

    started = midnight - timedelta(minutes=10)
    assert ab_service._usage_usd(usage, started) == pytest.approx(0.02)


@pytest.mark.asyncio
async def test_ab_test_names_the_answer_that_stopped_the_tree(
    ab_client: TestClient, template_service: TemplateService, tmp_path: Path
) -> None:
    """Vrai arbre, une suite coupée : la génération dit laquelle et pourquoi, pas « erreur interne »."""

    class CutClient(ILLMClient):
        """Première réplique complète, puis des réponses coupées à la longueur maximale."""

        model_name = "gpt-6-luna"
        calls = 0

        async def generate_variants(self, *_args: Any, **_kwargs: Any) -> list[Any]:
            """Rend l'ouverture une fois, puis une réponse inutilisable."""
            self.calls += 1
            if self.calls > 1:
                return [UnusableAnswer(UnusableReason.OUTPUT_LIMIT, "détail technique")]
            node = {"line": "« Soit. »", "choices": [{"text": "A"}, {"text": "B"}]}
            return [UnityDialogueGenerationResponse.model_validate({"title": "Scène", "node": node})]

    ab_service = TemplateABTestingService(template_service=template_service, storage_dir=tmp_path / "ab-tests")
    queued = ab_service.create_queued_test(
        template_a_id=_create_custom(ab_client, name="Alpha"),
        template_b_id=_create_custom(ab_client, name="Beta"),
        generations_per_template=1,
        max_depth=1,
    )
    context_builder = MagicMock()
    context_builder.get_characters_names.return_value = ["char-alpha"]
    result = await ab_service.run_ab_test(
        str(queued["testId"]),
        expansion_service=DialogueTreeExpansionService(
            GraphNodeOrchestrator(prompt_context_factory=MagicMock()), context_builder
        ),
        generation_llm_client=CutClient(),
        judge_llm_client=Mock(),
        judge_service=Mock(evaluate_graph=AsyncMock(return_value=_judge_response(8))),
        config_service=Mock(),
    )

    error = result["generations"][0]["error"]
    assert error.startswith("Arbre arrêté à la réplique « Scène » : ")
    assert "coupée" in error
    assert "détail technique" not in error
