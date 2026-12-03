"""Aperçu du prompt d'une suite (tiroir Contexte, story 20.25) et réglages de génération.

Aucun appel LLM : l'aperçu ne fait que construire le prompt ; les générations passent par
un orchestrateur factice.
"""
from __future__ import annotations

from typing import Any, Callable, Dict, Iterator, List
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import Request
from fastapi.testclient import TestClient

from api.dependencies import (
    get_graph_node_orchestrator,
    get_graph_prompt_context_factory,
    get_llm_usage_service,
)
from api.main import app
from api.routers.auth import get_current_user
from api.routers.graph_cost import _estimate_cost_cache
from core.llm.fallback_client import FallbackLLMClient
from services.graph_node_orchestrator import GenerationResult
from services.graph_prompt_preview import PreviewInput, split_prompt_sections
from services.scene_dramatis import SceneDramatis

BASE = "/api/v1/unity-dialogues/graph"


def _provide(value: Any) -> Callable[[], Any]:
    """Override sans paramètre (FastAPI lirait un défaut comme un paramètre de requête)."""
    return lambda: value


class _SpyFactory:
    """Fabrique réelle dont on relève les arguments de ``build``."""

    def __init__(self) -> None:
        self.inner: Any = None
        self.calls: List[Dict[str, Any]] = []

    def default_system_prompt(self) -> str:
        return self.inner.default_system_prompt()

    def build(self, context_selections: Dict[str, Any], **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        return self.inner.build(context_selections, **kwargs)


@pytest.fixture(autouse=True)
def clear_cache() -> Iterator[None]:
    """Le cache d'estimation ne doit pas répondre à la place de la construction."""
    _estimate_cost_cache.clear()
    yield
    _estimate_cost_cache.clear()
    app.dependency_overrides.clear()


@pytest.fixture
def spy_factory() -> Iterator[_SpyFactory]:
    """Fabrique réelle du container, espionnée."""
    spy = _SpyFactory()

    def provide(request: Request) -> _SpyFactory:
        spy.inner = get_graph_prompt_context_factory(request)
        return spy

    app.dependency_overrides[get_graph_prompt_context_factory] = provide
    yield spy
    app.dependency_overrides.pop(get_graph_prompt_context_factory, None)


@pytest.fixture
def client() -> TestClient:
    """Client de l'application."""
    return TestClient(app)


def _body(**extra: Any) -> Dict[str, Any]:
    npc = "Forgeron d'essai"
    body: Dict[str, Any] = {
        "parent_node_id": "START",
        "parent_node_content": {
            "id": "START",
            "speaker": npc,
            "line": "Bonjour, voyageuse.",
            "choices": [{"text": "Bonjour.", "targetNode": None}],
        },
        "user_instructions": "Brief de la scène : une rencontre.\n\nEcris la suite.",
        "context_selections": {"characters_full": [npc], "characters_excerpt": []},
        "npc_speaker_id": npc,
        "target_choice_index": 0,
        "llm_model_identifier": "gpt-6.2-sol",
        "dialogue_nodes": [
            {
                "id": "START",
                "speaker": npc,
                "line": "Bonjour, voyageuse.",
                "choices": [{"text": "Bonjour.", "targetNode": None}],
            }
        ],
    }
    body.update(extra)
    return body


def test_preview_sections_sum_to_prompt_tokens(client: TestClient, spy_factory: _SpyFactory) -> None:
    """Σ sections = total, dans l'ordre du board ; même total que estimate-cost."""
    body = _body()
    # Premier appel : le GDD se charge paresseusement et le catalogue des figurants avec.
    client.post(f"{BASE}/prompt-preview", json=body)
    preview = client.post(f"{BASE}/prompt-preview", json=body)
    assert preview.status_code == 200, preview.text
    data = preview.json()
    keys = [s["key"] for s in data["sections"]]
    assert keys == ["scene", "linked", "path", "author_profile", "technical"]
    assert sum(s["tokens"] for s in data["sections"]) == data["prompt_tokens"]
    assert data["prompt_tokens"] > 0
    assert data["estimated_cost_eur"] >= 0
    assert data["context_budget_auto"] is True
    assert data["raw_prompt"]

    estimate = client.post(f"{BASE}/estimate-cost", json=body)
    assert estimate.status_code == 200, estimate.text
    assert estimate.json()["prompt_tokens"] == data["prompt_tokens"]


def test_preview_transmits_budget_and_reasoning(client: TestClient, spy_factory: _SpyFactory) -> None:
    """Le budget choisi va à la fabrique ; raisonnement et budget sont renvoyés."""
    response = client.post(
        f"{BASE}/prompt-preview",
        json=_body(max_context_tokens=20000, reasoning_effort="high"),
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert spy_factory.calls[-1]["max_context_tokens"] == 20000
    assert data["max_context_tokens"] == 20000
    assert data["context_budget_auto"] is False
    assert data["reasoning_effort"] == "high"


def test_preview_rejects_unknown_budget(client: TestClient) -> None:
    """Un budget sous le plancher est refusé par le schéma."""
    response = client.post(f"{BASE}/prompt-preview", json=_body(max_context_tokens=500))
    assert response.status_code == 422


def test_preview_refused_to_guest(client: TestClient) -> None:
    """Un invité ne génère pas : pas d'aperçu."""
    app.dependency_overrides[get_current_user] = _provide(
        {"username": "guest", "role": "guest"}
    )
    response = client.post(f"{BASE}/prompt-preview", json=_body())
    assert response.status_code == 403


def test_split_roles_figurant_and_place() -> None:
    """PNJ, PJ, lieu, liée et figurant (fiche ajoutée par le serveur) sont nommés."""
    raw = (
        "<?xml version='1.0' encoding='utf-8'?>"
        "<prompt><contract><author_directives>Sobre.</author_directives>"
        "<narrative_tone>Ton : #sombre.</narrative_tone></contract>"
        "<technical><generation_instructions>Règles.</generation_instructions></technical>"
        "<context><characters>"
        "<character name='Grish'>Forgeron itinérant, voix grave.</character>"
        "<character name='Uresaïr'>Éthérée.</character>"
        "<character name='Korga'>Une passante.</character>"
        "<character name='Ama'>Amie.</character>"
        "</characters><locations><location name='Caravane'>Atelier roulant.</location>"
        "</locations></context>"
        "<scene_instructions>Historique : Grish parle.\nBrief.</scene_instructions></prompt>"
    )
    sections = split_prompt_sections(
        PreviewInput(
            raw_prompt=raw,
            total_tokens=500,
            model_id="gpt-6.2-sol",
            user_instructions="Brief.",
            request_selections={"characters_full": ["Grish", "Ama"], "characters_excerpt": ["Uresaïr"]},
            enriched_selections={
                "characters_full": ["Grish", "Ama"],
                "characters_excerpt": ["Uresaïr", "Korga"],
                "locations_full": ["Caravane"],
                "scene_location": {"lieu": "Caravane"},
            },
            dramatis=SceneDramatis(player_character_id="Uresaïr", npc_speaker_id="Grish"),
        )
    )
    assert sum(s.tokens for s in sections) == 500
    linked = next(s for s in sections if s.key == "linked")
    roles = {item.name: (item.role, item.mode) for item in linked.items}
    assert roles == {
        "Grish": ("PNJ", "full"),
        "Uresaïr": ("PJ", "excerpt"),
        "Caravane": ("LIEU", "full"),
        "Ama": ("LIÉE", "full"),
        "Korga": ("FIGURANT", "excerpt"),
    }
    assert all(item.tokens > 0 for item in linked.items)
    assert next(s for s in sections if s.key == "author_profile").tokens > 0


def _generation_services() -> MagicMock:
    orchestrator = MagicMock()
    orchestrator.generate = AsyncMock(
        return_value=GenerationResult(
            nodes=[{"id": "NEW", "speaker": "PNJ", "line": "…", "choices": []}],
            suggested_connections=[],
            parent_node_id="START",
        )
    )
    app.dependency_overrides[get_graph_node_orchestrator] = _provide(orchestrator)
    app.dependency_overrides[get_llm_usage_service] = _provide(MagicMock())
    return orchestrator


def test_generate_node_applies_budget_and_reasoning(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """generate-node : budget vers l'orchestrateur, raisonnement posé sur le client LLM."""
    orchestrator = _generation_services()
    llm_client = MagicMock()
    llm_client.reasoning_effort = None
    monkeypatch.setattr(
        "api.routers.graph_generation.create_llm_client_for_router",
        lambda *args, **kwargs: llm_client,
    )
    response = client.post(
        f"{BASE}/generate-node",
        json=_body(max_context_tokens=20000, reasoning_effort="high"),
    )
    assert response.status_code == 200, response.text
    assert orchestrator.generate.call_args.kwargs["max_context_tokens"] == 20000
    assert llm_client.reasoning_effort == "high"


def test_generate_node_without_settings_keeps_model_default(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Sans réglage : budget AUTO (None) et raisonnement du modèle intact."""
    orchestrator = _generation_services()
    llm_client = MagicMock()
    llm_client.reasoning_effort = "medium"
    monkeypatch.setattr(
        "api.routers.graph_generation.create_llm_client_for_router",
        lambda *args, **kwargs: llm_client,
    )
    response = client.post(f"{BASE}/generate-node", json=_body())
    assert response.status_code == 200, response.text
    assert orchestrator.generate.call_args.kwargs["max_context_tokens"] is None
    assert llm_client.reasoning_effort == "medium"


def test_regenerate_applies_budget_and_reasoning(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Régénération : mêmes réglages que generate-node."""
    orchestrator = _generation_services()
    llm_client = MagicMock()
    llm_client.reasoning_effort = None
    monkeypatch.setattr(
        "api.routers.graph_node_history.create_llm_client_for_router",
        lambda *args, **kwargs: llm_client,
    )
    monkeypatch.setattr(
        "api.routers.graph_node_history._validate_dialogue_exists",
        lambda *args, **kwargs: None,
    )
    body = _body(max_context_tokens=80000, reasoning_effort="low")
    response = client.post(
        f"{BASE}/nodes/NEW/regenerate",
        json={
            "dialogue_id": "scene.json",
            "new_instructions": "Plus court.",
            "parent_node_id": body["parent_node_id"],
            "parent_node_content": body["parent_node_content"],
            "context_selections": body["context_selections"],
            "max_context_tokens": 80000,
            "reasoning_effort": "low",
        },
    )
    assert response.status_code == 200, response.text
    assert orchestrator.generate.call_args.kwargs["max_context_tokens"] == 80000
    assert llm_client.reasoning_effort == "low"


def test_fallback_client_forwards_reasoning_effort() -> None:
    """Le client à repli transmet le niveau à chaque client de la chaîne qui en a un."""
    created: List[MagicMock] = []

    def create(model_id: str, **_kwargs: Any) -> MagicMock:
        client = MagicMock()
        client.reasoning_effort = None
        client.get_max_tokens.return_value = 1000
        created.append(client)
        return client

    fallback = FallbackLLMClient(["a", "b"], create, {}, usage_service=None)
    fallback.reasoning_effort = "high"
    first = fallback._get_client(0)
    assert first.reasoning_effort == "high"
    fallback.reasoning_effort = "low"
    assert first.reasoning_effort == "low"


def test_apply_reasoning_effort_ignores_client_without_reasoning() -> None:
    """Un client sans raisonnement (Mistral, factice) n'est pas touché."""
    from api.routers.graph_router_helpers import apply_reasoning_effort

    class _NoReasoningClient:
        pass

    llm_client = _NoReasoningClient()
    apply_reasoning_effort(llm_client, "high")
    assert not hasattr(llm_client, "reasoning_effort")
