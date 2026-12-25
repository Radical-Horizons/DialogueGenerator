"""Génération diffusée d'un nœud du graphe : job, flux SSE, interruption (story 20.11 lot A).

Aucune clé : clients factices (Dummy, ou client diffusant qui trace son usage comme
OpenAI). Les requêtes passent par ``httpx.ASGITransport`` dans la boucle du test, pour
que la tâche du job survive à la requête qui l'a lancée (ce que ``TestClient`` ne permet
pas : sa boucle meurt avec chaque requête).
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any, AsyncIterator, Dict, List, Optional

import httpx
import pytest
from unittest.mock import MagicMock

from api.dependencies import (
    get_config_service,
    get_context_builder,
    get_cost_governance_service,
    get_document_persistence_service,
    get_graph_node_orchestrator,
    get_graph_prompt_context_factory,
    get_llm_pricing_service,
    get_llm_usage_service,
    get_scene_lot_job_manager,
    get_token_estimation_service,
)
from api.exceptions import AllLLMProvidersUnavailableError
from api.main import app
from api.routers.auth import get_current_user
from api.routers.graph_generation_stream import stream_graph_generation
from api.routers.streaming import SSEStreamAuth, authenticate_sse_stream
from api.services.generation_job_manager import get_graph_job_manager
from api.services.scene_lot_job_manager import SceneLotJobManager
from core.llm.errors import LLMProviderError
from core.llm.llm_client import DummyLLMClient
from core.llm.openai.stream_parser import StreamChunk
from models.dialogue_structure.unity_dialogue_node import UnityDialogueGenerationResponse
from services.configuration_service import ConfigurationService
from services.graph_node_orchestrator import GraphNodeOrchestrator
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_service import LLMUsageService
from services.repositories.llm_usage_repository import FileLLMUsageRepository
from services.repositories.sqlite.connection import DatabaseConnection
from services.unity_dialogue_generation_service import UnityDialogueGenerationService

GRAPH = "/api/v1/unity-dialogues/graph"
JOBS = f"{GRAPH}/generate-node/jobs"
MODEL = "gpt-6.2-sol"
LINE = "*Il se penche.* Vous cherchez quelque chose, voyageur ?"


class StreamingNodeClient:
    """Client diffusant facturé (non factice) : trace, JSON en morceaux, usage à la fin.

    Comme le client OpenAI, il n'inscrit l'usage qu'une fois la réponse complète : un flux
    coupé n'inscrit rien de lui-même.
    """

    model_name = MODEL

    def __init__(
        self,
        usage: LLMUsageService,
        request_id: str,
        *,
        pause: float = 0.0,
        with_trace: bool = True,
        fail_at: Optional[int] = None,
        failure: Optional[Exception] = None,
    ) -> None:
        self.usage = usage
        self.request_id = request_id
        self.pause = pause
        self.with_trace = with_trace
        self.fail_at = fail_at
        self.failure = failure or LLMProviderError(500, provider_detail="req_123")
        self.reasoning_summary: Optional[str] = None
        self.calls = 0
        self.last_call_cost = 0.0
        self.last_usage_prompt_tokens = 0
        self.last_usage_completion_tokens = 0

    async def generate_variants_streaming(
        self,
        prompt: str,
        k: int = 1,
        response_model: Any = None,
        previous_dialogue_context: Optional[List[Dict[str, Any]]] = None,
        user_system_prompt_override: Optional[str] = None,
        chunk_callback: Any = None,
    ) -> AsyncIterator[Any]:
        """Diffuse un nœud à deux réponses, puis le rend."""
        self.calls += 1
        content = UnityDialogueGenerationResponse.model_validate(
            {
                "title": "Scène",
                "node": {
                    "displayName": "L'aubergiste",
                    "line": LINE,
                    "choices": [{"text": "Une chambre"}, {"text": "Rien du tout"}],
                },
            }
        )
        if self.with_trace and self.reasoning_summary == "auto":
            for piece in ("Je relis ", "la scène."):
                yield StreamChunk(
                    event_type="response.reasoning_summary_text.delta", data={"delta": piece}
                )
        payload = content.model_dump_json()
        for index, start in enumerate(range(0, len(payload), 10)):
            await asyncio.sleep(self.pause)
            if self.fail_at is not None and index == self.fail_at:
                raise self.failure
            yield StreamChunk(
                event_type="response.function_call_arguments.delta",
                data={"delta": payload[start : start + 10]},
            )
        yield StreamChunk(event_type="response.completed", data={})
        self.last_usage_prompt_tokens = 900
        self.last_usage_completion_tokens = 120
        self.last_call_cost = 0.0123
        self.usage.track_usage(
            request_id=self.request_id,
            model_name=MODEL,
            prompt_tokens=900,
            completion_tokens=120,
            total_tokens=1020,
            duration_ms=1,
            success=True,
            endpoint="graph/generate-node",
            prompt=prompt,
            response=payload,
        )
        yield content

    async def generate_variants(self, **_: Any) -> List[Any]:
        """La voie diffusée doit être prise sous puits."""
        raise AssertionError("appel d'un bloc inattendu")

    def get_max_tokens(self) -> int:
        """Plafond factice."""
        return 1000


def _parent(choices: List[Dict[str, Any]]) -> Dict[str, Any]:
    return {"id": "P", "speaker": "PNJ", "line": "Que voulez-vous ?", "choices": choices}


def _continuation_body(**extra: Any) -> Dict[str, Any]:
    body: Dict[str, Any] = {
        "parent_node_id": "P",
        "parent_node_content": _parent([{"text": "Bonjour"}]),
        "user_instructions": "Suite",
        "context_selections": {},
        "target_choice_index": 0,
        "max_choices": None,
        "llm_model_identifier": MODEL,
    }
    body.update(extra)
    return body


def _events(raw: str) -> List[Dict[str, Any]]:
    """Événements SSE (``id`` dans ``_id``), battements ignorés."""
    events: List[Dict[str, Any]] = []
    for block in raw.split("\n\n"):
        event_id: Optional[int] = None
        data: Optional[str] = None
        for line in block.splitlines():
            if line.startswith("id: "):
                event_id = int(line[4:])
            elif line.startswith("data: "):
                data = line[6:]
        if data is not None:
            payload = json.loads(data)
            payload["_id"] = event_id
            events.append(payload)
    return events


async def _drain(job_id: str, last_event_id: Optional[int] = None) -> List[Dict[str, Any]]:
    """Lit le flux d'un job jusqu'à son terminal."""
    chunks = [chunk async for chunk in stream_graph_generation(job_id, last_event_id)]
    return _events("".join(chunks))


@pytest.fixture
def usage(tmp_path: Path) -> LLMUsageService:
    """Suivi d'usage réel sur dépôt fichier temporaire, prix réels."""
    return LLMUsageService(
        repository=FileLLMUsageRepository(storage_dir=str(tmp_path / "usage")),
        pricing_service=LLMPricingService(),
    )


