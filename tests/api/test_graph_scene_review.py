"""Relire la scène (story 20.14 lot B) : ``POST …/graph/scene-review`` et son estimation.

Un faux client LLM rend des notes structurées et trace son usage dans le vrai
``LLMUsageService`` (dépôt fichier temporaire), comme un client réel.
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import (
    get_config_service,
    get_context_builder,
    get_cost_governance_service,
    get_graph_prompt_context_factory,
    get_llm_pricing_service,
    get_llm_usage_service,
    get_token_estimation_service,
)
from api.main import app
from api.middleware.cost_governance import _is_cost_governed_generation_path
from api.routers.auth import get_current_user
from utils.utf16 import utf16_offset_to_index
from core.errors import INTERNAL_ERROR_MESSAGE
from core.llm.answers import UnusableAnswer, UnusableReason
from core.llm.errors import LLMProviderError, TIMED_OUT_MESSAGE
from core.llm.llm_client import DummyLLMClient, ILLMClient
from services.configuration_service import ConfigurationService
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_service import LLMUsageService
from services.repositories.llm_usage_repository import FileLLMUsageRepository
from services.repositories.sqlite.connection import DatabaseConnection
from services.generation_stream import TRUNCATED_FIXED_LENGTH_MESSAGE, UNUSABLE_ANSWER_MESSAGE
from services.scene_review import REVIEW_COMPLETION_TOKENS, SceneReviewLLMResponse
from services.token_estimation_service import expected_completion_tokens

GRAPH = "/api/v1/unity-dialogues/graph"
SECRET = "sk-test-SECRET-123"
LINE = "Ha. 😀 *Il pose la lime.* Vous ne cédez pas la toile, Maîtresse."
CHOICE = "Lie l'objet à ma tapeisserie."


def _llm_notes() -> SceneReviewLLMResponse:
    return SceneReviewLLMResponse.model_validate(
        {
            "notes": [
                {
                    "ref": "[N1|line]",
                    "kind": "quality",
                    "title": "Image reprise",
                    "comment": "La toile revient.",
                    "excerpt": "pas la toile",
                    "related": [{"ref": "[START|line]", "excerpt": "la toile"}],
                },
                {
                    "ref": "[N1|choice|c1]",
                    "kind": "language",
                    "title": "Faute probable « tapeisserie »",
                    "comment": "Tapisserie.",
                    "excerpt": "tapeisserie",
                    "related": [],
                },
                {
                    "ref": "[N1|line]",
                    "kind": "language",
                    "title": "Inventée",
                    "comment": "c",
                    "excerpt": "ce passage n'existe pas",
                    "related": [],
                },
            ]
        }
    )


MODEL_FAILURES = [
    (LLMProviderError(429, provider_detail=SECRET), "saturé ou son quota est atteint", "api_error"),
    (LLMProviderError(503, provider_detail=SECRET), "indisponible pour le moment", "api_error"),
    (LLMProviderError(401, refused=True, provider_detail=SECRET), "a refusé la demande", "api_error"),
    (LLMProviderError(None, timed_out=True, provider_detail=SECRET), "La demande a pu être facturée", "timeout"),
    (RuntimeError(f"401 invalid api key {SECRET}"), INTERNAL_ERROR_MESSAGE, "internal"),
]
FAILURE_IDS = ["saturation", "panne", "refus", "délai", "imprévu"]


class FakeReviewClient(ILLMClient):
    """Client factice : rend ``outputs`` (ou lève ``error``) et trace l'appel réussi."""

    max_tokens = 16000

    def __init__(self, usage: LLMUsageService, request_id: str, outputs: List[Any], error: Optional[Exception], delay: float) -> None:
        self.usage = usage
        self.request_id = request_id
        self.outputs = outputs
        self.error = error
        self.delay = delay
        self.prompts: List[str] = []
        self.last_call_cost = 0.0031
        self.max_tokens = FakeReviewClient.max_tokens

    async def generate_variants(
        self,
        prompt: str,
        k: int = 1,
        response_model: Any = None,
        previous_dialogue_context: Optional[List[Dict[str, Any]]] = None,
        user_system_prompt_override: Optional[str] = None,
    ) -> List[Any]:
        """Rend la réponse prévue et trace un usage réussi."""
        assert response_model is SceneReviewLLMResponse
        self.prompts.append(prompt)
        await asyncio.sleep(self.delay)
        if self.error is not None:
            raise self.error
        self.usage.track_usage(
            request_id=self.request_id,
            model_name="gpt-6.2-sol",
            prompt_tokens=1200,
            completion_tokens=300,
            total_tokens=1500,
            duration_ms=1,
            success=True,
            endpoint="graph/scene-review",
            prompt=prompt,
            response=json.dumps({"output": []}),
        )
        return self.outputs


