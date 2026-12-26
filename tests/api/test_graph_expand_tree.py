"""Tests pour POST /api/v1/unity-dialogues/graph/expand-tree."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Optional
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from api.dependencies import (
    get_config_service,
    get_dialogue_tree_expansion_service,
    get_unity_dialogue_orchestrator,
)
from api.main import app
from api.routers.graph_expansion import MAX_TREE_LLM_CALLS
from api.schemas.graph import ExpandTreeResponse
from constants import ModelNames
from services.configuration_service import ConfigurationService
from services.dialogue_tree_expansion_service import TreeExpansionResult
from services.llm_pricing_service import LLMPricingService
from services.unity_dialogue_orchestrator import UnityDialogueOrchestrator


@pytest.fixture
def mock_config_service() -> MagicMock:
    """Mock ConfigurationService avec chemin Unity."""
    mock_service = MagicMock(spec=ConfigurationService)
    mock_service.get_llm_config.return_value = {}
    mock_service.get_available_llm_models.return_value = []
    mock_service.get_llm_fallback_chain.return_value = []
    mock_service.get_unity_dialogues_path.return_value = "data/test_dialogues"
    return mock_service


@pytest.fixture
def sample_body() -> dict:
    """Corps de requête minimal valide."""
    return {
        "user_instructions": "Une rencontre courte entre le PJ et le PNJ.",
        "context_selections": {
            "characters_full": ["Uresaïr"],
            "characters_excerpt": [],
            "locations_full": ["Merid"],
            "locations_excerpt": [],
            "items_full": [],
            "items_excerpt": [],
            "species_full": [],
            "species_excerpt": [],
            "communities_full": [],
            "communities_excerpt": [],
            "dialogues_examples": [],
        },
        "max_depth": 1,
        "max_choices": 2,
        "title": "Test expand",
        "persist": False,
    }


@pytest.fixture
def client(mock_config_service: MagicMock) -> TestClient:
    """Client de test avec config mockée."""
    app.dependency_overrides[get_config_service] = lambda: mock_config_service
    yield TestClient(app)
    app.dependency_overrides.clear()


def test_expand_tree_dry_run(client: TestClient, sample_body: dict) -> None:
    """Dry-run retourne une estimation sans appel LLM."""
    sample_body["dry_run"] = True
    sample_body["max_depth"] = 4
    sample_body["max_choices"] = 3

    response = client.post("/api/v1/unity-dialogues/graph/expand-tree", json=sample_body)

    assert response.status_code == 200
    data = response.json()
    assert data["node_count"] == 0
    assert data["llm_calls_estimated"] == 121
    assert data["levels_expanded"] == 0
    assert data["cost_usd"] is not None


def test_expand_tree_dry_run_costs_the_replies_at_their_cap(client: TestClient, sample_body: dict) -> None:
    """Coût annoncé : sept appels au plafond de longueur demandé ; un plafond plus haut n'y ajoute rien."""
    sample_body |= {"dry_run": True, "max_depth": 2, "max_choices": 2}

    def cost(max_completion_tokens: Optional[int]) -> float:
        body = sample_body | {"max_completion_tokens": max_completion_tokens}
        response = client.post("/api/v1/unity-dialogues/graph/expand-tree", json=body)
        assert response.status_code == 200, response.text
        return response.json()["cost_usd"]

    rate = LLMPricingService().calculate_cost(ModelNames.ECONOMY, 0, 1_000_000) / 1_000_000
    assert cost(300) - cost(100) == pytest.approx(7 * 200 * rate)
    assert cost(32000) == cost(None) > cost(300)