@pytest.fixture
async def api(
    usage: LLMUsageService,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    isolated_app_database: DatabaseConnection,
) -> AsyncIterator[Dict[str, Any]]:
    """API graphe avec client factice choisi par le test (``state["make"]``)."""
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
    context_builder = MagicMock()
    context_builder.get_characters_names.return_value = []
    context_builder.build_context_json.return_value = ""
    state: Dict[str, Any] = {"clients": [], "make": lambda request_id: DummyLLMClient(delay_seconds=0)}

    def create_client(model_id: Any, config_service: Any, usage_service: Any, request_id: Any, endpoint: Any = None) -> Any:
        client = state["make"](request_id)
        state["clients"].append(client)
        return client

    monkeypatch.setattr("api.routers.graph_generation.create_llm_client_for_router", create_client)
    factory = MagicMock()
    factory.default_system_prompt.return_value = "système"
    factory.build.return_value.render.return_value = "prompt"
    tokens = MagicMock()
    tokens.estimate_tokens.return_value = (100, 50)
    budget = MagicMock()
    budget.check_budget.return_value = {"allowed": True, "percentage": 0.0}
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_context_builder] = lambda: context_builder
    app.dependency_overrides[get_llm_usage_service] = lambda: usage
    app.dependency_overrides[get_graph_node_orchestrator] = lambda: GraphNodeOrchestrator(
        generation_service=UnityDialogueGenerationService()
    )
    app.dependency_overrides[get_graph_prompt_context_factory] = lambda: factory
    app.dependency_overrides[get_token_estimation_service] = lambda: tokens
    app.dependency_overrides[get_llm_pricing_service] = lambda: usage.pricing_service
    app.dependency_overrides[get_cost_governance_service] = lambda: budget
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
        try:
            yield {"http": http, "state": state, "budget": budget}
        finally:
            app.dependency_overrides.clear()