def _user(user_id: str, role: str = "writer") -> Dict[str, object]:
    return {"id": user_id, "username": user_id, "role": role, "is_active": True}


@pytest.fixture
def usage(tmp_path: Path) -> LLMUsageService:
    """Suivi d'usage réel sur dépôt fichier temporaire."""
    return LLMUsageService(
        repository=FileLLMUsageRepository(storage_dir=str(tmp_path / "usage")),
        pricing_service=LLMPricingService(),
    )


@pytest.fixture
def api(
    usage: LLMUsageService,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    isolated_app_database: DatabaseConnection,
) -> Iterator[Dict[str, Any]]:
    """API graphe avec client LLM factice, estimation fixe et budget pilotable."""
    dialogue_dir = tmp_path / "Dialogues"
    layout_dir = tmp_path / "Layouts"
    dialogue_dir.mkdir()
    layout_dir.mkdir()
    config = MagicMock(spec=ConfigurationService)
    config.get_llm_config.return_value = {}
    config.get_available_llm_models.return_value = []
    config.get_llm_fallback_chain.return_value = []
    config.get_unity_dialogues_path.return_value = dialogue_dir
    config.get_unity_layouts_path.return_value = layout_dir
    for user_id in ("writer-a", "writer-b"):
        isolated_app_database.execute(
            "INSERT INTO users(id, username, role, is_active, created_at, updated_at) "
            "VALUES (?, ?, 'writer', 1, datetime('now'), datetime('now'))",
            (user_id, user_id),
        )
    context_builder = MagicMock()
    context_builder.get_characters_names.return_value = []
    factory = MagicMock()
    factory.default_system_prompt.return_value = "SYSTÈME DU SERVEUR"
    factory.build.return_value.render.side_effect = lambda body, max_choices: f"<prompt max={max_choices}>{body}</prompt>"
    tokens = MagicMock()
    tokens.estimate_tokens.side_effect = lambda text, model: (len(text) // 4, 999)
    pricing = MagicMock()
    pricing.calculate_cost.side_effect = lambda **kw: (kw["prompt_tokens"] + kw["completion_tokens"]) / 1_000_000
    cost = MagicMock()
    cost.check_budget.return_value = {"allowed": True, "percentage": 10.0}
    state: Dict[str, Any] = {"outputs": [_llm_notes()], "error": None, "delay": 0, "clients": [], "dummy": False}

    def create_client(model_id: Any, config_service: Any, usage_service: Any, request_id: Any, endpoint: Any = None) -> Any:
        if state["dummy"]:
            client: Any = DummyLLMClient(delay_seconds=0)
        else:
            client = FakeReviewClient(usage_service, request_id, state["outputs"], state["error"], state["delay"])
        state["clients"].append(client)
        return client

    monkeypatch.setattr("api.routers.graph_scene_review.create_llm_client_for_router", create_client)
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_context_builder] = lambda: context_builder
    app.dependency_overrides[get_llm_usage_service] = lambda: usage
    app.dependency_overrides[get_graph_prompt_context_factory] = lambda: factory
    app.dependency_overrides[get_token_estimation_service] = lambda: tokens
    app.dependency_overrides[get_llm_pricing_service] = lambda: pricing
    app.dependency_overrides[get_cost_governance_service] = lambda: cost
    app.dependency_overrides[get_current_user] = lambda: _user("writer-a")
    client = TestClient(app)
    assert client.put(
        "/api/v1/documents/D",
        json={"document": {"schemaVersion": "1.2.0", "nodes": []}, "revision": 1},
    ).status_code == 200
    try:
        yield {"client": client, "state": state, "factory": factory, "cost": cost}
    finally:
        app.dependency_overrides.clear()


