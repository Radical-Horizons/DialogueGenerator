"""Génération diffusée d'une réplique, suite ou ouverture : job, flux SSE, interruption (20.11 lot A).

Aucune clé : clients factices (Dummy, ou client diffusant qui trace son usage comme
OpenAI). Les requêtes passent par ``httpx.ASGITransport`` dans la boucle du test, pour
que la tâche du job survive à la requête qui l'a lancée (ce que ``TestClient`` ne permet
pas : sa boucle meurt avec chaque requête).
"""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from typing import Any, AsyncIterator, Callable, Dict, List, Optional

import httpx
import pytest
from openai import APIStatusError
from openai.types.chat import ChatCompletion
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
from api.exceptions import ValidationException
from core.llm.errors import AllLLMProvidersUnavailableError
from api.main import app
from services.billable_user import get_billable_user_id
from api.routers.auth import get_current_user
from api.routers import graph_generation_stream as stream_module
from api.routers.graph_generation_stream import stream_graph_generation
from api.utils.sse_stream import (
    GENERATION_LOST_MESSAGE,
    SSE_HEARTBEAT,
    SSEStreamAuth,
    authenticate_sse_stream,
)
from api.services.generation_job_manager import get_job_manager
from api.services.scene_lot_job_manager import SceneLotJobManager
from core.llm.answers import UnusableAnswer, UnusableReason
from core.llm.chat_tools_client import ChatToolsClient
from core.llm.errors import LLMProviderError
from core.errors import INTERNAL_ERROR_MESSAGE
from core.llm.llm_client import DummyLLMClient, ILLMClient
from core.llm.openai.stream_parser import StreamChunk
from core.llm.tracking_format import STRUCTURED_TOOL_NAME
from core.llm.usage_recording import INTERRUPTED_MESSAGE
from models.dialogue_structure.unity_dialogue_node import UnityDialogueGenerationResponse
from services.configuration_service import ConfigurationService
from services.generation_stream import (
    SERVER_STOPPED_MESSAGE,
    TRUNCATED_ANSWER_MESSAGE,
    UNUSABLE_ANSWER_MESSAGE,
)
from services.graph_node_orchestrator import GraphNodeOrchestrator
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_service import LLMUsageService
from services.repositories.llm_usage_repository import FileLLMUsageRepository
from services.repositories.sqlite.connection import DatabaseConnection
from services.unity_dialogue_generation_service import UnityDialogueGenerationService

GRAPH = "/api/v1/unity-dialogues/graph"
JOBS = f"{GRAPH}/generate-node/jobs"
OPENING_JOBS = f"{GRAPH}/opening/jobs"
MODEL = "gpt-6.2-sol"
LINE = "*Il se penche.* Vous cherchez quelque chose, voyageur ?"


class StreamingNodeClient(ILLMClient):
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
        self.endpoint = "graph/generate-node"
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
            endpoint=self.endpoint,
            prompt=prompt,
            response=payload,
        )
        yield content

    async def generate_variants(self, **_: Any) -> List[Any]:
        """La voie diffusée doit être prise sous puits."""
        raise AssertionError("appel d'un bloc inattendu")


class OneBlockClient(ChatToolsClient):
    """Modèle qui ne diffuse pas : client commun de Mistral et d'OpenRouter, fournisseur simulé.

    La réponse, ou ``failure`` à sa place, attend ``gate``.
    """

    default_model = MODEL
    tool_choice = "any"

    def __init__(self, usage: LLMUsageService, request_id: str, failure: Optional[Exception] = None) -> None:
        super().__init__(None, usage_service=usage, request_id=request_id, endpoint="graph/generate-node")
        self.gate = asyncio.Event()
        self.failure = failure

    async def _complete(self, params: Dict[str, Any]) -> ChatCompletion:
        """Une réplique à deux réponses, 900 + 120 tokens."""
        await self.gate.wait()
        if self.failure is not None:
            raise self.failure
        choices = [{"text": "Une chambre"}, {"text": "Rien du tout"}]
        arguments = json.dumps(
            {"title": "Scène", "node": {"displayName": "Accueil", "line": LINE, "choices": choices}}
        )
        call = {"id": "c", "type": "function", "function": {"name": STRUCTURED_TOOL_NAME, "arguments": arguments}}
        return ChatCompletion.model_validate({
            "id": "r", "object": "chat.completion", "created": 0, "model": MODEL,
            "choices": [{
                "index": 0, "finish_reason": "stop",
                "message": {"role": "assistant", "content": None, "tool_calls": [call]},
            }],
            "usage": {"prompt_tokens": 900, "completion_tokens": 120, "total_tokens": 1020},
        })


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