async def _start(http: httpx.AsyncClient, body: Dict[str, Any]) -> str:
    response = await http.post(JOBS, json=body)
    assert response.status_code == 202, response.text
    payload = response.json()
    assert payload["stream_url"].startswith(f"{JOBS}/{payload['job_id']}/stream?sse_token=")
    return payload["job_id"]


async def test_continuation_streams_trace_drafts_then_complete(
    api: Dict[str, Any], usage: LLMUsageService
) -> None:
    """Suite diffusée : trace puis brouillons croissants, `complete` avec nœud et coût réel."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id)
    job_id = await _start(api["http"], _continuation_body())
    events = await _drain(job_id)
    types = [event["type"] for event in events]

    assert types[0] == "trace" and "draft" in types and types[-1] == "complete"
    assert all("cost_engaged_usd" in event for event in events)
    assert all(isinstance(event.get("received_tokens"), int) for event in events)
    drafts = [event["draft"] for event in events if event["type"] == "draft"]
    assert all(LINE.startswith(draft["line"]) for draft in drafts)
    assert drafts[-1] == {"title": "L'aubergiste", "line": LINE, "choices": ["Une chambre", "Rien du tout"]}
    engaged = [event["cost_engaged_usd"] for event in events if event["type"] != "complete"]
    assert engaged == sorted(engaged) and engaged[-1] > 0

    complete = events[-1]
    assert complete["cost_usd"] == pytest.approx(0.0123)
    assert complete["cost_engaged_usd"] == pytest.approx(0.0123)
    assert (complete["prompt_tokens"], complete["completion_tokens"]) == (900, 120)
    assert complete["received_tokens"] == 120
    assert complete["trace"] == "Je relis la scène."
    # `call_id` de l'appel dont sort le nœud : le front le renvoie quand une option est gardée.
    [record] = usage.repository.get_all()
    assert complete["call_id"] and complete["call_id"] == record.call_id
    result = complete["result"]
    assert result["node"]["line"] == LINE
    assert result["suggested_connections"][0]["from"] == "P"
    assert result["suggested_connections"][0]["via_choice_index"] == 0
    assert api["state"]["clients"][0].reasoning_summary == "auto"
    assert [event["_id"] for event in events] == list(range(len(events)))


async def test_reconnection_resumes_without_duplicates_and_one_call(
    api: Dict[str, Any], usage: LLMUsageService
) -> None:
    """`Last-Event-ID` : la suite seule, et un seul appel LLM pour le job."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id)
    job_id = await _start(api["http"], _continuation_body())
    first = await _drain(job_id)
    cut = len(first) // 2
    resumed = await _drain(job_id, last_event_id=first[cut]["_id"])

    assert resumed == first[cut + 1 :]
    assert len(api["state"]["clients"]) == 1
    assert api["state"]["clients"][0].calls == 1


async def test_tested_choice_with_target_outcome_streams_one_call(
    api: Dict[str, Any], usage: LLMUsageService
) -> None:
    """Issue seule d'un choix testé : un appel diffusé, `complete`."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id)
    body = _continuation_body(
        parent_node_content=_parent([{"text": "Je force la porte", "test": "Force+Athletisme:8"}]),
        target_outcome="success",
    )
    job_id = await _start(api["http"], body)
    events = await _drain(job_id)

    assert events[-1]["type"] == "complete", events[-1]
    assert len(events[-1]["result"]["suggested_connections"]) == 1
    assert api["state"]["clients"][0].calls == 1


async def test_cancel_keeps_draft_and_records_engaged_cost(
    api: Dict[str, Any], usage: LLMUsageService
) -> None:
    """Interruption : `cancelled` avec le dernier brouillon et un coût engagé > 0, ligne d'usage `success=False`."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id, pause=0.02)
    job_id = await _start(api["http"], _continuation_body())
    reader = asyncio.create_task(_drain(job_id))
    job = get_graph_job_manager().get_job(job_id)
    for _ in range(200):
        if any(event.get("type") == "draft" for event in job["events"]):
            break
        await asyncio.sleep(0.01)

    response = await api["http"].post(f"{JOBS}/{job_id}/cancel")
    assert response.status_code == 200, response.text
    body = response.json()
    events = await reader

    assert body["success"] is True
    assert body["cost_engaged_usd"] > 0
    assert LINE.startswith(body["draft"]["line"]) and body["draft"]["line"] != LINE
    assert events[-1]["type"] == "cancelled"
    assert events[-1]["draft"] == body["draft"]
    assert events[-1]["cost_engaged_usd"] == body["cost_engaged_usd"]
    assert events[-1]["received_tokens"] > 0
    records = usage.repository.get_all()
    assert len(records) == 1
    assert records[0].success is False
    assert (records[0].action, records[0].interrupted) == ("continuation", True)
    assert records[0].prompt_tokens > 0 and records[0].completion_tokens > 0

    again = await api["http"].post(f"{JOBS}/{job_id}/cancel")
    assert again.json()["success"] is False