def _body(**overrides: Any) -> Dict[str, Any]:
    body: Dict[str, Any] = {
        "dialogue_id": "D",
        "context_selections": {"characters_full": ["Grish T'vok"], "characters_excerpt": []},
        "npc_speaker_id": "Grish T'vok",
        "player_character_id": "Uresaïr",
        "narrative_tags": ["sec"],
        "dialogue_nodes": [
            {"id": "START", "speaker": "Grish T'vok", "line": "Gardez la toile.", "choices": [{"text": "Montrez-moi.", "targetNode": "N1"}]},
            {"id": "N1", "speaker": "Grish T'vok", "line": LINE, "choices": [{"choiceId": "c1", "text": CHOICE, "targetNode": "END"}]},
        ],
    }
    body.update(overrides)
    return body


def _notes(response: Any) -> List[Dict[str, Any]]:
    assert response.status_code == 200, response.text
    return response.json()["notes"]


def test_review_anchors_notes_in_utf16_and_annotates_call(api: Dict[str, Any], usage: LLMUsageService) -> None:
    """Notes ancrées (emoji compris), coût réel USD/EUR, appel relié au dialogue sans nœud."""
    response = api["client"].post(f"{GRAPH}/scene-review", json=_body())
    data = response.json()
    notes = _notes(response)
    llm = [n for n in notes if n["kind"] != "slop"]
    assert [n["title"] for n in llm] == ["Image reprise", "Faute probable « tapeisserie »"]
    quality = llm[0]
    start = utf16_offset_to_index(LINE, quality["start"])
    end = utf16_offset_to_index(LINE, quality["end"])
    assert LINE[start:end] == quality["excerpt"] == "pas la toile"
    assert quality["start"] == LINE.index("pas la toile") + 1
    assert quality["related"] == [
        {"node_id": "START", "field": "line", "choice_id": None, "start": 7, "end": 15, "excerpt": "la toile"}
    ]
    assert llm[1]["field"] == "choice" and llm[1]["choice_id"] == "c1"
    assert data["reviewed_at"]
    assert data["cost_usd"] == pytest.approx(0.0031)
    assert data["cost_eur"] == pytest.approx(round(0.0031 * 0.92, 6))
    record = usage.get_record_by_call_id(data["call_id"])
    assert record is not None
    assert record.dialogue_id == "D"
    assert record.node_id is None


def test_prompt_marks_each_field_and_renders_without_choices(api: Dict[str, Any]) -> None:
    """Fiche de scène au contexte, lignes repérées, rendu sans réponses à écrire."""
    assert api["client"].post(f"{GRAPH}/scene-review", json=_body()).status_code == 200
    build = api["factory"].build.call_args
    assert build.kwargs["npc_speaker_id"] == "Grish T'vok"
    assert build.kwargs["player_character_id"] == "Uresaïr"
    prompt = api["state"]["clients"][0].prompts[0]
    assert "<prompt max=0>" in prompt
    assert f"[N1|line] Grish T'vok: {LINE}" in prompt
    assert f"[N1|choice|c1] Uresaïr: {CHOICE}" in prompt
    assert "[START|choice|__idx_0] Uresaïr: Montrez-moi." in prompt