def _opening_body(**extra: Any) -> Dict[str, Any]:
    return {
        "user_instructions": "Ouverture",
        "context_selections": {"characters_full": ["L'aubergiste"]},
        "choices_mode": "free",
        "llm_model_identifier": MODEL,
        **extra,
    }


# Une suite et une ouverture passent par le même job : ce qui vaut pour l'une vaut pour l'autre.
both = pytest.mark.parametrize("make_body", [_continuation_body, _opening_body], ids=["suite", "ouverture"])


def _jobs_path(body: Dict[str, Any]) -> str:
    return JOBS if "parent_node_id" in body else OPENING_JOBS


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
    config.get_llm_config.return_value = {"system_prompt_template": "système"}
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
        state["endpoint"] = endpoint
        return client

    monkeypatch.setattr("api.routers.graph_generation.create_llm_client_for_router", create_client)
    factory = MagicMock()
    factory.default_system_prompt.return_value = "système"
    factory.build.return_value.render.return_value = "prompt"
    factory.build_opening.return_value.raw_prompt = "prompt"
    tokens = MagicMock()
    tokens.estimate_tokens.return_value = (100, 50)
    budget = MagicMock()
    budget.check_budget.return_value = {"allowed": True, "percentage": 0.0}
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_context_builder] = lambda: context_builder
    app.dependency_overrides[get_llm_usage_service] = lambda: usage
    app.dependency_overrides[get_graph_node_orchestrator] = lambda: GraphNodeOrchestrator(
        generation_service=UnityDialogueGenerationService(), prompt_context_factory=factory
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
    response = await http.post(_jobs_path(body), json=body)
    assert response.status_code == 202, response.text
    payload = response.json()
    assert payload["stream_url"].startswith(f"{JOBS}/{payload['job_id']}/stream?sse_token=")
    return payload["job_id"]


async def test_continuation_streams_trace_drafts_then_complete(
    api: Dict[str, Any], usage: LLMUsageService
) -> None:
    """Suite diffusée : départ, trace puis brouillons croissants, `complete` avec nœud et coût réel."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id)
    job_id = await _start(api["http"], _continuation_body())
    events = await _drain(job_id)
    types = [event["type"] for event in events]

    assert types[:2] == ["sent", "trace"] and "draft" in types and types[-1] == "complete"
    assert all("cost_engaged_usd" in event for event in events)
    assert all(isinstance(event.get("received_tokens"), int) for event in events)
    drafts = [event["draft"] for event in events if event["type"] == "draft"]
    assert all(LINE.startswith(draft["line"]) for draft in drafts)
    assert drafts[-1] == {"title": "L'aubergiste", "line": LINE, "choices": ["Une chambre", "Rien du tout"]}
    engaged = [event["cost_engaged_usd"] for event in events if event["type"] != "complete"]
    assert engaged == sorted(engaged) and engaged[0] > 0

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


async def _first_event(job_id: str) -> Dict[str, Any]:
    """Premier événement du job, avant toute réponse du modèle."""
    job = get_job_manager().get_job(job_id)
    for _ in range(200):
        if job["events"]:
            return dict(job["events"][0])
        await asyncio.sleep(0.01)
    raise AssertionError("aucun événement publié")


@both
async def test_one_block_model_shows_its_cost_from_the_start(
    api: Dict[str, Any], make_body: Any, usage: LLMUsageService
) -> None:
    """Modèle sans diffusion : le prompt compte dès son départ, le coût réel remplace l'estimation."""
    api["state"]["make"] = lambda request_id: OneBlockClient(usage, request_id)
    job_id = await _start(api["http"], make_body())

    sent = await _first_event(job_id)
    assert (sent["type"], sent["received_tokens"]) == ("sent", 0)
    assert sent["cost_engaged_usd"] > 0

    api["state"]["clients"][0].gate.set()
    events = await _drain(job_id)
    [record] = usage.repository.get_all()
    assert [event["type"] for event in events] == ["sent", "complete"]
    assert events[-1]["cost_engaged_usd"] == pytest.approx(record.estimated_cost)
    assert (record.success, record.prompt_tokens, record.completion_tokens) == (True, 900, 120)


@pytest.mark.parametrize("stopped", [True, False], ids=["interrompu", "refusé"])
async def test_one_block_call_is_recorded_once(
    api: Dict[str, Any], usage: LLMUsageService, stopped: bool
) -> None:
    """Interrompu ou refusé, l'appel d'un modèle sans diffusion n'a que la ligne écrite par son client."""
    refused = httpx.Response(400, request=httpx.Request("POST", "https://fournisseur.test"))
    refusal = APIStatusError("refus", response=refused, body=None)
    api["state"]["make"] = lambda request_id: OneBlockClient(usage, request_id, failure=refusal)
    job_id = await _start(api["http"], _continuation_body())
    await _first_event(job_id)

    if stopped:
        await api["http"].post(f"{JOBS}/{job_id}/cancel")
    else:
        api["state"]["clients"][0].gate.set()
    last = (await _drain(job_id))[-1]

    [record] = usage.repository.get_all()
    assert (last["type"], record.interrupted) == (("cancelled", True) if stopped else ("error", False))
    assert (last["cost_engaged_usd"] > 0) is (record.estimated_cost > 0) is stopped


@both
async def test_reconnection_resumes_without_duplicates_and_one_call(
    api: Dict[str, Any], make_body: Any, usage: LLMUsageService
) -> None:
    """`Last-Event-ID` : la suite seule, et un seul appel LLM pour le job."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id)
    job_id = await _start(api["http"], make_body())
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


@pytest.mark.parametrize(
    ("body", "action", "endpoint"),
    [
        (_continuation_body(), "continuation", "graph/generate-node"),
        (_opening_body(), "opening", "generate/unity-dialogue"),
        (_opening_body(variant=True), "variant", "generate/unity-dialogue"),
    ],
    ids=["suite", "ouverture", "variante d'ouverture"],
)
async def test_cancel_keeps_draft_and_records_engaged_cost(
    api: Dict[str, Any], usage: LLMUsageService, body: Dict[str, Any], action: str, endpoint: str
) -> None:
    """Interruption : `cancelled` avec le dernier brouillon et un coût engagé > 0, ligne d'usage `success=False`."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id, pause=0.02)
    job_id = await _start(api["http"], body)
    reader = asyncio.create_task(_drain(job_id))
    job = get_job_manager().get_job(job_id)
    for _ in range(200):
        if any(event.get("type") == "draft" for event in job["events"]):
            break
        await asyncio.sleep(0.01)

    response = await api["http"].post(f"{JOBS}/{job_id}/cancel")
    assert response.status_code == 200, response.text
    answer = response.json()
    events = await reader

    assert answer["success"] is True
    assert answer["cost_engaged_usd"] > 0
    assert LINE.startswith(answer["draft"]["line"]) and answer["draft"]["line"] != LINE
    assert events[-1]["type"] == "cancelled"
    assert events[-1]["draft"] == answer["draft"]
    assert events[-1]["cost_engaged_usd"] == answer["cost_engaged_usd"]
    assert events[-1]["received_tokens"] > 0
    records = usage.repository.get_all()
    assert len(records) == 1
    assert records[0].success is False
    assert (records[0].action, records[0].interrupted) == (action, True)
    assert (records[0].endpoint, records[0].error_message) == (endpoint, INTERRUPTED_MESSAGE)
    assert records[0].prompt_tokens > 0 and records[0].completion_tokens > 0

    again = await api["http"].post(f"{JOBS}/{job_id}/cancel")
    assert again.json()["success"] is False


@both
async def test_error_mid_stream_returns_reason_draft_and_cost(
    api: Dict[str, Any], make_body: Any, usage: LLMUsageService
) -> None:
    """Panne du fournisseur en cours : `error` avec raison, brouillon et coût engagé ; usage inscrit."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id, fail_at=9)
    job_id = await _start(api["http"], make_body())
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
@both
async def test_provider_failure_code_and_usage(
    api: Dict[str, Any], make_body: Any, usage: LLMUsageService, failure: Exception, code: str, billed: bool
) -> None:
    """Sans rien reçu : code connu du front ; un refus ne coûte rien, un délai dépassé compte."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(
        usage, request_id, with_trace=False, fail_at=0, failure=failure
    )
    events = await _drain(await _start(api["http"], make_body()))

    error = events[-1]
    assert (error["type"], error["code"]) == ("error", code)
    assert "req_123" not in json.dumps(events)
    assert (error["cost_engaged_usd"] > 0) is billed
    assert [record.success for record in usage.repository.get_all()] == ([False] if billed else [])