async def test_error_mid_stream_returns_reason_draft_and_cost(
    api: Dict[str, Any], usage: LLMUsageService
) -> None:
    """Panne du fournisseur en cours : `error` avec raison, brouillon et coût engagé ; usage inscrit."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id, fail_at=9)
    job_id = await _start(api["http"], _continuation_body())
    events = await _drain(job_id)

    error = events[-1]
    assert error["type"] == "error"
    assert error["message"] == str(LLMProviderError(500))
    assert "req_123" not in json.dumps(events)
    assert error["code"] == "api_error"
    assert error["draft"]["line"]
    assert error["cost_engaged_usd"] > 0
    assert error["received_tokens"] > 0
    assert [record.success for record in usage.repository.get_all()] == [False]


def _exhausted(cause: LLMProviderError) -> AllLLMProvidersUnavailableError:
    """Chaîne de repli épuisée, comme la lève ``FallbackLLMClient``."""
    exhausted = AllLLMProvidersUnavailableError(message="gpt-6.2-sol: statut 429: req_123")
    exhausted.__cause__ = cause
    return exhausted


@pytest.mark.parametrize(
    ("failure", "code", "billed"),
    [
        (LLMProviderError(400, refused=True), "api_error", False),
        (LLMProviderError(None, timed_out=True), "timeout", True),
        (_exhausted(LLMProviderError(429, refused=True)), "api_error", False),
        (_exhausted(LLMProviderError(None, timed_out=True)), "timeout", True),
    ],
    ids=["refus", "délai", "chaîne saturée", "chaîne hors délai"],
)
async def test_provider_failure_code_and_usage(
    api: Dict[str, Any], usage: LLMUsageService, failure: Exception, code: str, billed: bool
) -> None:
    """Sans rien reçu : code connu du front ; un refus ne coûte rien, un délai dépassé compte."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(
        usage, request_id, with_trace=False, fail_at=0, failure=failure
    )
    events = await _drain(await _start(api["http"], _continuation_body()))

    error = events[-1]
    assert (error["type"], error["code"]) == ("error", code)
    assert "req_123" not in json.dumps(events)
    assert (error["cost_engaged_usd"] > 0) is billed
    assert [record.success for record in usage.repository.get_all()] == ([False] if billed else [])


async def test_cut_reply_announces_its_real_cost(api: Dict[str, Any], usage: LLMUsageService) -> None:
    """Réponse coupée, inscrite par le client : l'erreur annonce le coût inscrit, pas l'estimation."""

    class CutReplyClient(StreamingNodeClient):
        async def generate_variants_streaming(self, *args: Any, **kwargs: Any) -> AsyncIterator[Any]:
            """Inscrit un prompt presque entier relu du cache, puis échoue."""
            self.usage.track_usage(
                request_id=self.request_id, model_name=MODEL, prompt_tokens=900, completion_tokens=1,
                total_tokens=901, duration_ms=5, success=False, endpoint="graph/generate-node",
                cached_tokens=890,
            )
            raise LLMProviderError(None, recorded=True)
            yield  # pragma: no cover

    api["state"]["make"] = lambda request_id: CutReplyClient(usage, request_id)
    error = (await _drain(await _start(api["http"], _continuation_body())))[-1]

    [record] = usage.repository.get_all()
    assert error["type"] == "error"
    assert error["cost_engaged_usd"] == pytest.approx(record.estimated_cost)


