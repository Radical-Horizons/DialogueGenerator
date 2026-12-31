"""L'aperçu montre le texte que le modèle reçoit, pour chaque façon de demander une suite.

Il construisait le sien : contraintes de génération, réponse visée et issue de test y manquaient, et
l'estimation comptait ce prompt plus court (2026-12-30).
"""
from __future__ import annotations

from typing import Any, Dict, Iterator, List, Optional

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_llm_usage_service
from api.main import app
from api.routers.graph_cost import _prompt_cache
from core.llm.llm_client import DummyLLMClient
from unittest.mock import MagicMock

BASE = "/api/v1/unity-dialogues/graph"
NPC = "Forgeron d'essai"
TEST = "Sociabilité+Rhétorique:8"
START: Dict[str, Any] = {
    "id": "START",
    "speaker": NPC,
    "line": "« Bonjour, voyageuse. »",
    "choices": [
        {"text": "« Déjà répondu. »", "targetNode": "node-soeur"},
        {"text": "« Votre prix ? »", "targetNode": None},
        {"text": "« Baissez-le. »", "test": TEST, "testCriticalFailureNode": "node-soeur"},
    ],
}
SISTER: Dict[str, Any] = {"id": "node-soeur", "speaker": NPC, "line": "« La forge refroidit. »", "choices": []}
BAR = {"id": "test-node-START-choice-2", "type": "testNode", "test": TEST, "parent_speaker": NPC}


class _RecordingClient(DummyLLMClient):
    """Modèle factice qui garde ce qu'il reçoit."""

    def __init__(self) -> None:
        super().__init__()
        self.received: List[str] = []

    async def generate_variants(self, prompt: str, k: int, *args: Any, **kwargs: Any) -> Any:
        self.received.append(f"{kwargs.get('user_system_prompt_override')}\n\n{prompt}")
        return await super().generate_variants(prompt, k, *args, **kwargs)


@pytest.fixture
def model(monkeypatch: pytest.MonkeyPatch) -> Iterator[_RecordingClient]:
    """Remplace le client de ``generate-node``, sans appel ni suivi d'usage."""
    client = _RecordingClient()
    monkeypatch.setattr(
        "api.routers.graph_generation.create_llm_client_for_router", lambda *_args, **_kwargs: client
    )
    app.dependency_overrides[get_llm_usage_service] = lambda: MagicMock()
    _prompt_cache.clear()
    yield client
    _prompt_cache.clear()
    app.dependency_overrides.clear()


def _body(**extra: Any) -> Dict[str, Any]:
    return {
        "parent_node_id": "START",
        "parent_node_content": START,
        "user_instructions": "Il tient à son prix.",
        "context_selections": {"characters_full": [NPC], "characters_excerpt": []},
        "npc_speaker_id": NPC,
        "llm_model_identifier": "gpt-6-luna",
        "dialogue_nodes": [START, SISTER],
        **extra,
    }


@pytest.mark.parametrize(
    ("request_fields", "expected"),
    [
        pytest.param({"target_choice_index": 1}, "« Votre prix ? »", id="réponse"),
        pytest.param({"target_choice_index": 1, "max_choices": 0}, "clôture", id="réplique finale"),
        pytest.param(
            {"target_choice_index": 1, "max_choices": 3, "choices_mode": "free"}, "entre 2 et 8 choix", id="libre"
        ),
        pytest.param({"target_choice_index": 1, "user_instructions": ""}, "Écris le nœud", id="sans consigne"),
        pytest.param({"target_choice_index": 2}, "Résultat du test: Échec\n", id="test, première issue vide"),
        pytest.param(
            {"target_choice_index": 2, "target_outcome": "critical-success"},
            "Résultat du test: Réussite critique",
            id="issue visée",
        ),
        pytest.param(
            {"parent_node_id": BAR["id"], "parent_node_content": BAR, "target_outcome": "success"},
            "« Baissez-le. »",
            id="barre de test",
        ),
        pytest.param({"generate_all_choices": True}, "« Votre prix ? »", id="lot"),
        pytest.param(
            {
                "parent_node_id": "node-soeur",
                "parent_node_content": SISTER,
            },
            "La forge refroidit",
            id="suite directe",
        ),
        pytest.param({"target_choice_index": 1, "dialogue_nodes": None}, "Contexte précédent", id="sans chemin"),
    ],
)
def test_preview_is_the_text_the_model_receives(
    model: _RecordingClient, request_fields: Dict[str, Any], expected: str
) -> None:
    """Prompt système compris, à l'octet près ; un lot ou un test montre son premier appel."""
    client = TestClient(app)
    body = _body(**request_fields)

    preview = client.post(f"{BASE}/prompt-preview", json=body)
    assert preview.status_code == 200, preview.text
    generated = client.post(f"{BASE}/generate-node", json=body)
    assert generated.status_code == 200, generated.text

    shown = preview.json()["raw_prompt"]
    assert expected in shown
    assert "Contraintes de génération" in shown
    assert shown == model.received[0]


def test_added_rules_count_as_technical_not_as_path(model: _RecordingClient) -> None:
    """Le chemin parcouru ne grossit pas des contraintes ajoutées à la consigne ; la somme reste exacte."""
    preview = TestClient(app).post(f"{BASE}/prompt-preview", json=_body(target_choice_index=1)).json()
    tokens: Dict[str, Optional[int]] = {section["key"]: section["tokens"] for section in preview["sections"]}

    assert sum(value or 0 for value in tokens.values()) == preview["prompt_tokens"]
    assert 0 < (tokens["path"] or 0) < 250
