"""Tests API des conversations IA (``/api/v1/ai-conversations``)."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_ai_conversation_service, get_config_service
from api.main import app
from api.routers.auth import get_current_user
from core.llm.openai.client import STRUCTURED_OUTPUT_INSTRUCTION_SUFFIX
from services.ai_conversation_service import AIConversationService, DialogueNodeSubjectResolver
from services.ai_conversation_subjects import (
    GddQuerySubjectResolver,
    UiHelpSubjectResolver,
    gdd_fiches_reader,
)
from services.configuration_service import ConfigurationService
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_service import LLMUsageService
from services.repositories.llm_usage_repository import FileLLMUsageRepository
from services.repositories.sqlite.ai_conversations_repository import (
    AIConversationsRepository,
    NewAIConversationMessage,
)
from services.repositories.sqlite.connection import DatabaseConnection

BASE = "/api/v1/ai-conversations"
NODE_OUTPUT = json.dumps(
    {"title": "Garde", "node": {"displayName": "Le garde hésite", "line": "Halte !"}},
    ensure_ascii=False,
)
REASONING = "J'ai fait hésiter le garde pour ouvrir une négociation."
FICHE_ID = "1996e4d2-1b45-80c4-9c73-ddac6322e9bd"


def _user(user_id: str, role: str = "writer") -> Dict[str, object]:
    """Identité active pour ``get_current_user``."""
    return {"id": user_id, "username": user_id, "role": role, "is_active": True}


@dataclass
class ScriptedClient:
    """Faux client LLM : réponses scriptées, appels mémorisés."""

    answers: List[str]
    calls: List[Dict[str, Any]] = field(default_factory=list)
    last_call_cost: float = 0.0

    async def generate_variants(
        self,
        prompt: str,
        k: int = 1,
        response_model: Any = None,
        previous_dialogue_context: Optional[List[Dict[str, Any]]] = None,
        user_system_prompt_override: Optional[str] = None,
    ) -> List[str]:
        """Mémorise l'appel et rend la réponse suivante."""
        self.calls.append(
            {
                "prompt": prompt,
                "context": [dict(m) for m in previous_dialogue_context or []],
                "instructions": user_system_prompt_override,
            }
        )
        return [self.answers.pop(0) if self.answers else f"Réponse {len(self.calls)}"]

    def get_max_tokens(self) -> int:
        """Plafond factice."""
        return 1000


@dataclass
class Env:
    """Client HTTP et doublures pilotables."""

    client: TestClient
    usage: LLMUsageService
    budget: MagicMock
    scripted_answers: List[str]
    llm_calls: List[Dict[str, Any]]
    repository: AIConversationsRepository

    def as_user(self, user_id: str, role: str = "writer") -> None:
        """Change l'utilisateur courant."""
        app.dependency_overrides[get_current_user] = lambda: _user(user_id, role)


def _seed_generation(
    usage: LLMUsageService, dialogue_id: str, node_id: str, output: str = NODE_OUTPUT
) -> str:
    """Trace une génération OpenAI Responses (avec résumé) annotée sur (dialogue, nœud)."""
    prompt = (
        "Tu es le scénariste." + STRUCTURED_OUTPUT_INSTRUCTION_SUFFIX + "\n\n--- Input ---\n"
        + json.dumps([{"role": "user", "content": "Écris la réplique."}], ensure_ascii=False)
    )
    response = json.dumps(
        {
            "output": [
                {"type": "reasoning", "summary": [{"type": "summary_text", "text": REASONING}]},
                {"type": "function_call", "name": "generate_interaction", "arguments": output},
            ]
        }
    )
    call_id = usage.track_usage(
        request_id="req-generation",
        model_name="gpt-5.6-terra",
        prompt_tokens=100,
        completion_tokens=10,
        total_tokens=110,
        duration_ms=1,
        success=True,
        endpoint="graph/generate-node",
        prompt=prompt,
        response=response,
    )
    assert call_id is not None
    usage.annotate_call(call_id, dialogue_id, node_id)
    return call_id


