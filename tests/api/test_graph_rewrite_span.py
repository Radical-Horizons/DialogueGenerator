"""Réécrire une sélection (story 20.13) : ``POST …/graph/rewrite-span`` et son estimation.

Un faux client LLM rend des propositions structurées et trace son usage dans le vrai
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
from api.routers import graph_router_helpers
from api.routers.auth import get_current_user
from utils.utf16 import utf16_offset_to_index
from core.errors import INTERNAL_ERROR_MESSAGE
from core.llm.answers import UnusableAnswer, UnusableReason
from core.llm.errors import LLMProviderError, TIMED_OUT_MESSAGE
from core.llm.llm_client import ILLMClient
from services.configuration_service import ConfigurationService
from services.generation_stream import TRUNCATED_ANSWER_MESSAGE, UNUSABLE_ANSWER_MESSAGE
from services.graph_rewrite_span import (
    DEFAULT_REWRITE_INSTRUCTION,
    NO_VARIANT_MESSAGE,
    RewriteSpanInput,
    RewriteSpanLLMResponse,
    build_rewrite_body,
    clean_variants,
)
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_service import LLMUsageService
from services.repositories.llm_usage_repository import FileLLMUsageRepository
from services.repositories.sqlite.connection import DatabaseConnection

GRAPH = "/api/v1/unity-dialogues/graph"
SECRET = "sk-test-SECRET-123"
LINE = "Ha. *Il pose la lime.* Vous ne cédez pas la toile, Maîtresse."
SPAN = "pas la toile"
START = LINE.index(SPAN)


MODEL_FAILURES = [
    (LLMProviderError(429, provider_detail=SECRET), "saturé ou son quota est atteint", "api_error"),
    (LLMProviderError(503, provider_detail=SECRET), "indisponible pour le moment", "api_error"),
    (LLMProviderError(401, refused=True, provider_detail=SECRET), "a refusé la demande", "api_error"),
    (LLMProviderError(None, timed_out=True, provider_detail=SECRET), "La demande a pu être facturée", "timeout"),
    (RuntimeError(f"401 invalid api key {SECRET}"), INTERNAL_ERROR_MESSAGE, "internal"),
]
FAILURE_IDS = ["saturation", "panne", "refus", "délai", "imprévu"]


class FakeRewriteClient(ILLMClient):
    """Client factice : rend ``outputs`` (ou lève ``error``) et trace l'appel réussi."""

    def __init__(self, usage: LLMUsageService, request_id: str, outputs: List[Any], error: Optional[Exception], delay: float) -> None:
        self.usage = usage
        self.request_id = request_id
        self.outputs = outputs
        self.error = error
        self.delay = delay
        self.prompts: List[str] = []
        self.system_prompts: List[Optional[str]] = []
        self.last_call_cost = 0.0021

    async def generate_variants(
        self,
        prompt: str,
        k: int = 1,
        response_model: Any = None,
        previous_dialogue_context: Optional[List[Dict[str, Any]]] = None,
        user_system_prompt_override: Optional[str] = None,
    ) -> List[Any]:
        """Rend la réponse prévue et trace un usage réussi."""
        assert response_model is RewriteSpanLLMResponse
        self.prompts.append(prompt)
        self.system_prompts.append(user_system_prompt_override)
        await asyncio.sleep(self.delay)
        if self.error is not None:
            raise self.error
        self.usage.track_usage(
            request_id=self.request_id,
            model_name="gpt-6.2-sol",
            prompt_tokens=900,
            completion_tokens=40,
            total_tokens=940,
            duration_ms=1,
            success=True,
            endpoint="graph/rewrite-span",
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
    state: Dict[str, Any] = {
        "outputs": [RewriteSpanLLMResponse(variants=["rien", "rien du tout", "aucune toile"])],
        "error": None,
        "delay": 0,
        "clients": [],
    }

    def create_client(model_id: Any, config_service: Any, usage_service: Any, request_id: Any, endpoint: Any = None) -> Any:
        client = FakeRewriteClient(usage_service, request_id, state["outputs"], state["error"], state["delay"])
        state["clients"].append(client)
        return client

    monkeypatch.setattr("api.routers.graph_rewrite.create_llm_client_for_router", create_client)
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
        "node_id": "N1",
        "field": "line",
        "text": LINE,
        "start": START,
        "end": START + len(SPAN),
        "instruction": "plus sec",
        "context_selections": {"characters_full": ["Grish T'vok"], "characters_excerpt": []},
        "npc_speaker_id": "Grish T'vok",
        "player_character_id": "Uresaïr",
        "narrative_tags": ["sec"],
        "dialogue_nodes": [
            {"id": "START", "speaker": "Grish T'vok", "line": "Bienvenue.", "choices": [{"text": "Montrez-moi.", "targetNode": "N1"}]},
            {"id": "N1", "speaker": "Grish T'vok", "line": LINE, "choices": [{"choiceId": "c1", "text": "Je la garde.", "targetNode": "END"}]},
        ],
    }
    body.update(overrides)
    return body