@both
async def test_cut_reply_announces_its_real_cost(api: Dict[str, Any], make_body: Any, usage: LLMUsageService) -> None:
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
    error = (await _drain(await _start(api["http"], make_body())))[-1]

    [record] = usage.repository.get_all()
    assert error["type"] == "error"
    assert error["cost_engaged_usd"] == pytest.approx(record.estimated_cost)


@both
async def test_model_without_trace_sends_no_trace_event(
    api: Dict[str, Any], make_body: Any, usage: LLMUsageService
) -> None:
    """Sans résumé de raisonnement : aucun `trace`, `trace: null`."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id, with_trace=False)
    job_id = await _start(api["http"], make_body())
    events = await _drain(job_id)

    assert "trace" not in [event["type"] for event in events]
    assert events[-1]["trace"] is None


@both
async def test_dummy_streams_with_zero_cost_and_no_usage(
    api: Dict[str, Any], make_body: Any, usage: LLMUsageService
) -> None:
    """Client factice : trace et brouillons diffusés, coûts à 0, rien d'inscrit."""
    job_id = await _start(api["http"], make_body())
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
    jobs_before = len(get_job_manager()._jobs)
    response = await api["http"].post(JOBS, json=body)

    assert response.status_code == 422, response.text
    assert api["state"]["clients"] == []
    assert len(get_job_manager()._jobs) == jobs_before