@pytest.fixture
def env(tmp_path: Path, isolated_app_database: DatabaseConnection) -> Iterator[Env]:
    """writer-a possède le dialogue D dont le nœud N a une génération tracée."""
    dialogue_dir = tmp_path / "Dialogues"
    layout_dir = tmp_path / "Layouts"
    dialogue_dir.mkdir()
    layout_dir.mkdir()
    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.return_value = dialogue_dir
    config.get_unity_layouts_path.return_value = layout_dir
    config.get_available_llm_models.return_value = [{"api_identifier": "gpt-6.1-terra"}]
    config.get_llm_config.return_value = {"default_model": "gpt-6-luna"}
    for user_id in ("writer-a", "writer-b"):
        isolated_app_database.execute(
            "INSERT INTO users(id, username, role, is_active, created_at, updated_at) "
            "VALUES (?, ?, 'writer', 1, datetime('now'), datetime('now'))",
            (user_id, user_id),
        )

    usage = LLMUsageService(
        repository=FileLLMUsageRepository(storage_dir=str(tmp_path / "usage")),
        pricing_service=LLMPricingService(),
    )
    budget = MagicMock()
    budget.check_budget.return_value = {"allowed": True, "percentage": 1.0, "warning": None}
    answers: List[str] = []
    calls: List[Dict[str, Any]] = []

    def factory(model_id: str, request_id: str) -> ScriptedClient:
        client = ScriptedClient(answers=answers, calls=calls)
        return client

    gdd_root = tmp_path / "GDD_categories"
    (gdd_root / "personnages").mkdir(parents=True)
    (gdd_root / "personnages" / f"Forgeronne_{FICHE_ID}.json").write_text(
        json.dumps(
            {
                "Nom": "Forgeronne",
                "values": {"Épithète": "La Main de braise"},
                "sections": {"resume": "La Forgeronne craint le froid."},
                "section_titles": {"resume": "Résumé"},
                "notion_page_id": FICHE_ID,
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    guides_dir = tmp_path / "auteur"
    guides_dir.mkdir()
    (guides_dir / "ecrans.md").write_text(
        "# Les écrans\n\n## Accueil\n\nLa liste des scènes.\n", encoding="utf-8"
    )
    (guides_dir / "lot.md").write_text(
        "# Lot\n\n## Lancer un lot\n\nCTRL+MAJ+↵ ouvre le tiroir Lot.\n", encoding="utf-8"
    )

    repository = AIConversationsRepository(isolated_app_database)
    service = AIConversationService(
        repository=repository,
        usage_service=usage,
        cost_governance_service=budget,
        config_service=config,
        llm_client_factory=factory,  # type: ignore[arg-type]
        resolvers=[
            DialogueNodeSubjectResolver(
                app.state.container.get_document_persistence_service(), usage
            ),
            GddQuerySubjectResolver(gdd_fiches_reader(lambda: gdd_root)),
            UiHelpSubjectResolver(lambda: guides_dir),
        ],
    )
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_ai_conversation_service] = lambda: service
    app.dependency_overrides[get_current_user] = lambda: _user("writer-a")
    client = TestClient(app)
    try:
        assert client.put(
            "/api/v1/documents/D",
            json={"document": {"schemaVersion": "1.2.0", "nodes": []}, "revision": 1},
        ).status_code == 200
        _seed_generation(usage, "D", "N")
        yield Env(client, usage, budget, answers, calls, repository)
    finally:
        app.dependency_overrides.clear()


def _create(env: Env, dialogue_id: str = "D", node_id: str = "N") -> Any:
    return env.client.post(
        BASE,
        json={"subject": {"kind": "dialogue_node", "dialogue_id": dialogue_id, "node_id": node_id}},
    )


def test_create_two_questions_then_detail(env: Env) -> None:
    """Création 201, deux questions 201, détail ordonné, contexte du second appel."""
    created = _create(env)
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["generation"]["output_text"] == NODE_OUTPUT
    assert body["generation"]["reasoning_summary"] == REASONING
    assert body["model_name"] == "gpt-6.1-terra"
    assert body["messages"] == []
    assert body["subject"] == {"kind": "dialogue_node", "dialogue_id": "D", "node_id": "N"}

    env.scripted_answers.extend(["Pour ouvrir une négociation.", "Elle reste ouverte."])
    first = env.client.post(f"{BASE}/{body['id']}/messages", json={"content": "Pourquoi ce ton ?"})
    assert first.status_code == 201, first.text
    assert first.json()["assistant_message"]["content"] == "Pour ouvrir une négociation."
    second = env.client.post(f"{BASE}/{body['id']}/messages", json={"content": "Et la fin ?"})
    assert second.status_code == 201
    assert second.json()["assistant_message"]["content"] == "Elle reste ouverte."

    detail = env.client.get(f"{BASE}/{body['id']}")
    assert detail.status_code == 200
    assert [(m["position"], m["role"], m["content"]) for m in detail.json()["messages"]] == [
        (1, "user", "Pourquoi ce ton ?"),
        (2, "assistant", "Pour ouvrir une négociation."),
        (3, "user", "Et la fin ?"),
        (4, "assistant", "Elle reste ouverte."),
    ]

    first_call, second_call = env.llm_calls
    assert first_call["instructions"] == "Tu es le scénariste."
    assert first_call["context"][1] == {"role": "assistant", "content": NODE_OUTPUT}
    assert REASONING in first_call["context"][2]["content"]
    assert second_call["context"][-2:] == [
        {"role": "user", "content": "Pourquoi ce ton ?"},
        {"role": "assistant", "content": "Pour ouvrir une négociation."},
    ]


def test_writer_without_access_gets_403_and_404(env: Env) -> None:
    """writer-b : création refusée (403 dialogue_access_denied), conversation de writer-a introuvable."""
    conversation_id = _create(env).json()["id"]
    env.as_user("writer-b")

    denied = _create(env)
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "dialogue_access_denied"
    assert env.client.get(f"{BASE}/{conversation_id}").status_code == 404
    assert env.client.post(
        f"{BASE}/{conversation_id}/messages", json={"content": "?"}
    ).status_code == 404
    assert env.client.delete(f"{BASE}/{conversation_id}").status_code == 404


def test_node_without_trace_returns_404(env: Env) -> None:
    """Nœud écrit à la main ⇒ 404 generation_trace_not_found, rien n'est créé."""
    response = _create(env, node_id="MANUAL")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "generation_trace_not_found"
    assert env.client.get(BASE).json() == []


def test_llm_error_returns_502_and_persists_nothing(env: Env) -> None:
    """Réponse « Erreur: … » ⇒ 502 llm_error, aucun message."""
    conversation_id = _create(env).json()["id"]
    env.scripted_answers.append("Erreur: fournisseur indisponible")
    response = env.client.post(f"{BASE}/{conversation_id}/messages", json={"content": "Pourquoi ?"})
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "llm_error"
    assert env.client.get(f"{BASE}/{conversation_id}").json()["messages"] == []


def test_budget_exceeded_returns_429(env: Env) -> None:
    """Budget dépassé ⇒ 429 QUOTA_EXCEEDED, aucun appel LLM."""
    conversation_id = _create(env).json()["id"]
    env.budget.check_budget.return_value = {"allowed": False, "percentage": 101.0, "warning": "Budget dépassé"}
    response = env.client.post(f"{BASE}/{conversation_id}/messages", json={"content": "Pourquoi ?"})
    assert response.status_code == 429
    assert response.json()["error"]["code"] == "QUOTA_EXCEEDED"
    assert env.llm_calls == []


def test_full_conversation_returns_409(env: Env) -> None:
    """40 messages déjà présents ⇒ 409 conversation_full, aucun appel LLM."""
    conversation_id = _create(env).json()["id"]
    for index in range(20):
        env.repository.append_exchange(
            conversation_id,
            NewAIConversationMessage(id=f"u{index}", role="user", content="q", created_at="t"),
            NewAIConversationMessage(id=f"a{index}", role="assistant", content="r", created_at="t"),
            updated_at="t",
            max_messages=40,
        )
    response = env.client.post(f"{BASE}/{conversation_id}/messages", json={"content": "Encore ?"})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "conversation_full"
    assert env.llm_calls == []


def test_revoked_share_returns_403_on_read_and_message(env: Env) -> None:
    """Partage révoqué après création ⇒ 403 dialogue_access_denied sur GET et POST message."""
    assert env.client.post(
        "/api/v1/dialogues/D/shares", json={"username": "writer-b"}
    ).status_code in (200, 201)
    env.as_user("writer-b")
    created = _create(env)
    assert created.status_code == 201, created.text
    conversation_id = created.json()["id"]

    env.as_user("writer-a")
    assert env.client.delete("/api/v1/dialogues/D/shares/writer-b").status_code in (200, 204)

    env.as_user("writer-b")
    read = env.client.get(f"{BASE}/{conversation_id}")
    assert read.status_code == 403
    assert read.json()["error"]["code"] == "dialogue_access_denied"
    message = env.client.post(f"{BASE}/{conversation_id}/messages", json={"content": "?"})
    assert message.status_code == 403
    assert message.json()["error"]["code"] == "dialogue_access_denied"


def test_guest_cannot_write(env: Env) -> None:
    """Invité ⇒ 403 sur création, message et suppression."""
    conversation_id = _create(env).json()["id"]
    env.as_user("guest", role="guest")
    assert _create(env).status_code == 403
    assert env.client.post(f"{BASE}/{conversation_id}/messages", json={"content": "?"}).status_code == 403
    assert env.client.delete(f"{BASE}/{conversation_id}").status_code == 403


def test_list_filters_and_delete(env: Env) -> None:
    """Liste filtrée par dialogue / nœud ; suppression 204 puis 404."""
    _seed_generation(env.usage, "D", "M")
    on_n = _create(env).json()["id"]
    on_m = _create(env, node_id="M").json()["id"]

    by_node = env.client.get(BASE, params={"dialogue_id": "D", "node_id": "N"})
    assert [c["id"] for c in by_node.json()] == [on_n]
    by_dialogue = env.client.get(BASE, params={"dialogue_id": "D.json"})
    assert {c["id"] for c in by_dialogue.json()} == {on_n, on_m}
    assert by_dialogue.json()[0]["message_count"] == 0
    assert env.client.get(BASE, params={"node_id": "N"}).status_code == 422

    assert env.client.delete(f"{BASE}/{on_m}").status_code == 204
    assert env.client.get(f"{BASE}/{on_m}").status_code == 404


@pytest.mark.parametrize("content", ["", "   ", "x" * 4001])
def test_message_content_validation(env: Env, content: str) -> None:
    """Contenu vide, blanc ou au-delà de 4000 caractères ⇒ 422."""
    conversation_id = _create(env).json()["id"]
    response = env.client.post(f"{BASE}/{conversation_id}/messages", json={"content": content})
    assert response.status_code == 422
    assert env.llm_calls == []


def test_unknown_subject_kind_is_rejected(env: Env) -> None:
    """Sujet inconnu de l'union discriminée ⇒ 422."""
    response = env.client.post(BASE, json={"subject": {"kind": "code_assist", "question": "x"}})
    assert response.status_code == 422


def test_unknown_requested_model_returns_422(env: Env) -> None:
    """Modèle demandé absent de la configuration ⇒ 422 unknown_model, rien n'est créé."""
    response = env.client.post(
        BASE,
        json={
            "subject": {"kind": "dialogue_node", "dialogue_id": "D", "node_id": "N"},
            "llm_model_identifier": "gpt-imaginaire",
        },
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "unknown_model"
    assert env.client.get(BASE).json() == []


def test_real_container_wiring_with_dummy_client(
    tmp_path: Path, isolated_app_database: DatabaseConnection
) -> None:
    """Câblage réel du container (sans surcharge du service) : création puis question, client Dummy sans clé."""
    dialogue_dir = tmp_path / "Dialogues"
    layout_dir = tmp_path / "Layouts"
    dialogue_dir.mkdir()
    layout_dir.mkdir()
    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.return_value = dialogue_dir
    config.get_unity_layouts_path.return_value = layout_dir
    isolated_app_database.execute(
        "INSERT INTO users(id, username, role, is_active, created_at, updated_at) "
        "VALUES ('writer-a', 'writer-a', 'writer', 1, datetime('now'), datetime('now'))"
    )
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_current_user] = lambda: _user("writer-a")
    try:
        client = TestClient(app)
        assert client.put(
            "/api/v1/documents/D",
            json={"document": {"schemaVersion": "1.2.0", "nodes": []}, "revision": 1},
        ).status_code == 200
        _seed_generation(app.state.container.get_llm_usage_service(), "D", "N")

        created = _create_with(client)
        assert created.status_code == 201, created.text
        assert created.json()["generation"]["output_text"] == NODE_OUTPUT

        answered = client.post(
            f"{BASE}/{created.json()['id']}/messages", json={"content": "Pourquoi ce ton ?"}
        )
        assert answered.status_code == 201, answered.text
        assert "DummyLLMClient" in answered.json()["assistant_message"]["content"]
        assert len(client.get(f"{BASE}/{created.json()['id']}").json()["messages"]) == 2
    finally:
        app.dependency_overrides.clear()


def _preview(env: Env, node_id: str = "N", content: str = "") -> Any:
    return env.client.post(
        f"{BASE}/preview",
        json={
            "subject": {"kind": "dialogue_node", "dialogue_id": "D", "node_id": node_id},
            "content": content,
        },
    )


def test_preview_shows_trace_and_estimate_without_call_or_creation(env: Env) -> None:
    """Aperçu : réplique générée, option gardée, estimation en $ et €, aucun appel ni conversation."""
    record = env.usage.find_node_generation_record(("D", "D.json"), "N").record
    assert record is not None and record.call_id
    env.usage.record_option_kept(record.call_id, "D", "N", 2, 3)

    response = _preview(env)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["generation"]["output_line"] == "Halte !"
    assert body["generation"]["reasoning_summary"] == REASONING
    assert (body["generation"]["option_rank"], body["generation"]["option_count"]) == (2, 3)
    assert body["max_messages"] == 40
    estimate = body["estimate"]
    assert estimate["model_name"] == "gpt-6.1-terra"
    assert estimate["completion_tokens"] == 1000
    assert estimate["prompt_tokens"] > 0
    assert estimate["estimated_cost_eur"] == pytest.approx(estimate["estimated_cost_usd"] * 0.92, rel=1e-3)

    longer = _preview(env, content="x" * 400).json()["estimate"]
    assert longer["prompt_tokens"] == estimate["prompt_tokens"] + 100
    assert env.llm_calls == []
    assert env.client.get(BASE).json() == []


def test_preview_access_trace_and_guest(env: Env) -> None:
    """Aperçu : 404 sans trace, 403 sans droit d'édition, invité refusé."""
    missing = _preview(env, node_id="MANUAL")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "generation_trace_not_found"

    env.as_user("writer-b")
    denied = _preview(env)
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "dialogue_access_denied"

    env.as_user("guest", role="guest")
    assert _preview(env).status_code == 403
    assert env.llm_calls == []


def test_conversation_carries_output_line_option_and_max_messages(env: Env) -> None:
    """Création et détail : ``output_line``, option copiée à la création, plafond de messages."""
    record = env.usage.find_node_generation_record(("D", "D.json"), "N").record
    assert record is not None and record.call_id
    env.usage.record_option_kept(record.call_id, "D", "N", 1, 4)
    created = _create(env).json()
    assert created["max_messages"] == 40
    assert created["generation"]["output_line"] == "Halte !"
    assert created["generation"]["option_rank"] == 1
    detail = env.client.get(f"{BASE}/{created['id']}").json()
    assert detail["generation"]["output_line"] == "Halte !"
    assert detail["max_messages"] == 40


def test_turn_estimate_counts_history_and_question(env: Env) -> None:
    """Estimation d'un tour : aucun appel, grandit avec l'historique et la question ; invité refusé."""
    conversation_id = _create(env).json()["id"]
    first = env.client.post(f"{BASE}/{conversation_id}/estimate", json={})
    assert first.status_code == 200, first.text
    with_question = env.client.post(
        f"{BASE}/{conversation_id}/estimate", json={"content": "y" * 40}
    ).json()
    assert with_question["prompt_tokens"] == first.json()["prompt_tokens"] + 10

    env.scripted_answers.append("Une réponse assez longue pour compter." * 4)
    env.client.post(f"{BASE}/{conversation_id}/messages", json={"content": "Pourquoi ?"})
    after = env.client.post(f"{BASE}/{conversation_id}/estimate", json={}).json()
    assert after["prompt_tokens"] > first.json()["prompt_tokens"]
    assert len(env.llm_calls) == 1

    env.as_user("guest", role="guest")
    assert env.client.post(f"{BASE}/{conversation_id}/estimate", json={}).status_code == 403
    env.as_user("writer-b")
    assert env.client.post(f"{BASE}/{conversation_id}/estimate", json={}).status_code == 404


def _create_with(client: TestClient) -> Any:
    return client.post(
        BASE,
        json={"subject": {"kind": "dialogue_node", "dialogue_id": "D", "node_id": "N"}},
    )


# --- Sujets « Demander » (story 20.22) ---------------------------------------------

GDD_SUBJECT = {"kind": "gdd_query", "question": "Que craint la Forgeronne ?"}
UI_SUBJECT = {
    "kind": "ui_help",
    "question": "Comment lancer un lot ?",
    "screen": "accueil",
    "shortcuts": ["CTRL+K · Ouvrir la palette"],
}


def test_gdd_preview_lists_fiches_without_call_or_creation(env: Env) -> None:
    """Aperçu GDD : fiches trouvées et estimation, aucun appel, aucune conversation."""
    response = env.client.post(f"{BASE}/preview", json={"subject": GDD_SUBJECT, "content": "Que craint-elle ?"})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["generation"]["sources"] == [
        {
            "key": "1",
            "kind": "fiche",
            "name": "Forgeronne",
            "category": "personnages",
            "category_label": "Personnages",
            "entry_id": FICHE_ID,
            "guide_id": None,
            "section_id": None,
        }
    ]
    assert body["generation"]["output_line"] is None
    assert body["estimate"]["model_name"] == "gpt-6-luna"
    assert body["estimate"]["prompt_tokens"] > 0
    assert body["estimate"]["estimated_cost_eur"] >= 0
    assert env.llm_calls == []
    assert env.client.get(BASE).json() == []


def test_gdd_turn_returns_cited_sources(env: Env) -> None:
    """Création puis tour : la ligne SOURCES disparaît, la fiche citée revient en source."""
    created = env.client.post(BASE, json={"subject": GDD_SUBJECT})
    assert created.status_code == 201, created.text
    conversation = created.json()
    assert conversation["title"] == "Que craint la Forgeronne ?"
    assert conversation["subject"] == GDD_SUBJECT
    assert [s["key"] for s in conversation["generation"]["sources"]] == ["1"]

    env.scripted_answers.append("Elle craint le froid.\n\nSOURCES : 1, 7")
    turn = env.client.post(f"{BASE}/{conversation['id']}/messages", json={"content": GDD_SUBJECT["question"]})
    assert turn.status_code == 201, turn.text
    answer = turn.json()["assistant_message"]
    assert answer["content"] == "Elle craint le froid."
    assert [(s["name"], s["entry_id"]) for s in answer["sources"]] == [("Forgeronne", FICHE_ID)]
    assert turn.json()["user_message"]["sources"] == []
    call = env.llm_calls[0]
    assert "SOURCES" in call["instructions"]
    assert "[1] Forgeronne — Personnages" in call["context"][0]["content"]

    detail = env.client.get(f"{BASE}/{conversation['id']}").json()
    assert detail["messages"][1]["content"] == "Elle craint le froid."
    assert detail["messages"][1]["sources"][0]["entry_id"] == FICHE_ID
    # Le texte stocké garde la ligne : le modèle relit sa convention au tour suivant.
    env.scripted_answers.append("Rien de plus.\nSOURCES : aucune")
    env.client.post(f"{BASE}/{conversation['id']}/messages", json={"content": "Et encore ?"})
    assert env.llm_calls[1]["context"][-1]["content"].endswith("SOURCES : 1, 7")


def test_ui_help_preview_and_turn_cite_guides(env: Env) -> None:
    """Aide : écran ouvert en premier, puis le guide pertinent ; la réponse cite la section."""
    preview = env.client.post(f"{BASE}/preview", json={"subject": UI_SUBJECT})
    assert preview.status_code == 200, preview.text
    sources = preview.json()["generation"]["sources"]
    assert [(s["guide_id"], s["section_id"]) for s in sources] == [
        ("ecrans", "accueil"),
        ("lot", "lancer-un-lot"),
    ]
    assert preview.json()["generation"]["screen_label"] == "Accueil"

    conversation_id = env.client.post(BASE, json={"subject": UI_SUBJECT}).json()["id"]
    env.scripted_answers.append("Ouvrez le tiroir Lot.\nSOURCES : 2")
    turn = env.client.post(f"{BASE}/{conversation_id}/messages", json={"content": UI_SUBJECT["question"]})
    answer = turn.json()["assistant_message"]
    assert answer["content"] == "Ouvrez le tiroir Lot."
    assert answer["sources"] == [
        {
            "key": "2",
            "kind": "guide",
            "name": "Lancer un lot",
            "category": None,
            "category_label": "Lot",
            "entry_id": None,
            "guide_id": "lot",
            "section_id": "lancer-un-lot",
        }
    ]


def test_ui_help_estimate_counts_the_guides_actually_sent(env: Env) -> None:
    """L'estimation montrée avant l'envoi compte tout le texte que le modèle recevra, guides compris."""
    question = UI_SUBJECT["question"]
    preview = env.client.post(f"{BASE}/preview", json={"subject": UI_SUBJECT, "content": question}).json()
    conversation_id = env.client.post(BASE, json={"subject": UI_SUBJECT}).json()["id"]
    env.scripted_answers.append("Voilà.\nSOURCES : aucune")
    env.client.post(f"{BASE}/{conversation_id}/messages", json={"content": question})
    call = env.llm_calls[0]
    sent = "".join(m["content"] for m in call["context"])
    assert "La liste des scènes." in sent and "CTRL+MAJ+↵ ouvre le tiroir Lot." in sent
    assert preview["estimate"]["prompt_tokens"] == (len(call["instructions"]) + len(sent) + len(question)) // 4


@pytest.mark.parametrize("subject", [GDD_SUBJECT, UI_SUBJECT])
def test_guest_refused_on_ask_routes(env: Env, subject: Dict[str, Any]) -> None:
    """Invité : 403 sur aperçu, création, question et estimation ; aucun appel."""
    conversation_id = env.client.post(BASE, json={"subject": subject}).json()["id"]
    env.as_user("guest", role="guest")
    assert env.client.post(f"{BASE}/preview", json={"subject": subject}).status_code == 403
    assert env.client.post(BASE, json={"subject": subject}).status_code == 403
    assert env.client.post(f"{BASE}/{conversation_id}/messages", json={"content": "?"}).status_code == 403
    assert env.client.post(f"{BASE}/{conversation_id}/estimate", json={"content": "?"}).status_code == 403
    assert env.llm_calls == []


@pytest.mark.parametrize(
    "subject",
    [
        {"kind": "ui_help", "question": "Où ?", "screen": "admin"},
        {"kind": "ui_help", "question": "Où ?", "screen": "accueil", "shortcuts": ["x" * 161]},
        {"kind": "gdd_query", "question": "   "},
    ],
)
def test_invalid_ask_subject_returns_422(env: Env, subject: Dict[str, Any]) -> None:
    """Écran inconnu, raccourci trop long, question vide ⇒ 422, rien de créé."""
    assert env.client.post(f"{BASE}/preview", json={"subject": subject}).status_code == 422
    assert env.client.post(BASE, json={"subject": subject}).status_code == 422
    assert env.client.get(BASE).json() == []


def test_list_mixes_ask_and_node_subjects(env: Env) -> None:
    """La liste sans filtre rend tous les sujets ; le filtre par dialogue ignore les questions."""
    on_node = _create(env).json()["id"]
    on_gdd = env.client.post(BASE, json={"subject": GDD_SUBJECT}).json()["id"]
    on_ui = env.client.post(BASE, json={"subject": UI_SUBJECT}).json()["id"]
    listed = env.client.get(BASE)
    assert listed.status_code == 200, listed.text
    assert {c["id"] for c in listed.json()} == {on_node, on_gdd, on_ui}
    by_dialogue = env.client.get(BASE, params={"dialogue_id": "D"}).json()
    assert [c["id"] for c in by_dialogue] == [on_node]


INTENTION = "Faire douter le garde pour ouvrir une négociation."


def test_intention_of_the_generation_in_preview_and_conversation(env: Env) -> None:
    """Story 20.23 : l'intention de la sortie revient dans l'aperçu et la conversation ; sinon nulle."""
    _seed_generation(
        env.usage,
        "D",
        "M",
        json.dumps(
            {"title": "Garde", "intention": f" {INTENTION} ", "node": {"line": "Halte !"}},
            ensure_ascii=False,
        ),
    )
    preview = _preview(env, node_id="M")
    assert preview.status_code == 200, preview.text
    assert preview.json()["generation"]["intention"] == INTENTION
    assert preview.json()["generation"]["output_line"] == "Halte !"

    created = _create(env, node_id="M").json()
    assert created["generation"]["intention"] == INTENTION
    detail = env.client.get(f"{BASE}/{created['id']}").json()
    assert detail["generation"]["intention"] == INTENTION

    assert _preview(env).json()["generation"]["intention"] is None