def test_rewrite_returns_three_variants_cost_and_call_annotated(api: Dict[str, Any], usage: LLMUsageService) -> None:
    """Trois propositions, coût réel USD/EUR, appel tracké relié au dialogue et au nœud."""
    response = api["client"].post(f"{GRAPH}/rewrite-span", json=_body())
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["variants"] == ["rien", "rien du tout", "aucune toile"]
    assert data["cost_usd"] == pytest.approx(0.0021)
    assert data["cost_eur"] == pytest.approx(round(0.0021 * 0.92, 6))
    assert data["call_id"]
    record = usage.get_record_by_call_id(data["call_id"])
    assert record is not None
    assert record.dialogue_id == "D"
    assert record.node_id == "N1"


def test_prompt_carries_scene_span_instruction_and_history(api: Dict[str, Any]) -> None:
    """Fiche de scène au contexte, plage balisée, consigne, historique, rendu sans réponses."""
    assert api["client"].post(f"{GRAPH}/rewrite-span", json=_body()).status_code == 200
    build = api["factory"].build.call_args
    enriched = build.args[0]
    assert "Grish T'vok" in json.dumps(enriched, ensure_ascii=False)
    assert build.kwargs["npc_speaker_id"] == "Grish T'vok"
    assert build.kwargs["player_character_id"] == "Uresaïr"
    assert build.kwargs["narrative_tags"] == ["sec"]
    prompt = api["state"]["clients"][0].prompts[0]
    assert "<prompt max=0>" in prompt
    assert f"Vous ne cédez ⟦{SPAN}⟧, Maîtresse." in prompt
    assert "plus sec" in prompt
    assert "Grish T'vok: Bienvenue." in prompt
    assert "Uresaïr: Montrez-moi." in prompt
    assert api["state"]["clients"][0].system_prompts[0] == "SYSTÈME DU SERVEUR"


def test_empty_instruction_uses_server_default(api: Dict[str, Any]) -> None:
    """Consigne vide autorisée : celle du serveur part dans le prompt."""
    assert api["client"].post(f"{GRAPH}/rewrite-span", json=_body(instruction="")).status_code == 200
    assert DEFAULT_REWRITE_INSTRUCTION in api["state"]["clients"][0].prompts[0]


def test_choice_field_marks_choice_and_cites_the_line(api: Dict[str, Any]) -> None:
    """Réponse : la réplique est citée, la réponse porte la plage balisée."""
    body = _body(field="choice", choice_id="c1", text="Je la garde.", start=3, end=5)
    assert api["client"].post(f"{GRAPH}/rewrite-span", json=body).status_code == 200
    prompt = api["state"]["clients"][0].prompts[0]
    assert "Je ⟦la⟧ garde." in prompt
    assert LINE in prompt


def test_estimate_converts_to_euros_without_llm_call(api: Dict[str, Any]) -> None:
    """Estimation : tokens, USD, EUR convertis par le serveur, aucun client créé."""
    response = api["client"].post(f"{GRAPH}/rewrite-span/estimate", json=_body())
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["prompt_tokens"] > 0
    assert data["completion_tokens"] > 0
    assert data["estimated_cost_eur"] == pytest.approx(round(data["estimated_cost_usd"] * 0.92, 6))
    assert api["state"]["clients"] == []