def test_expand_tree_dry_run_ignores_existing_persist_target(
    client: TestClient,
    sample_body: dict,
    mock_config_service: MagicMock,
    tmp_path: Path,
) -> None:
    """Une estimation dry-run ne consulte ni ne verrouille le fichier cible."""
    dialogue_dir = tmp_path / "dialogues"
    dialogue_dir.mkdir()
    (dialogue_dir / "existing.json").write_text("{}", encoding="utf-8")
    mock_config_service.get_unity_dialogues_path.return_value = dialogue_dir
    sample_body.update(
        {
            "dry_run": True,
            "persist": True,
            "document_id": "existing",
        }
    )

    response = client.post(
        "/api/v1/unity-dialogues/graph/expand-tree",
        json=sample_body,
    )

    assert response.status_code == 200
    assert response.json()["document_id"] == "existing"


def test_expand_tree_requires_character(client: TestClient, sample_body: dict) -> None:
    """Sans personnage, la requête est rejetée."""
    sample_body["context_selections"]["characters_full"] = []
    sample_body["context_selections"]["locations_full"] = ["Merid"]
    response = client.post("/api/v1/unity-dialogues/graph/expand-tree", json=sample_body)
    assert response.status_code == 422


def test_expand_tree_requires_location(client: TestClient, sample_body: dict) -> None:
    """Sans lieu, la requête est rejetée."""
    sample_body["context_selections"]["locations_full"] = []
    response = client.post("/api/v1/unity-dialogues/graph/expand-tree", json=sample_body)
    assert response.status_code == 422


def test_expand_tree_rejects_non_luna_model(client: TestClient, sample_body: dict) -> None:
    """Seul gpt-5.6-luna est autorisé pour l'expansion BFS."""
    sample_body["llm_model_identifier"] = "gpt-5.6-terra"
    response = client.post("/api/v1/unity-dialogues/graph/expand-tree", json=sample_body)
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_expand_tree_depth_1_with_mock_service(
    mock_config_service: MagicMock,
    sample_body: dict,
) -> None:
    """Génération depth=1 via service mocké."""
    mock_expansion = MagicMock()
    mock_expansion.expand = AsyncMock(
        return_value=TreeExpansionResult(
            document={
                "schemaVersion": "1.2.0",
                "nodes": [
                    {
                        "id": "START",
                        "line": "Hi",
                        "choices": [
                            {
                                "text": "A",
                                "targetNode": "node-mockchild01",
                                "choiceId": "START-choice-0",
                            }
                        ],
                    },
                    {"id": "node-mockchild01", "line": "Bye"},
                ],
            },
            node_count=2,
            llm_calls=3,
            levels_expanded=1,
            failed_parents=[],
            failed_parent_details=[],
            expansion_status="complete",
            title="Test expand",
        )
    )
    mock_unity = MagicMock(spec=UnityDialogueOrchestrator)

    app.dependency_overrides[get_config_service] = lambda: mock_config_service
    app.dependency_overrides[get_dialogue_tree_expansion_service] = lambda: mock_expansion
    app.dependency_overrides[get_unity_dialogue_orchestrator] = lambda: mock_unity

    with patch("api.routers.graph_expansion.create_llm_client_for_router") as mock_llm_factory:
        mock_llm_factory.return_value = MagicMock()
        client = TestClient(app)
        response = client.post("/api/v1/unity-dialogues/graph/expand-tree", json=sample_body)

    app.dependency_overrides.clear()

    assert response.status_code == 200
    data = ExpandTreeResponse.model_validate(response.json())
    assert data.node_count == 2
    assert data.levels_expanded == 1
    assert data.expansion_status == "complete"
    mock_expansion.expand.assert_awaited_once()
    assert mock_expansion.expand.await_args.kwargs["max_llm_calls"] == MAX_TREE_LLM_CALLS