def test_slop_is_joined_even_without_model_notes(api: Dict[str, Any]) -> None:
    """Le modèle ne relève rien : les notes heuristiques sont là quand même."""
    api["state"]["outputs"] = [SceneReviewLLMResponse(notes=[])]
    body = _body()
    body["dialogue_nodes"][0]["line"] = "Permettez-moi de vous recoudre."
    notes = _notes(api["client"].post(f"{GRAPH}/scene-review", json=body))
    assert notes and all(n["kind"] == "slop" for n in notes)
    line = body["dialogue_nodes"][0]["line"]
    for note in notes:
        if note["node_id"] == "START" and note["field"] == "line":
            assert line[note["start"] : note["end"]] == note["excerpt"]


def test_estimate_converts_to_euros_without_llm_call(api: Dict[str, Any]) -> None:
    """Estimation : tokens, USD, EUR convertis par le serveur, aucun client créé."""
    response = api["client"].post(f"{GRAPH}/scene-review/estimate", json=_body())
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["prompt_tokens"] > 0
    assert data["completion_tokens"] > 0
    assert data["estimated_cost_eur"] == pytest.approx(round(data["estimated_cost_usd"] * 0.92, 6))
    assert api["state"]["clients"] == []


def test_estimate_is_outside_the_middleware_prefilter() -> None:
    """La passe passe par le pré-filtre de coût, l'estimation non."""
    assert _is_cost_governed_generation_path(f"{GRAPH}/scene-review")
    assert not _is_cost_governed_generation_path(f"{GRAPH}/scene-review/estimate")


def test_empty_nodes_are_422(api: Dict[str, Any]) -> None:
    """Sans nœud : 422, aucun appel."""
    assert api["client"].post(f"{GRAPH}/scene-review", json=_body(dialogue_nodes=[])).status_code == 422
    assert api["state"]["clients"] == []


def test_scene_without_text_is_422_scene_empty_without_llm_call(api: Dict[str, Any]) -> None:
    """Répliques et réponses toutes vides : 422 ``scene_empty`` à l'estimation comme à la passe."""
    nodes = [{"id": "START", "line": "  ", "choices": [{"text": ""}]}, {"id": "N1", "line": ""}]
    for path in (f"{GRAPH}/scene-review/estimate", f"{GRAPH}/scene-review"):
        response = api["client"].post(path, json=_body(dialogue_nodes=nodes))
        assert response.status_code == 422, response.text
        assert response.json()["error"]["code"] == "scene_empty"
        assert response.json()["error"]["message"] == "Scène vide : rien à relire."
    assert api["state"]["clients"] == []


def test_max_completion_tokens_does_not_cap_the_review(api: Dict[str, Any]) -> None:
    """La longueur maximale d'une réplique ne borne ni l'estimation ni l'appel de la passe."""
    estimate = api["client"].post(f"{GRAPH}/scene-review/estimate", json=_body(max_completion_tokens=200))
    assert estimate.status_code == 200, estimate.text
    assert estimate.json()["completion_tokens"] == expected_completion_tokens(
        REVIEW_COMPLETION_TOKENS, estimate.json()["model_id"]
    )
    assert api["client"].post(f"{GRAPH}/scene-review", json=_body(max_completion_tokens=200)).status_code == 200
    assert getattr(api["state"]["clients"][0], "max_tokens", None) == FakeReviewClient.max_tokens


def test_budget_refused_is_429_without_llm_call(api: Dict[str, Any]) -> None:
    """Budget atteint sur l'estimation : 429 ``QUOTA_EXCEEDED``, aucun appel."""
    api["cost"].check_budget.return_value = {"allowed": False, "percentage": 100.0, "warning": "Quota atteint"}
    response = api["client"].post(f"{GRAPH}/scene-review", json=_body())
    assert response.status_code == 429
    assert "QUOTA_EXCEEDED" in response.text
    assert api["state"]["clients"] == []