async def test_model_without_trace_sends_no_trace_event(
    api: Dict[str, Any], usage: LLMUsageService
) -> None:
    """Sans résumé de raisonnement : aucun `trace`, `trace: null`."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id, with_trace=False)
    job_id = await _start(api["http"], _continuation_body())
    events = await _drain(job_id)

    assert "trace" not in [event["type"] for event in events]
    assert events[-1]["trace"] is None


async def test_dummy_streams_with_zero_cost_and_no_usage(
    api: Dict[str, Any], usage: LLMUsageService
) -> None:
    """Client factice : trace et brouillons diffusés, coûts à 0, rien d'inscrit."""
    job_id = await _start(api["http"], _continuation_body())
    events = await _drain(job_id)

    types = [event["type"] for event in events]
    assert "trace" in types and "draft" in types and types[-1] == "complete"
    assert {event["cost_engaged_usd"] for event in events} == {0.0}
    assert events[-1]["cost_usd"] == 0.0
    assert events[-1]["call_id"] is None
    assert usage.repository.get_all() == []


def _without_ids(payload: Dict[str, Any]) -> str:
    """Réponse sérialisée, ids générés remplacés (ils sont aléatoires à chaque appel)."""
    text = json.dumps(payload, sort_keys=True, ensure_ascii=False)
    nodes = payload.get("nodes") or [payload["node"]]
    for index, node in enumerate(nodes):
        text = text.replace(node["id"], f"<id{index}>")
    return text


async def test_complete_result_matches_generate_node(api: Dict[str, Any]) -> None:
    """`complete.result` = réponse de `POST /generate-node` pour la même requête (ids mis à part)."""
    body = _continuation_body()
    direct = await api["http"].post(f"{GRAPH}/generate-node", json=body)
    assert direct.status_code == 200, direct.text
    job_id = await _start(api["http"], body)
    events = await _drain(job_id)

    assert _without_ids(events[-1]["result"]) == _without_ids(direct.json())


@pytest.mark.parametrize(
    "body",
    [
        _continuation_body(generate_all_choices=True, parent_node_content=_parent([{"text": "A"}, {"text": "B"}])),
        _continuation_body(
            parent_node_content=_parent([{"text": "Je force", "test": "Force+Athletisme:8"}])
        ),
        _continuation_body(target_outcome="success"),
        _continuation_body(
            parent_node_content=_parent(
                [{"text": "Je force", "test": "Force+Athletisme:8", "testSuccessNode": "N_OK"}]
            ),
            target_outcome="success",
        ),
    ],
    ids=["tous-les-choix", "test-sans-issue", "issue-sans-test", "issue-deja-ecrite"],
)
async def test_multi_call_request_is_refused_without_call(api: Dict[str, Any], body: Dict[str, Any]) -> None:
    """Plusieurs appels : 422 au POST, aucun client créé, aucun job."""
    jobs_before = len(get_graph_job_manager()._jobs)
    response = await api["http"].post(JOBS, json=body)

    assert response.status_code == 422, response.text
    assert api["state"]["clients"] == []
    assert len(get_graph_job_manager()._jobs) == jobs_before


async def test_budget_exceeded_is_refused_without_call(api: Dict[str, Any]) -> None:
    """Budget dépassé : 429 au POST, aucun client créé, aucun job."""
    api["budget"].check_budget.return_value = {
        "allowed": False,
        "percentage": 100.0,
        "warning": "Quota mensuel atteint",
    }
    jobs_before = len(get_graph_job_manager()._jobs)
    response = await api["http"].post(JOBS, json=_continuation_body())

    assert response.status_code == 429, response.text
    assert api["state"]["clients"] == []
    assert len(get_graph_job_manager()._jobs) == jobs_before


async def test_guest_is_refused(api: Dict[str, Any]) -> None:
    """Invité : la génération diffusée est refusée."""
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "guest",
        "username": "guest",
        "role": "guest",
        "session_id": "s1",
    }
    response = await api["http"].post(JOBS, json=_continuation_body())

    assert response.status_code == 403, response.text
    assert api["state"]["clients"] == []