def test_expand_tree_returns_the_paid_tree_when_its_name_was_taken_meanwhile(
    client: TestClient, sample_body: dict, mock_config_service: MagicMock, tmp_path: Path
) -> None:
    """Dialogue du même nom créé pendant la génération : 409 avec l'arbre payé, le rival intact."""
    mock_config_service.get_unity_dialogues_path.return_value = tmp_path
    rival = tmp_path / "course.json"
    tree = {"schemaVersion": "1.2.0", "nodes": [{"id": "START", "line": "Bonjour."}]}

    async def expand_while_a_rival_creates(**_: object) -> TreeExpansionResult:
        rival.write_text("{}", encoding="utf-8")
        return TreeExpansionResult(
            document=tree, node_count=1, llm_calls=1, levels_expanded=0, failed_parents=[],
            failed_parent_details=[], expansion_status="complete", title="Course",
        )

    app.dependency_overrides[get_dialogue_tree_expansion_service] = lambda: MagicMock(
        expand=expand_while_a_rival_creates
    )
    sample_body.update({"persist": True, "document_id": "course"})
    with patch("api.routers.graph_expansion.create_llm_client_for_router"):
        response = client.post("/api/v1/unity-dialogues/graph/expand-tree", json=sample_body)

    assert response.status_code == 409, response.text
    assert "Bonjour." in response.text
    assert rival.read_text(encoding="utf-8") == "{}"


def test_expand_tree_saves_a_reply_answered_without_text(
    client: TestClient, sample_body: dict, mock_config_service: MagicMock, tmp_path: Path
) -> None:
    """Le contrôle d'export retire ce qui ne part pas au jeu ; l'arbre enregistré, lui, reste entier."""
    mock_config_service.get_unity_dialogues_path.return_value = tmp_path
    choices = [
        {"choiceId": "choice_START_0", "text": "Partir.", "targetNode": "END"},
        {"choiceId": "choice_START_1", "text": "", "targetNode": "END"},
    ]
    tree = {
        "schemaVersion": "1.2.0",
        "nodes": [{"id": "START", "line": "Bonjour.", "choices": choices}],
    }
    app.dependency_overrides[get_dialogue_tree_expansion_service] = lambda: MagicMock(
        expand=AsyncMock(
            return_value=TreeExpansionResult(
                document=tree, node_count=1, llm_calls=1, levels_expanded=0, title="Course"
            )
        )
    )
    sample_body.update({"persist": True, "document_id": "course"})
    with patch("api.routers.graph_expansion.create_llm_client_for_router"):
        response = client.post("/api/v1/unity-dialogues/graph/expand-tree", json=sample_body)

    assert response.status_code == 200, response.text
    saved = json.loads((tmp_path / "course.json").read_text(encoding="utf-8"))
    assert [c["choiceId"] for c in saved["nodes"][0]["choices"]] == ["choice_START_0", "choice_START_1"]


def test_expand_tree_invalid_document_returns_422(
    mock_config_service: MagicMock,
    sample_body: dict,
) -> None:
    """Document invalide après expansion → 422 avec erreurs schéma."""
    mock_expansion = MagicMock()
    mock_expansion.expand = AsyncMock(
        return_value=TreeExpansionResult(
            document={
                "schemaVersion": "1.2.0",
                "nodes": [
                    {
                        "id": "START",
                        "line": "Hi",
                        "choices": [
                            {
                                "text": "A",
                                "targetNode": "MISSING_NODE",
                                "choiceId": "START-choice-0",
                            }
                        ],
                    },
                ],
            },
            node_count=1,
            llm_calls=1,
            levels_expanded=0,
            title="Invalid",
        )
    )
    mock_unity = MagicMock(spec=UnityDialogueOrchestrator)

    app.dependency_overrides[get_config_service] = lambda: mock_config_service
    app.dependency_overrides[get_dialogue_tree_expansion_service] = lambda: mock_expansion
    app.dependency_overrides[get_unity_dialogue_orchestrator] = lambda: mock_unity

    with patch("api.routers.graph_expansion.create_llm_client_for_router") as mock_llm_factory:
        mock_llm_factory.return_value = MagicMock()
        client = TestClient(app)
        response = client.post("/api/v1/unity-dialogues/graph/expand-tree", json=sample_body)

    app.dependency_overrides.clear()

    assert response.status_code == 422