@pytest.mark.parametrize(
    "overrides",
    [
        {"start": 5, "end": 5},
        {"start": 0, "end": len(LINE) + 1},
        {"start": 10, "end": 4},
        {"start": 3, "end": 4},  # une espace seule
        {"field": "choice", "choice_id": None},
    ],
    ids=["vide", "hors-bornes", "inversée", "espaces", "réponse-sans-clé"],
)
def test_invalid_span_is_422_without_llm_call(api: Dict[str, Any], overrides: Dict[str, Any]) -> None:
    """Plage invalide : 422 sur les deux routes, aucun appel."""
    body = _body(**overrides)
    assert api["client"].post(f"{GRAPH}/rewrite-span", json=body).status_code == 422
    assert api["client"].post(f"{GRAPH}/rewrite-span/estimate", json=body).status_code == 422
    assert api["state"]["clients"] == []


def test_budget_refused_is_429_without_llm_call(api: Dict[str, Any]) -> None:
    """Budget atteint sur l'estimation : 429, aucun appel."""
    api["cost"].check_budget.return_value = {"allowed": False, "percentage": 100.0, "warning": "Quota atteint"}
    response = api["client"].post(f"{GRAPH}/rewrite-span", json=_body())
    assert response.status_code == 429
    assert api["state"]["clients"] == []


@pytest.mark.parametrize(("error", "message", "code"), MODEL_FAILURES, ids=FAILURE_IDS)
def test_model_failure_names_its_cause_without_provider_detail(
    api: Dict[str, Any], error: Exception, message: str, code: str
) -> None:
    """L'auteur apprend s'il faut attendre, changer de modèle ou vérifier la dépense ; jamais le détail."""
    api["state"]["error"] = error
    response = api["client"].post(f"{GRAPH}/rewrite-span", json=_body())
    assert response.status_code == 502
    assert message in response.json()["error"]["message"]
    assert response.json()["error"]["code"] == code
    assert SECRET not in response.text