async def test_other_user_cannot_cancel(api: Dict[str, Any], monkeypatch: pytest.MonkeyPatch) -> None:
    """Propriétaire seul (admin compris) : un autre auteur reçoit 403."""
    monkeypatch.setattr(
        "api.routers.graph_generation_stream._security_skips_job_ownership", lambda: False
    )
    app.dependency_overrides[get_current_user] = lambda: {"id": "a", "username": "a", "role": "writer"}
    job_id = await _start(api["http"], _continuation_body())
    app.dependency_overrides[get_current_user] = lambda: {"id": "b", "username": "b", "role": "writer"}
    refused = await api["http"].post(f"{JOBS}/{job_id}/cancel")
    app.dependency_overrides[get_current_user] = lambda: {"id": "x", "username": "x", "role": "admin"}
    allowed = await api["http"].post(f"{JOBS}/{job_id}/cancel")

    assert refused.status_code == 403
    assert allowed.status_code == 200


async def test_dialogue_id_annotates_the_usage_record(
    api: Dict[str, Any], usage: LLMUsageService
) -> None:
    """Avec `dialogue_id`, le record d'usage du nœud créé est annoté."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id)
    job_id = await _start(api["http"], _continuation_body(dialogue_id="D"))
    events = await _drain(job_id)

    node_id = events[-1]["result"]["node"]["id"]
    annotated = usage.repository.get_by_dialogue_id("D")
    assert [record.node_id for record in annotated] == [node_id]


@pytest.mark.parametrize(("extra", "action"), [({}, "continuation"), ({"variant": True}, "variant")])
async def test_usage_record_carries_its_action(
    api: Dict[str, Any], usage: LLMUsageService, extra: Dict[str, Any], action: str
) -> None:
    """Le type vient de la requête ; sans le champ `variant`, c'est une suite."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id)
    await _drain(await _start(api["http"], _continuation_body(**extra)))
    assert [(r.action, r.interrupted, r.endpoint) for r in usage.repository.get_all()] == [
        (action, False, "graph/generate-node")
    ]


async def test_simultaneous_continuation_and_lot_keep_their_own_action(
    api: Dict[str, Any], usage: LLMUsageService, tmp_path: Path
) -> None:
    """Une suite et un lot dont les appels se croisent : chacun s'inscrit sous son type."""
    in_flight: List[str] = []
    crossed = asyncio.Event()

    class CrossingClient(StreamingNodeClient):
        """N'avance qu'une fois l'appel de l'autre voie parti lui aussi."""

        async def generate_variants_streaming(self, prompt: str, k: int = 1, *args: Any, **kwargs: Any) -> AsyncIterator[Any]:
            in_flight.append(self.request_id)
            if len(in_flight) == 2:
                crossed.set()
            await asyncio.wait_for(crossed.wait(), timeout=10)
            async for item in super().generate_variants_streaming(prompt, k, *args, **kwargs):
                yield item

        async def generate_variants(self, prompt: str, *_: Any, **__: Any) -> List[Any]:
            """Voie du lot : un seul bloc."""
            return [[item async for item in self.generate_variants_streaming(prompt)][-1]]

    lots = SceneLotJobManager(storage_path=tmp_path / "lots.json")
    app.dependency_overrides[get_scene_lot_job_manager] = lambda: lots
    app.dependency_overrides[get_document_persistence_service] = lambda: MagicMock()
    api["state"]["make"] = lambda request_id: CrossingClient(usage, request_id)

    lot = await api["http"].post(
        f"{GRAPH}/scene-lots",
        json={
            "dialogue_id": "scene-du-lot",
            "dialogue_nodes": [_parent([{"text": "Bonjour"}, {"text": "Adieu"}])],
            "parent_defaults": {"context_selections": {}, "user_instructions": "", "llm_model_identifier": MODEL},
            "slot_keys": ["P|0|-", "P|1|-"],
        },
    )
    assert lot.status_code == 202, lot.text
    lot_id = lot.json()["job_id"]
    lot_task = lots._tasks[lot_id]
    job_id = await _start(api["http"], _continuation_body())
    events, _ = await asyncio.wait_for(asyncio.gather(_drain(job_id), lot_task), timeout=20)

    assert events[-1]["type"] == "complete"
    assert len(in_flight) == 3 and len({request_id.split(":")[0] for request_id in in_flight[:2]}) == 2
    records = usage.repository.get_all()
    by_route = sorted((r.request_id.startswith(lot_id), str(r.action)) for r in records)
    assert by_route == [(False, "continuation"), (True, "lot"), (True, "lot")]


