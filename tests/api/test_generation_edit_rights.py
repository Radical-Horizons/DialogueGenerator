"""Aucune génération ne part dans le dialogue d'un autre auteur (rétrospective epic 20, F10)."""
from __future__ import annotations

from typing import Any, Dict
from unittest.mock import AsyncMock, MagicMock

import pytest

from api.dependencies import get_graph_node_orchestrator
from api.main import app
from api.routers.auth import get_current_user

# Fixture ``api`` : dialogue « D » enregistré par writer-a, base et droits réels.
from tests.api.test_graph_rewrite_span import _user, api, usage  # noqa: F401

GRAPH = "/api/v1/unity-dialogues/graph"
NODE = {"id": "START", "speaker": "PNJ", "line": "Alors ?", "choices": [{"text": "Oui"}]}
SPEC = {
    "parent_node_id": "START",
    "parent_node_content": NODE,
    "user_instructions": "Suite",
    "context_selections": {},
}
CONTINUATION = {**SPEC, "target_choice_index": 0, "dialogue_id": "D"}
ROUTES = {
    "generate-node": (f"{GRAPH}/generate-node", CONTINUATION),
    "generate-node/jobs": (f"{GRAPH}/generate-node/jobs", CONTINUATION),
    "scene-lots": (
        f"{GRAPH}/scene-lots",
        {
            "dialogue_id": "D",
            "dialogue_nodes": [NODE],
            "parent_defaults": {"context_selections": {}, "user_instructions": ""},
            "slot_keys": ["START|0|-"],
        },
    ),
    "batch": (
        f"{GRAPH}/batch-generate-from-nodes/jobs",
        {"document_id": "D", "parents": [{**SPEC, "parent_node_id": f"N{i}"} for i in range(10)]},
    ),
    "ouverture": (
        "/api/v1/unity-dialogues/graph/opening/jobs",
        {"dialogue_id": "D", "user_instructions": "Ouverture", "context_selections": {"characters_full": ["Voknir"]}},
    ),
}


@pytest.fixture
def orchestrator(api: Dict[str, Any]) -> MagicMock:  # noqa: F811
    """Orchestrateur factice : aucun appel LLM."""
    fake = MagicMock()
    fake.generate = AsyncMock(side_effect=ValueError("arrêt du test"))
    fake.generate_opening = AsyncMock(side_effect=ValueError("arrêt du test"))
    app.dependency_overrides[get_graph_node_orchestrator] = lambda: fake
    return fake


@pytest.mark.parametrize("route", ROUTES)
def test_dialogue_d_un_autre_auteur_refuse(
    api: Dict[str, Any], orchestrator: MagicMock, route: str  # noqa: F811
) -> None:
    """writer-b sur le dialogue de writer-a : 403 avant tout appel."""
    app.dependency_overrides[get_current_user] = lambda: _user("writer-b")
    url, body = ROUTES[route]
    response = api["client"].post(url, json=body)
    assert response.status_code == 403, response.text
    assert "dialogue_access_denied" in response.text
    orchestrator.generate.assert_not_called()
    orchestrator.generate_opening.assert_not_called()


@pytest.mark.parametrize(
    ("user_id", "dialogue_id"),
    [("writer-a", "D"), ("writer-b", "jamais-enregistre"), ("writer-b", None)],
    ids=["proprietaire", "graphe-neuf-nomme", "graphe-neuf-sans-nom"],
)
def test_generation_permise(
    api: Dict[str, Any], orchestrator: MagicMock, user_id: str, dialogue_id: str | None  # noqa: F811
) -> None:
    """Le propriétaire, et tout auteur sur un graphe jamais enregistré, génèrent."""
    app.dependency_overrides[get_current_user] = lambda: _user(user_id)
    api["client"].post(f"{GRAPH}/generate-node", json={**CONTINUATION, "dialogue_id": dialogue_id})
    orchestrator.generate.assert_called_once()