@both
async def test_budget_exceeded_is_refused_without_call(api: Dict[str, Any], make_body: Any) -> None:
    """Budget dépassé : 429 au POST, aucun client créé, aucun job."""
    api["budget"].check_budget.return_value = {
        "allowed": False,
        "percentage": 100.0,
        "warning": "Quota mensuel atteint",
    }
    jobs_before = len(get_job_manager()._jobs)
    response = await api["http"].post(_jobs_path(make_body()), json=make_body())

    assert response.status_code == 429, response.text
    assert api["state"]["clients"] == []
    assert len(get_job_manager()._jobs) == jobs_before


@both
async def test_guest_is_refused(api: Dict[str, Any], make_body: Any) -> None:
    """Invité : la génération diffusée est refusée."""
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "guest",
        "username": "guest",
        "role": "guest",
        "session_id": "s1",
    }
    response = await api["http"].post(_jobs_path(make_body()), json=make_body())

    assert response.status_code == 403, response.text
    assert api["state"]["clients"] == []


@both
async def test_other_user_cannot_cancel(api: Dict[str, Any], make_body: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    """Propriétaire seul (admin compris) : un autre auteur reçoit 403."""
    monkeypatch.setattr(
        "api.routers.graph_generation_stream.job_ownership_disabled", lambda: False
    )
    app.dependency_overrides[get_current_user] = lambda: {"id": "a", "username": "a", "role": "writer"}
    job_id = await _start(api["http"], make_body())
    app.dependency_overrides[get_current_user] = lambda: {"id": "b", "username": "b", "role": "writer"}
    refused = await api["http"].post(f"{JOBS}/{job_id}/cancel")
    app.dependency_overrides[get_current_user] = lambda: {"id": "x", "username": "x", "role": "admin"}
    allowed = await api["http"].post(f"{JOBS}/{job_id}/cancel")

    assert refused.status_code == 403
    assert allowed.status_code == 200


@both
async def test_dialogue_id_annotates_the_usage_record(
    api: Dict[str, Any], make_body: Any, usage: LLMUsageService
) -> None:
    """Avec `dialogue_id`, le record d'usage du nœud créé est annoté."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id)
    job_id = await _start(api["http"], make_body(dialogue_id="D"))
    events = await _drain(job_id)

    node_id = events[-1]["result"]["node"]["id"]
    annotated = usage.repository.get_by_dialogue_id("D")
    assert [record.node_id for record in annotated] == [node_id]


async def test_variant_is_attached_to_the_reply_it_rewrites(
    api: Dict[str, Any], usage: LLMUsageService
) -> None:
    """Autre option de R : son coût va à R, sans passer pour la génération de R tant qu'elle n'est pas gardée."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id)
    body = _continuation_body(dialogue_id="D", variant_of="R")
    complete = (await _drain(await _start(api["http"], body)))[-1]

    [record] = usage.repository.get_by_dialogue_id("D")
    assert (record.node_id, record.call_id) == ("R", complete["call_id"])
    assert complete["result"]["node"]["id"] != "R"
    costs = usage.get_dialogue_costs("D")
    assert (costs["node_count"], [line["node_generation"] for line in costs["breakdown"]]) == (0, [False])
    assert usage.get_record_for_dialogue_node("D", "R") is None

    usage.record_option_kept(complete["call_id"], "D", "R", 2, 2)
    kept = usage.get_record_for_dialogue_node("D", "R")
    assert kept is not None and kept.call_id == complete["call_id"]
    assert usage.get_dialogue_costs("D")["node_count"] == 1


@pytest.mark.parametrize(
    ("body", "action", "endpoint"),
    [
        (_continuation_body(), "continuation", None),
        (_continuation_body(variant_of="R"), "variant", None),
        (_opening_body(), "opening", "generate/unity-dialogue"),
        (_opening_body(variant=True), "variant", "generate/unity-dialogue"),
    ],
    ids=["suite", "variante", "ouverture", "variante d'ouverture"],
)
async def test_usage_record_carries_its_action(
    api: Dict[str, Any], usage: LLMUsageService, body: Dict[str, Any], action: str, endpoint: Optional[str]
) -> None:
    """Le type vient de la requête ; le libellé d'une ouverture reste celui déjà enregistré."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id)
    await _drain(await _start(api["http"], body))
    assert api["state"]["endpoint"] == endpoint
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


@both
async def test_server_stop_is_a_failure_not_an_author_stop(
    api: Dict[str, Any], make_body: Any, usage: LLMUsageService
) -> None:
    """Tâche coupée sans demande de l'auteur : échec, coût gardé."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id, pause=0.02)
    job_id = await _start(api["http"], make_body())
    job = get_job_manager().get_job(job_id)
    for _ in range(200):
        if any(event.get("type") == "draft" for event in job["events"]):
            break
        await asyncio.sleep(0.01)
    task = get_job_manager().get_task(job_id)
    assert task is not None
    task.cancel()
    await asyncio.gather(task, return_exceptions=True)
    records = usage.repository.get_all()
    assert [(r.success, r.interrupted, r.error_message) for r in records] == [
        (False, False, SERVER_STOPPED_MESSAGE)
    ]
    assert records[0].estimated_cost > 0


async def test_cancel_after_the_call_finished_keeps_the_paid_node(
    api: Dict[str, Any], usage: LLMUsageService, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Interruption après la fin de l'appel LLM : `success: false`, le job publie `complete`."""
    import time

    def slow_fingerprint(*_args: Any, **_kwargs: Any) -> None:
        time.sleep(0.3)
        return None

    monkeypatch.setattr("api.routers.graph_generation.note_gdd_context_safe", slow_fingerprint)
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id)
    job_id = await _start(api["http"], _continuation_body())
    job = get_job_manager().get_job(job_id)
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


@both
async def test_stream_route_over_http_with_resume_and_owner_check(
    api: Dict[str, Any], make_body: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """GET du `stream_url` : tout le journal ; avec `Last-Event-ID: n`, la suite seule ; autre auteur : 403."""
    response = await api["http"].post(_jobs_path(make_body()), json=make_body())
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
        "api.routers.graph_generation_stream.job_ownership_disabled", lambda: False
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


@both
async def test_result_notes_the_context_it_was_sent(
    api: Dict[str, Any], make_body: Callable[..., Dict[str, Any]]
) -> None:
    """« GDD modifié » couvre une ouverture comme une suite : même sélection, même empreinte que le contrôle."""
    selections = {"characters_full": ["L'aubergiste"], "locations_excerpt": ["L'auberge"]}
    events = await _drain(await _start(api["http"], make_body(context_selections=selections)))
    result = events[-1]["result"]
    assert result["context_gdd_selections"] == selections

    check = await api["http"].post(
        "/api/v1/context/gdd-content-fingerprint",
        json={"context_selections": result["context_gdd_selections"]},
    )
    assert result["context_gdd_content_fingerprint"] == check.json()["fingerprint"]


async def test_opening_result_is_a_start_node_without_parent(
    api: Dict[str, Any], usage: LLMUsageService
) -> None:
    """Ouverture : un nœud START, sans parent, ni connexion, ni note d'intention."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id)
    events = await _drain(await _start(api["http"], _opening_body(intent_notes=True)))
    complete = events[-1]

    [record] = usage.repository.get_all()
    assert complete["call_id"] == record.call_id
    assert complete["trace"] == "Je relis la scène."
    result = complete["result"]
    node = result["node"]
    assert (node["id"], node["line"], node["title"]) == ("START", LINE, "L'aubergiste")
    assert [choice["text"] for choice in node["choices"]] == ["Une chambre", "Rien du tout"]
    assert (result["parent_node_id"], result["suggested_connections"], result["intentions"]) == ("", [], None)


async def test_opening_settings_reach_the_client(api: Dict[str, Any], usage: LLMUsageService) -> None:
    """Longueur, raisonnement et prompt système des Réglages : même réglage du client que pour une suite."""
    seen: Dict[str, Any] = {}

    class RecordingClient(StreamingNodeClient):
        async def generate_variants_streaming(self, *args: Any, **kwargs: Any) -> AsyncIterator[Any]:
            """Relève ses réglages, puis diffuse."""
            seen.update(
                max_tokens=self.max_tokens,
                effort=self.reasoning_effort,
                system=kwargs["user_system_prompt_override"],
            )
            async for item in super().generate_variants_streaming(*args, **kwargs):
                yield item

    api["state"]["make"] = lambda request_id: RecordingClient(usage, request_id)
    body = _opening_body(
        max_completion_tokens=3000, reasoning_effort="low", system_prompt_override="Tu écris sec."
    )
    await _drain(await _start(api["http"], body))

    assert seen == {"max_tokens": 3000, "effort": "low", "system": "Tu écris sec."}


@both
async def test_job_starts_at_the_post_without_any_follower(
    api: Dict[str, Any], make_body: Any, usage: LLMUsageService
) -> None:
    """Le job part au POST et se paie au nom de son auteur, même si personne n'ouvre le flux."""
    billed: List[str] = []

    class BilledClient(StreamingNodeClient):
        async def generate_variants_streaming(self, *args: Any, **kwargs: Any) -> AsyncIterator[Any]:
            """Relève l'utilisateur facturé pendant l'appel."""
            billed.append(get_billable_user_id())
            async for item in super().generate_variants_streaming(*args, **kwargs):
                yield item

    api["state"]["make"] = lambda request_id: BilledClient(usage, request_id)
    job_id = await _start(api["http"], make_body())
    task = get_job_manager().get_task(job_id)
    assert task is not None
    await asyncio.wait_for(task, timeout=5)

    job = get_job_manager().get_job(job_id)
    assert (job["status"], job["events"][-1]["type"]) == ("completed", "complete")
    assert get_job_manager().get_task(job_id) is None
    assert billed == [job["owner_username"]]


@both
async def test_leaving_the_stream_does_not_stop_the_generation(
    api: Dict[str, Any], make_body: Any, usage: LLMUsageService
) -> None:
    """F5 en pleine génération : le job continue ; le client revenu rejoue tout, un seul appel."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(usage, request_id, pause=0.01)
    job_id = await _start(api["http"], make_body())
    follower = stream_graph_generation(job_id)
    await follower.__anext__()
    # Fermé depuis une autre tâche, comme le fait le serveur quand le navigateur part.
    await asyncio.create_task(follower.aclose())

    assert get_job_manager().get_job(job_id)["status"] == "running"
    events = await _drain(job_id)
    assert events[-1]["type"] == "complete"
    assert [event["_id"] for event in events] == list(range(len(events)))
    assert api["state"]["clients"][0].calls == 1


async def test_idle_stream_sends_heartbeat(
    api: Dict[str, Any], usage: LLMUsageService, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Pendant un long appel LLM, le flux bat : un client derrière un proxy voit l'API tomber."""
    monkeypatch.setattr(stream_module, "SSE_HEARTBEAT_SECONDS", 0.05)
    api["state"]["make"] = lambda request_id: StreamingNodeClient(
        usage, request_id, pause=30, with_trace=False
    )
    job_id = await _start(api["http"], _opening_body())
    follower = stream_graph_generation(job_id)

    assert '"type": "sent"' in await asyncio.wait_for(follower.__anext__(), timeout=5)
    assert await asyncio.wait_for(follower.__anext__(), timeout=5) == SSE_HEARTBEAT
    await follower.aclose()
    await api["http"].post(f"{JOBS}/{job_id}/cancel")


async def test_unknown_job_stream_explains_lost_generation(api: Dict[str, Any]) -> None:
    """Après un redémarrage, le job n'existe plus : le flux le dit au lieu d'un 404 muet."""
    response = await api["http"].get(f"{JOBS}/inconnu/stream")

    assert response.status_code == 200
    [event] = _events(response.text)
    assert (event["type"], event["message"], event["code"]) == ("error", GENERATION_LOST_MESSAGE, "not_found")


@both
@pytest.mark.parametrize(
    ("failure", "expected"),
    [
        (PermissionError("[Errno 13] Permission denied: '/srv/app/data/app.db'"), INTERNAL_ERROR_MESSAGE),
        (ValidationException(message="Aucun PNJ choisi."), "Aucun PNJ choisi."),
        (AllLLMProvidersUnavailableError(message="gpt-6.1-terra : 503"), str(LLMProviderError(503))),
        (LLMProviderError(429, provider_detail="org-123 : quota"), str(LLMProviderError(429))),
    ],
    ids=["disque", "règle métier", "chaîne épuisée", "quota"],
)
async def test_error_shows_only_messages_meant_for_the_author(
    api: Dict[str, Any], make_body: Any, usage: LLMUsageService, failure: Exception, expected: str
) -> None:
    """Le flux ne montre que les messages métier et ceux du fournisseur, jamais le texte technique."""
    api["state"]["make"] = lambda request_id: StreamingNodeClient(
        usage, request_id, fail_at=3, failure=failure
    )
    events = await _drain(await _start(api["http"], make_body()))

    assert (events[-1]["type"], events[-1]["message"]) == ("error", expected)


@both
@pytest.mark.parametrize(
    ("answer", "message"),
    [
        (UnusableAnswer(UnusableReason.OUTPUT_LIMIT, "Réponse coupée (max_output_tokens)"), TRUNCATED_ANSWER_MESSAGE),
        (UnusableAnswer(UnusableReason.INVALID, "https://errors.pydantic.dev/x"), UNUSABLE_ANSWER_MESSAGE),
    ],
    ids=["tronquée", "hors schéma"],
)
async def test_unusable_answer_hides_the_technical_text(
    api: Dict[str, Any], make_body: Any, usage: LLMUsageService, answer: UnusableAnswer, message: str
) -> None:
    """Réponse rendue mais inutilisable : l'événement porte une phrase, pas le texte du client."""

    class UnusableClient(StreamingNodeClient):
        async def generate_variants_streaming(self, *args: Any, **kwargs: Any) -> AsyncIterator[Any]:
            """Rend une réponse inutilisable."""
            yield answer

    api["state"]["make"] = lambda request_id: UnusableClient(usage, request_id)
    error = (await _drain(await _start(api["http"], make_body())))[-1]

    assert (error["type"], error["message"], error["code"]) == ("error", message, "validation")
