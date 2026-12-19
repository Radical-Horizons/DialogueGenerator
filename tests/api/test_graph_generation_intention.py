"""``POST /generate-node`` et notes d'intention (story 20.23, R23).

Client ``DummyLLMClient`` (aucun appel facturé) : il rend une intention quand le schéma en
demande une. L'intention revient dans ``intentions`` à côté des nœuds, jamais dedans.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, Iterator, List
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import (
    get_config_service,
    get_context_builder,
    get_graph_node_orchestrator,
    get_llm_usage_service,
)
from api.main import app
from core.llm.llm_client import DummyLLMClient
from models.dialogue_structure.unity_dialogue_node import (
    UnityDialogueGenerationResponse,
    UnityDialogueGenerationWithIntentResponse,
)
from services.configuration_service import ConfigurationService
from services.graph_node_orchestrator import GraphNodeOrchestrator
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_service import LLMUsageService
from services.repositories.llm_usage_repository import FileLLMUsageRepository
from services.unity_dialogue_generation_service import UnityDialogueGenerationService

GENERATE = "/api/v1/unity-dialogues/graph/generate-node"


class SchemaSpyClient(DummyLLMClient):
    """Dummy qui note le schéma de sortie demandé à chaque appel."""

    def __init__(self, seen: List[Any]) -> None:
        super().__init__(delay_seconds=0)
        self.seen = seen

    async def generate_variants(self, prompt: str, k: int, response_model: Any = None, **kwargs: Any) -> List[Any]:  # type: ignore[override]
        """Note le schéma puis répond comme le Dummy."""
        self.seen.append(response_model)
        return await super().generate_variants(prompt, k, response_model=response_model, **kwargs)


@pytest.fixture
def api(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Dict[str, Any]]:
    """API graphe : vrai orchestrateur, Dummy espion, défaut serveur pilotable."""
    config = MagicMock(spec=ConfigurationService)
    config.get_llm_config.return_value = {}
    config.get_available_llm_models.return_value = []
    config.get_llm_fallback_chain.return_value = []
    settings: Dict[str, Any] = {"intent_notes_default": False}
    config.get_llm_setting.side_effect = lambda key, default=None: settings.get(key, default)
    context_builder = MagicMock()
    context_builder.get_characters_names.return_value = []
    seen: List[Any] = []

    def create_client(*_args: Any, **_kwargs: Any) -> Any:
        return SchemaSpyClient(seen)

    monkeypatch.setattr("api.routers.graph_generation.create_llm_client_for_router", create_client)
    usage = LLMUsageService(
        repository=FileLLMUsageRepository(storage_dir=str(tmp_path / "usage")),
        pricing_service=LLMPricingService(),
    )
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_context_builder] = lambda: context_builder
    app.dependency_overrides[get_llm_usage_service] = lambda: usage
    app.dependency_overrides[get_graph_node_orchestrator] = lambda: GraphNodeOrchestrator(
        generation_service=UnityDialogueGenerationService()
    )
    try:
        yield {"client": TestClient(app), "seen": seen, "settings": settings}
    finally:
        app.dependency_overrides.clear()


def _body(choices: List[Dict[str, Any]], **extra: Any) -> Dict[str, Any]:
    body: Dict[str, Any] = {
        "parent_node_id": "P",
        "parent_node_content": {"id": "P", "speaker": "PNJ", "line": "Que voulez-vous ?", "choices": choices},
        "user_instructions": "Suite",
        "context_selections": {},
        "target_choice_index": 0,
    }
    body.update(extra)
    return body


def test_off_by_default_sends_todays_schema_and_no_intentions(api: Dict[str, Any]) -> None:
    """Défaut coupé, rien dans la requête : schéma d'aujourd'hui, ``intentions`` nul."""
    response = api["client"].post(GENERATE, json=_body([{"text": "Bonjour"}]))
    assert response.status_code == 200, response.text
    assert api["seen"] == [UnityDialogueGenerationResponse]
    body = response.json()
    assert body.get("intentions") is None
    assert "intention" not in body["node"]


def test_request_turns_intentions_on(api: Dict[str, Any]) -> None:
    """``intent_notes: true`` : schéma avec intention, ``intentions = {node_id: texte}``."""
    response = api["client"].post(GENERATE, json=_body([{"text": "Bonjour"}], intent_notes=True))
    assert response.status_code == 200, response.text
    assert api["seen"] == [UnityDialogueGenerationWithIntentResponse]
    body = response.json()
    node = body["node"]
    assert "intention" not in node
    assert list(body["intentions"]) == [node["id"]]
    assert body["intentions"][node["id"]].startswith("Intention factice")


def test_server_default_applies_and_request_can_turn_it_off(api: Dict[str, Any]) -> None:
    """Défaut serveur ouvert : intention sans rien envoyer ; ``intent_notes: false`` la coupe."""
    api["settings"]["intent_notes_default"] = True
    on = api["client"].post(GENERATE, json=_body([{"text": "Bonjour"}]))
    off = api["client"].post(GENERATE, json=_body([{"text": "Bonjour"}], intent_notes=False))
    assert on.status_code == off.status_code == 200
    assert on.json()["intentions"]
    assert off.json().get("intentions") is None
    assert api["seen"] == [UnityDialogueGenerationWithIntentResponse, UnityDialogueGenerationResponse]


def test_tested_choice_returns_one_intention_per_outcome(api: Dict[str, Any]) -> None:
    """Choix testé : quatre issues, quatre intentions, aucune dans un nœud."""
    response = api["client"].post(
        GENERATE,
        json=_body([{"text": "Je force la porte", "test": "Force+Athletisme:8"}], intent_notes=True),
    )
    assert response.status_code == 200, response.text
    body = response.json()
    nodes = body["nodes"]
    assert len(nodes) == 4
    assert set(body["intentions"]) == {node["id"] for node in nodes}
    assert all("intention" not in node for node in nodes)