@pytest.mark.parametrize(("error", "message", "code"), MODEL_FAILURES, ids=FAILURE_IDS)
def test_model_failure_names_its_cause_without_provider_detail(
    api: Dict[str, Any], error: Exception, message: str, code: str
) -> None:
    """L'auteur apprend s'il faut attendre, changer de modèle ou vérifier la dépense ; jamais le détail."""
    api["state"]["error"] = error
    response = api["client"].post(f"{GRAPH}/scene-review", json=_body())
    assert response.status_code == 502
    assert message in response.json()["error"]["message"]
    assert response.json()["error"]["code"] == code
    assert SECRET not in response.text


def test_answer_later_than_the_browser_waits_is_cut_and_said(
    api: Dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Passé l'échéance de la requête, l'appel est coupé et l'écran dit que l'argent a pu partir."""
    monkeypatch.setattr("api.routers.graph_scene_review.REQUEST_DEADLINE_SECONDS", 0.01)
    api["state"]["delay"] = 30
    response = api["client"].post(f"{GRAPH}/scene-review", json=_body())
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "timeout"
    assert response.json()["error"]["message"] == TIMED_OUT_MESSAGE


@pytest.mark.parametrize(
    ("outputs", "message"),
    [
        ([], UNUSABLE_ANSWER_MESSAGE),
        ([UnusableAnswer(UnusableReason.UNSTRUCTURED, SECRET)], UNUSABLE_ANSWER_MESSAGE),
        # La relecture ne suit pas la longueur maximale des Réglages : ne pas conseiller d'y toucher.
        ([UnusableAnswer(UnusableReason.OUTPUT_LIMIT, SECRET)], TRUNCATED_FIXED_LENGTH_MESSAGE),
    ],
    ids=["rien", "texte", "coupée"],
)
def test_unusable_answer_is_502_and_says_what_to_do(api: Dict[str, Any], outputs: List[Any], message: str) -> None:
    api["state"]["outputs"] = outputs
    response = api["client"].post(f"{GRAPH}/scene-review", json=_body())
    assert response.status_code == 502
    assert response.json()["error"]["message"] == message
    assert SECRET not in response.text


def test_guest_is_refused(api: Dict[str, Any]) -> None:
    """Invité : 403 sur les deux routes."""
    app.dependency_overrides[get_current_user] = lambda: _user("guest-1", role="guest")
    assert api["client"].post(f"{GRAPH}/scene-review", json=_body()).status_code == 403
    assert api["client"].post(f"{GRAPH}/scene-review/estimate", json=_body()).status_code == 403
    assert api["state"]["clients"] == []


def test_without_edit_right_is_403(api: Dict[str, Any]) -> None:
    """writer-b sur le dialogue de writer-a : 403 ``dialogue_access_denied``, aucun appel."""
    app.dependency_overrides[get_current_user] = lambda: _user("writer-b")
    response = api["client"].post(f"{GRAPH}/scene-review", json=_body())
    assert response.status_code == 403
    assert "dialogue_access_denied" in response.text
    assert api["client"].post(f"{GRAPH}/scene-review/estimate", json=_body()).status_code == 403
    assert api["state"]["clients"] == []


def test_dummy_client_gives_free_anchored_notes(api: Dict[str, Any]) -> None:
    """Client simulé : coût 0, une note `quality` liée et une `language`, toutes ancrées."""
    api["state"]["dummy"] = True
    response = api["client"].post(f"{GRAPH}/scene-review", json=_body())
    notes = _notes(response)
    assert response.json()["cost_usd"] == 0.0
    kinds = [n["kind"] for n in notes if n["kind"] != "slop"]
    assert sorted(kinds) == ["language", "quality"]
    texts = {("START", "line", None): "Gardez la toile.", ("N1", "line", None): LINE, ("N1", "choice", "c1"): CHOICE, ("START", "choice", "__idx_0"): "Montrez-moi."}
    for note in notes:
        text = texts[(note["node_id"], note["field"], note["choice_id"])]
        start = utf16_offset_to_index(text, note["start"])
        assert text[start : utf16_offset_to_index(text, note["end"])] == note["excerpt"]