async def test_server_stop_is_a_failure_not_an_author_stop(
    api: Dict[str, Any], usage: LLMUsageService
) -> None:
    """Tâche coupée sans demande de l'auteur : échec, coût gardé."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id, pause=0.02)
    job_id = await _start(api["http"], _continuation_body())
    job = get_graph_job_manager().get_job(job_id)
    for _ in range(200):
        if any(event.get("type") == "draft" for event in job["events"]):
            break
        await asyncio.sleep(0.01)
    task = get_graph_job_manager().get_task(job_id)
    assert task is not None
    task.cancel()
    await asyncio.gather(task, return_exceptions=True)
    records = usage.repository.get_all()
    assert [(r.success, r.interrupted) for r in records] == [(False, False)]
    assert records[0].estimated_cost > 0


async def test_cancel_after_the_call_finished_keeps_the_paid_node(
    api: Dict[str, Any], usage: LLMUsageService, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Interruption après la fin de l'appel LLM : `success: false`, le job publie `complete`."""
    import time

    def slow_fingerprint(*_args: Any, **_kwargs: Any) -> None:
        time.sleep(0.3)
        return None

    monkeypatch.setattr("api.routers.graph_generation.fingerprint_for_selections_safe", slow_fingerprint)
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id)
    job_id = await _start(api["http"], _continuation_body())
    job = get_graph_job_manager().get_job(job_id)
    for _ in range(200):
        sink = job.get("stream_sink")
        if sink is not None and sink.completed:
            break
        await asyncio.sleep(0.01)

    response = await api["http"].post(f"{JOBS}/{job_id}/cancel")
    events = await _drain(job_id)

    assert response.status_code == 200, response.text
    assert response.json()["success"] is False
    assert response.json()["draft"]["line"] == LINE
    assert events[-1]["type"] == "complete"
    assert [record.success for record in usage.repository.get_all()] == [True]


async def test_stream_route_over_http_with_resume_and_owner_check(
    api: Dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    """GET du `stream_url` : tout le journal ; avec `Last-Event-ID: n`, la suite seule ; autre auteur : 403."""
    response = await api["http"].post(JOBS, json=_continuation_body())
    stream_url = response.json()["stream_url"]

    full = await api["http"].get(stream_url)
    assert full.status_code == 200
    assert full.headers["content-type"].startswith("text/event-stream")
    events = _events(full.text)
    assert events[-1]["type"] == "complete"

    cut = len(events) // 2
    tail = await api["http"].get(stream_url, headers={"Last-Event-ID": str(events[cut]["_id"])})
    assert _events(tail.text) == events[cut + 1 :]

    monkeypatch.setattr(
        "api.routers.graph_generation_stream._security_skips_job_ownership", lambda: False
    )
    app.dependency_overrides[authenticate_sse_stream] = lambda: SSEStreamAuth(
        user={"id": "b", "username": "b", "role": "writer"}, authenticated_via_sse_token=False
    )
    refused = await api["http"].get(stream_url.split("?")[0])
    assert refused.status_code == 403


async def test_complete_carries_intentions_when_requested(api: Dict[str, Any]) -> None:
    """Notes d'intention (story 20.23) : `complete` porte `intentions` par nœud, jamais le nœud."""
    job_id = await _start(api["http"], _continuation_body(intent_notes=True))
    events = await _drain(job_id)
    complete = events[-1]

    assert complete["type"] == "complete", complete
    node = complete["result"]["node"]
    assert "intention" not in node
    assert set(complete["result"]["intentions"]) == {node["id"]}
    assert complete["result"]["intentions"][node["id"]].startswith("Intention factice")


async def test_complete_has_no_intentions_by_default(api: Dict[str, Any]) -> None:
    """Sans `intent_notes` (défaut serveur coupé) : aucune intention dans `complete`."""
    job_id = await _start(api["http"], _continuation_body())
    events = await _drain(job_id)

    assert events[-1]["type"] == "complete", events[-1]
    assert events[-1]["result"].get("intentions") is None