def test_answer_later_than_the_browser_waits_is_cut_and_said(
    api: Dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Passé l'échéance de la requête, l'appel est coupé et l'écran dit que l'argent a pu partir."""
    monkeypatch.setattr("api.routers.graph_rewrite.REQUEST_DEADLINE_SECONDS", 0.01)
    api["state"]["delay"] = 30
    response = api["client"].post(f"{GRAPH}/rewrite-span", json=_body())
    assert response.status_code == 502
    assert response.json()["error"]["code"] == "timeout"
    assert response.json()["error"]["message"] == TIMED_OUT_MESSAGE


def test_model_out_of_catalog_is_422_and_named(api: Dict[str, Any], monkeypatch: pytest.MonkeyPatch) -> None:
    """Un modèle retiré du catalogue est refusé avec son nom, sans texte factice ni 502."""
    config = app.dependency_overrides[get_config_service]()
    config.get_available_llm_models.return_value = [{"api_identifier": "gpt-6-luna"}]
    monkeypatch.setattr(
        "api.routers.graph_rewrite.create_llm_client_for_router",
        graph_router_helpers.create_llm_client_for_router,
    )
    response = api["client"].post(f"{GRAPH}/rewrite-span", json=_body(llm_model_identifier="modele-retire"))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "LLM_MODEL_UNKNOWN"
    assert "modele-retire" in response.json()["error"]["message"]


@pytest.mark.parametrize(
    ("outputs", "message"),
    [
        ([], UNUSABLE_ANSWER_MESSAGE),
        ([UnusableAnswer(UnusableReason.UNSTRUCTURED, SECRET)], UNUSABLE_ANSWER_MESSAGE),
        ([UnusableAnswer(UnusableReason.OUTPUT_LIMIT, SECRET)], TRUNCATED_ANSWER_MESSAGE),
        ([RewriteSpanLLMResponse(variants=["", "  ", SPAN])], NO_VARIANT_MESSAGE),
    ],
    ids=["rien", "texte", "coupée", "vides-ou-identiques"],
)
def test_unusable_answer_is_502_and_says_what_to_do(api: Dict[str, Any], outputs: List[Any], message: str) -> None:
    """Coupée par la longueur maximale, la réécriture se repaierait sans fin si rien ne le disait."""
    api["state"]["outputs"] = outputs
    response = api["client"].post(f"{GRAPH}/rewrite-span", json=_body())
    assert response.status_code == 502
    assert response.json()["error"]["message"] == message
    assert SECRET not in response.text


def test_guest_is_refused(api: Dict[str, Any]) -> None:
    """Invité : 403 sur les deux routes."""
    app.dependency_overrides[get_current_user] = lambda: _user("guest-1", role="guest")
    assert api["client"].post(f"{GRAPH}/rewrite-span", json=_body()).status_code == 403
    assert api["client"].post(f"{GRAPH}/rewrite-span/estimate", json=_body()).status_code == 403
    assert api["state"]["clients"] == []


def test_without_edit_right_is_403(api: Dict[str, Any]) -> None:
    """writer-b sur le dialogue de writer-a : 403 ``dialogue_access_denied``, aucun appel."""
    app.dependency_overrides[get_current_user] = lambda: _user("writer-b")
    response = api["client"].post(f"{GRAPH}/rewrite-span", json=_body())
    assert response.status_code == 403
    assert "dialogue_access_denied" in response.text
    assert api["client"].post(f"{GRAPH}/rewrite-span/estimate", json=_body()).status_code == 403
    assert api["state"]["clients"] == []


def test_utf16_offsets_handle_astral_characters() -> None:
    """Un emoji compte deux unités UTF-16 côté navigateur."""
    text = "a😀b"
    assert utf16_offset_to_index(text, 3) == 2
    with pytest.raises(ValueError):
        utf16_offset_to_index(text, 2)


def test_clean_variants_dedupes_strips_and_keeps_edges() -> None:
    """Doublons, vides, identiques et guillemets retirés ; bords d'origine gardés."""
    kept = clean_variants(["« rien »", "rien", " ", "pas la toile", "⟦aucune⟧", "x", "y"], " pas la toile ")
    assert kept == [" rien ", " aucune ", " x "]


def test_body_without_nodes_still_marks_span() -> None:
    """Sans dialogue envoyé : historique vide, plage balisée quand même."""
    body = build_rewrite_body(
        RewriteSpanInput(node_id="N", field="line", text="abc def", start=4, end=7, instruction="", dialogue_nodes=None)
    )
    assert "abc ⟦def⟧" in body
    assert "(aucun contexte antérieur)" in body


def test_rewrite_call_does_not_replace_node_generation_record(api: Dict[str, Any], usage: LLMUsageService) -> None:
    """Une réécriture annotée sur le nœud ne devient pas « la génération du nœud »."""
    generation_call = usage.track_usage(
        request_id="gen-1",
        model_name="gpt-6.2-sol",
        prompt_tokens=10,
        completion_tokens=10,
        total_tokens=20,
        duration_ms=1,
        success=True,
        endpoint="graph/generate-node",
    )
    assert generation_call
    usage.annotate_call(generation_call, "D", "N1")
    response = api["client"].post(f"{GRAPH}/rewrite-span", json=_body())
    assert response.status_code == 200, response.text
    rewrite_record = usage.get_record_by_call_id(response.json()["call_id"])
    assert rewrite_record is not None and rewrite_record.node_id == "N1"

    assert usage.find_node_generation_record(["D", "D.json"], "N1").record.call_id == generation_call
    assert usage.repository.get_by_dialogue_and_node("D", "N1").call_id == generation_call


def test_prompt_sent_to_llm_carries_no_api_key(api: Dict[str, Any], monkeypatch: pytest.MonkeyPatch) -> None:
    """Ni le prompt ni le prompt système envoyés au client ne contiennent la clé d'API."""
    monkeypatch.setenv("OPENAI_API_KEY", SECRET)
    assert api["client"].post(f"{GRAPH}/rewrite-span", json=_body()).status_code == 200
    client = api["state"]["clients"][0]
    assert SECRET not in client.prompts[0]
    assert SECRET not in (client.system_prompts[0] or "")
