"""Échecs du fournisseur : erreur typée, relance, repli, disjoncteur et facturation.

Les clients sont les vrais, SDK compris ; seul le transport HTTP est faux, pour compter les
requêtes réellement parties.
"""
from __future__ import annotations

import asyncio
from collections import Counter
from contextlib import aclosing
import json
import threading
from typing import Any, AsyncIterator, Callable, Dict, Iterator, List, Optional
from unittest.mock import AsyncMock, MagicMock

import httpx
from mistralai.models import ChatCompletionResponse, SDKError, UsageInfo
import pytest

from api.exceptions import AllLLMProvidersUnavailableError
from api.utils import circuit_breaker
from core.llm import provider_call
from core.llm.answers import UnusableAnswer, UnusableReason
from core.llm.errors import LLMProviderError, provider_failure
from core.llm.fallback_client import FallbackLLMClient
from core.llm.mistral_client import MistralClient
from core.llm.openai.client import OpenAIClient
from core.llm.openai.stream_parser import StreamChunk
from core.llm.openrouter_client import OpenRouterClient
from core.llm.usage_recording import CALL_CANCELLED_MESSAGE, INTERRUPTED_MESSAGE
from services.generation_stream import (
    GenerationStreamSink,
    record_interrupted_usage,
    stream_generation_to,
)
from services.graph_node_orchestrator import GraphNodeOrchestrator
from services.unity_dialogue_generation_service import UnityDialogueGenerationService

TERRA = "gpt-6.1-terra"
LUNA = "gpt-6-luna"
SECRET = "org-1234 a dépassé 30000 TPM"
USAGE = {
    "input_tokens": 13000,
    "output_tokens": 5000,
    "total_tokens": 18000,
    "input_tokens_details": {"cached_tokens": 9000, "cache_write_tokens": 1000},
    "output_tokens_details": {"reasoning_tokens": 4000},
}

Handler = Callable[[Dict[str, Any]], Any]

_unanswered: List[None] = []
"""Appels partis vers un fournisseur muet pendant le test."""


@pytest.fixture(autouse=True)
def _no_call_out() -> None:
    """Chaque test compte ses propres appels sans réponse."""
    _unanswered.clear()


async def _until_unanswered(task: "asyncio.Task[Any]") -> None:
    """Attend que la tâche ait un appel en vol, quelle que soit la charge de la machine."""
    while not _unanswered and not task.done():
        await asyncio.wait({task}, timeout=0.01)


@pytest.fixture(autouse=True)
def _fresh_breakers() -> Iterator[None]:
    """Un disjoncteur ouvert par un test ne doit pas en bloquer un autre."""
    circuit_breaker._llm_circuit_breakers.clear()
    yield
    circuit_breaker._llm_circuit_breakers.clear()


@pytest.fixture(autouse=True)
def sleeps(monkeypatch: pytest.MonkeyPatch) -> List[float]:
    """Attentes entre deux tentatives, sans attendre."""
    waited: List[float] = []

    async def record(delay: float) -> None:
        waited.append(delay)

    monkeypatch.setattr("api.utils.retry.asyncio.sleep", record)
    return waited


def _response_body(model: str, **fields: Any) -> Dict[str, Any]:
    """Objet ``response`` de l'API, terminé et en texte libre sauf mention contraire."""
    return {
        "id": "resp_1",
        "object": "response",
        "created_at": 0,
        "model": model,
        "status": "completed",
        "parallel_tool_calls": True,
        "tool_choice": "auto",
        "tools": [],
        "output": [
            {
                "id": "msg_1",
                "type": "message",
                "role": "assistant",
                "status": "completed",
                "content": [{"type": "output_text", "text": f"Réponse de {model}", "annotations": []}],
            }
        ],
        "usage": USAGE,
        **fields,
    }


def _sse(*events: Dict[str, Any]) -> httpx.Response:
    """Flux d'événements de la Responses API."""
    body = "".join(
        f"event: {event['type']}\ndata: {json.dumps({'sequence_number': i, **event}, ensure_ascii=False)}\n\n"
        for i, event in enumerate(events)
    )
    return httpx.Response(200, headers={"content-type": "text/event-stream"}, content=body.encode())


TEXT_DELTA: Dict[str, Any] = {
    "type": "response.output_text.delta", "item_id": "msg_1", "output_index": 0, "content_index": 0,
    "delta": "Bonsoir", "logprobs": [],
}


def _answer(request: Dict[str, Any]) -> httpx.Response:
    """Réponse réussie, d'un bloc ou diffusée selon la demande."""
    body = _response_body(request["model"])
    if request.get("stream"):
        return _sse(TEXT_DELTA, {"type": "response.completed", "response": body})
    return httpx.Response(200, json=body)


def _refuse(status: int, headers: Optional[Dict[str, str]] = None) -> httpx.Response:
    """Refus du fournisseur, avec un détail que l'auteur ne doit pas lire."""
    return httpx.Response(status, headers=headers, json={"error": {"message": SECRET, "type": "x", "code": None}})


async def _silent(_: Dict[str, Any]) -> httpx.Response:
    """Fournisseur qui ne répond jamais."""
    _unanswered.append(None)
    await asyncio.Event().wait()
    raise AssertionError("jamais atteint")


def _broken_after_some_text(ending: Callable[[], Any]) -> Handler:
    """Flux qui rend un premier morceau, puis s'arrête comme ``ending``."""

    async def body() -> AsyncIterator[bytes]:
        yield f"data: {json.dumps({'sequence_number': 0, **TEXT_DELTA})}\n\n".encode()
        await ending()

    return lambda _: httpx.Response(200, headers={"content-type": "text/event-stream"}, content=body())


async def _cut() -> None:
    """Connexion perdue en cours de lecture."""
    raise httpx.ReadError("connexion perdue")


_stalled = _broken_after_some_text(lambda: asyncio.Event().wait())
_disconnected = _broken_after_some_text(_cut)
broken_streams = pytest.mark.parametrize(
    "reply", [_stalled, _disconnected], ids=["délai dépassé", "connexion perdue"]
)


def _raising(error: Exception) -> Handler:
    """Fournisseur que la requête n'atteint pas."""

    def fail(_: Dict[str, Any]) -> httpx.Response:
        raise error

    return fail


def _usage() -> MagicMock:
    """Suivi d'usage : les lignes inscrites se lisent par ``_rows``."""
    usage = MagicMock()
    usage.pricing_service.calculate_cost.side_effect = (
        lambda *, prompt_tokens, completion_tokens, **_: (prompt_tokens + completion_tokens) / 1e6
    )
    usage.track_usage.return_value = "call-1"
    return usage


def _rows(usage: MagicMock) -> List[Dict[str, Any]]:
    """Lignes d'usage inscrites."""
    return [call.kwargs for call in usage.track_usage.call_args_list]


class _Provider:
    """Faux fournisseur : une fonction par modèle, et le compte des requêtes reçues."""

    def __init__(self, **handlers: Handler) -> None:
        """Associe ``terra`` et ``luna`` à leur comportement (réussite par défaut)."""
        self.handlers = {TERRA: handlers.get("terra", _answer), LUNA: handlers.get("luna", _answer)}
        self.requests: Counter[str] = Counter()

    async def _handle(self, request: httpx.Request) -> httpx.Response:
        """Compte la requête puis la confie au modèle visé."""
        body = json.loads(request.content)
        self.requests[body["model"]] += 1
        outcome = self.handlers[body["model"]](body)
        return await outcome if asyncio.iscoroutine(outcome) else outcome

    def client(self, model_id: str = TERRA, usage_service: Any = None, **_: Any) -> OpenAIClient:
        """Vrai client OpenAI branché sur ce fournisseur."""
        client = OpenAIClient(
            api_key="sk-test", config={"default_model": model_id}, usage_service=usage_service, endpoint="test"
        )
        client.client = client.client.copy(
            http_client=httpx.AsyncClient(transport=httpx.MockTransport(self._handle))
        )
        return client

    def chain(self, usage: Any = None) -> FallbackLLMClient:
        """Chaîne Terra → Luna de production."""
        return FallbackLLMClient(
            model_ids=[TERRA, LUNA],
            create_client_fn=self.client,
            create_client_kwargs={},
            usage_service=usage or _usage(),
        )


async def _collect(client: Any, streaming: bool) -> List[Any]:
    """Résultats d'un appel, diffusé ou non, sans les morceaux de flux."""
    if not streaming:
        return await client.generate_variants("prompt", k=1)
    async with aclosing(client.generate_variants_streaming("prompt", k=1)) as items:
        return [item async for item in items if not isinstance(item, StreamChunk)]


both_paths = pytest.mark.parametrize("streaming", [False, True], ids=["bloc", "flux"])


# --- repli et relance ---------------------------------------------------------------------


@both_paths
@pytest.mark.parametrize("status", [429, 500, 503])
async def test_saturated_model_is_retried_then_replaced(streaming: bool, status: int) -> None:
    """429 et 5xx : trois requêtes en tout au premier modèle, puis le suivant répond."""
    provider = _Provider(terra=lambda _: _refuse(status))

    assert await _collect(provider.chain(), streaming) == [f"Réponse de {LUNA}"]
    assert provider.requests == {TERRA: 3, LUNA: 1}


@both_paths
async def test_passing_failure_is_absorbed_by_the_same_model(streaming: bool) -> None:
    """Une seule saturation : la relance suffit, le modèle choisi garde la main."""
    replies = iter([_refuse(429)])
    provider = _Provider(terra=lambda body: next(replies, None) or _answer(body))

    assert await _collect(provider.chain(), streaming) == [f"Réponse de {TERRA}"]
    assert provider.requests == {TERRA: 2}


@both_paths
@pytest.mark.parametrize("status", [400, 401, 403, 404])
async def test_refused_request_is_neither_retried_nor_replaced(streaming: bool, status: int) -> None:
    """Une demande refusée le serait partout : l'erreur remonte tout de suite."""
    provider = _Provider(terra=lambda _: _refuse(status))

    with pytest.raises(LLMProviderError) as caught:
        await _collect(provider.chain(), streaming)

    assert (caught.value.status, caught.value.retryable) == (status, False)
    assert provider.requests == {TERRA: 1}


@both_paths
async def test_unreachable_provider_is_retried_then_replaced(streaming: bool) -> None:
    """Connexion impossible : relance, puis modèle suivant."""
    provider = _Provider(terra=_raising(httpx.ConnectError("no route")))

    assert await _collect(provider.chain(), streaming) == [f"Réponse de {LUNA}"]
    assert provider.requests == {TERRA: 3, LUNA: 1}


@both_paths
async def test_silent_model_is_cut_by_the_overall_deadline(streaming: bool, monkeypatch: pytest.MonkeyPatch) -> None:
    """Un modèle muet s'arrête au délai global, sans relance qui le paierait deux fois."""
    # Assez pour que la requête parte même sur un poste chargé.
    monkeypatch.setattr(provider_call, "CALL_DEADLINE_SECONDS", 1.0)
    provider = _Provider(terra=_silent, luna=_silent)

    with pytest.raises(AllLLMProvidersUnavailableError) as caught:
        await _collect(provider.chain(), streaming)

    assert provider.requests == {TERRA: 1, LUNA: 1}
    failure = provider_failure(caught.value)
    assert failure is not None and failure.timed_out
    assert failure.event_code == "timeout"


async def test_stream_that_stalls_midway_is_cut_by_the_deadline(monkeypatch: pytest.MonkeyPatch) -> None:
    """Le délai couvre aussi la lecture du flux, pas seulement son ouverture."""
    monkeypatch.setattr(provider_call, "CALL_DEADLINE_SECONDS", 0.1)
    provider = _Provider(terra=_stalled)

    with pytest.raises(LLMProviderError) as caught:
        await _collect(provider.client(), streaming=True)

    assert caught.value.timed_out


async def test_no_replacement_once_something_was_emitted() -> None:
    """Un flux coupé après un premier morceau n'est pas rejoué : l'auteur a déjà lu ce début."""
    provider = _Provider(
        terra=lambda _: _sse(TEXT_DELTA, {"type": "error", "code": "server_error", "message": SECRET, "param": None})
    )
    seen: List[Any] = []

    with pytest.raises(LLMProviderError) as caught:
        async for item in provider.chain().generate_variants_streaming("prompt"):
            seen.append(item)

    assert [item.data["text"] for item in seen] == ["Bonsoir"]
    assert caught.value.status == 500
    assert provider.requests == {TERRA: 1}


async def test_retry_waits_as_long_as_the_provider_asks(sleeps: List[float]) -> None:
    """``Retry-After`` l'emporte sur l'attente par défaut, s'il reste raisonnable."""
    replies = iter([_refuse(429, {"retry-after": "7"}), _refuse(429, {"retry-after": "86400"})])
    provider = _Provider(terra=lambda body: next(replies, None) or _answer(body))

    await _collect(provider.client(), streaming=False)

    assert sleeps == [7.0, 2.0]


async def test_simulated_client_never_replaces_a_real_model() -> None:
    """Sans clé pour le modèle de repli, la fabrique rend un client factice : son texte n'est pas une réponse."""
    provider = _Provider(terra=lambda _: _refuse(503))
    dummy = MagicMock(simulated=True)
    dummy.generate_variants = AsyncMock(return_value=["texte factice"])
    chain = FallbackLLMClient(
        model_ids=[TERRA, "autre"],
        create_client_fn=lambda model_id, **kwargs: provider.client(model_id) if model_id == TERRA else dummy,
        create_client_kwargs={},
        usage_service=_usage(),
    )

    with pytest.raises(AllLLMProvidersUnavailableError):
        await _collect(chain, streaming=False)

    dummy.generate_variants.assert_not_called()


async def test_message_is_readable_and_hides_the_provider_detail() -> None:
    """L'auteur lit une phrase française ; le détail reste dans ``provider_detail`` et l'usage."""
    usage = _usage()
    provider = _Provider(terra=lambda _: _refuse(400))

    with pytest.raises(LLMProviderError) as caught:
        await _collect(provider.client(usage_service=usage), streaming=False)

    assert SECRET not in str(caught.value) and SECRET not in caught.value.detail
    assert SECRET in caught.value.provider_detail
    assert SECRET in _rows(usage)[0]["error_message"]


# --- disjoncteur --------------------------------------------------------------------------


async def test_breaker_ignores_refused_requests() -> None:
    """Cinq demandes invalides ne disent rien de la santé du modèle."""
    provider = _Provider(terra=lambda _: _refuse(400))
    for _ in range(5):
        with pytest.raises(LLMProviderError):
            await _collect(provider.client(), streaming=False)

    provider.handlers[TERRA] = _answer
    assert await _collect(provider.client(), streaming=False) == [f"Réponse de {TERRA}"]


async def test_breaker_of_one_model_leaves_the_other_alone() -> None:
    """Terra en panne : au cinquième échec elle n'est plus appelée, Luna répond toujours."""
    provider = _Provider(terra=lambda _: _refuse(503))
    for _ in range(3):
        assert await _collect(provider.chain(), streaming=False) == [f"Réponse de {LUNA}"]

    assert provider.requests == {TERRA: 5, LUNA: 3}


@broken_streams
async def test_breaker_counts_streams_broken_while_read(reply: Handler, monkeypatch: pytest.MonkeyPatch) -> None:
    """Un flux qui s'ouvre puis casse est un échec : au cinquième, le modèle est suspendu."""
    monkeypatch.setattr(provider_call, "CALL_DEADLINE_SECONDS", 0.3)
    provider = _Provider(terra=reply)
    for _ in range(5):
        with pytest.raises(LLMProviderError):
            await _collect(provider.client(), streaming=True)

    assert circuit_breaker.get_llm_circuit_breaker(TERRA).get_state()["state"] == "open"


async def test_breaker_is_reset_by_a_stream_read_to_its_end_only() -> None:
    """L'ouverture d'un flux ne prouve rien ; sa lecture entière efface les échecs."""
    provider = _Provider(terra=_disconnected)
    breaker = circuit_breaker.get_llm_circuit_breaker(TERRA)
    for _ in range(2):
        with pytest.raises(LLMProviderError):
            await _collect(provider.client(), streaming=True)

    provider.handlers[TERRA] = _answer
    async with aclosing(provider.client().generate_variants_streaming("prompt")) as items:
        await anext(items)
    assert breaker.get_state()["failure_count"] == 2

    await _collect(provider.client(), streaming=True)
    assert breaker.get_state()["failure_count"] == 0


# --- facturation --------------------------------------------------------------------------


def _incomplete(_: Dict[str, Any]) -> httpx.Response:
    """Flux coupé par le plafond de tokens."""
    body = _response_body(TERRA, status="incomplete", incomplete_details={"reason": "max_output_tokens"})
    return _sse(TEXT_DELTA, {"type": "response.incomplete", "response": body})


def _failed(_: Dict[str, Any]) -> httpx.Response:
    """Flux en échec après un début de réponse."""
    body = _response_body(TERRA, status="failed", error={"code": "server_error", "message": SECRET}, output=[])
    return _sse(TEXT_DELTA, {"type": "response.failed", "response": body})


@pytest.mark.parametrize(
    ("reply", "reason"), [(_incomplete, "max_output_tokens"), (_failed, SECRET)], ids=["incomplet", "échec"]
)
@pytest.mark.parametrize("leaves_early", [False, True], ids=["lu en entier", "quitté au dernier morceau"])
async def test_unfinished_stream_is_billed_at_its_real_usage(
    reply: Handler, reason: str, leaves_early: bool
) -> None:
    """Une réponse coupée ou en échec est facturée : une ligne, aux tokens rendus par l'API."""
    usage = _usage()
    client = _Provider(terra=reply).client(usage_service=usage)

    async with aclosing(client.generate_variants_streaming("prompt")) as items:
        try:
            async for item in items:
                if leaves_early and getattr(item, "event_type", None) == "response.incomplete":
                    break
        except LLMProviderError:
            pass

    (row,) = _rows(usage)
    assert row["success"] is False
    assert (row["prompt_tokens"], row["completion_tokens"]) == (13000, 5000)
    assert (row["cached_tokens"], row["cache_write_tokens"]) == (9000, 1000)
    assert reason in row["error_message"]


async def test_failed_answer_without_stream_is_an_error_billed_once() -> None:
    """Même échec rendu d'un bloc : erreur typée, usage réel inscrit une fois."""
    usage = _usage()
    body = _response_body(TERRA, status="failed", error={"code": "server_error", "message": SECRET}, output=[])
    client = _Provider(terra=lambda _: httpx.Response(200, json=body)).client(usage_service=usage)

    with pytest.raises(LLMProviderError) as caught:
        await _collect(client, streaming=False)

    assert caught.value.retryable
    (row,) = _rows(usage)
    assert (row["success"], row["prompt_tokens"], row["completion_tokens"]) == (False, 13000, 5000)


async def test_failure_before_any_output_moves_on_and_stays_billed() -> None:
    """Flux ouvert mais en échec avant tout texte : Luna répond, Terra reste facturée."""
    usage = _usage()
    body = _response_body(TERRA, status="failed", error={"code": "server_error", "message": SECRET}, output=[])
    provider = _Provider(terra=lambda _: _sse({"type": "response.failed", "response": body}))

    assert await _collect(provider.chain(usage), streaming=True) == [f"Réponse de {LUNA}"]
    assert [(row["model_name"], row["success"]) for row in _rows(usage)] == [(TERRA, False), (LUNA, True)]


async def _run_streamed_job(client: Any, usage: MagicMock) -> GenerationStreamSink:
    """Génération sous un puits, puis inscription de l'interruption, comme le job du graphe."""
    sink = GenerationStreamSink(model_name=TERRA, pricing_service=usage.pricing_service)
    with stream_generation_to(sink), pytest.raises(
        (LLMProviderError, AllLLMProvidersUnavailableError, ValueError)
    ):
        await UnityDialogueGenerationService().generate_dialogue_node(client, "prompt")
    record_interrupted_usage(sink, usage, request_id="job", endpoint="test", error_message="échec")
    return sink


@pytest.mark.parametrize("reply", [_incomplete, _failed], ids=["incomplet", "échec"])
async def test_streamed_job_does_not_bill_twice(reply: Handler) -> None:
    """Usage réel inscrit par le client : le job n'y ajoute pas son estimation."""
    usage = _usage()
    await _run_streamed_job(_Provider(terra=reply).client(usage_service=usage), usage)

    (row,) = _rows(usage)
    assert row["prompt_tokens"] == 13000


@pytest.mark.parametrize("in_job", [False, True], ids=["sans puits", "sous un puits"])
@broken_streams
async def test_stream_broken_after_some_text_is_billed_once(
    reply: Handler, in_job: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Flux cassé sans réponse finale : l'entrée et le texte reçu comptent, avec ou sans puits."""
    monkeypatch.setattr(provider_call, "CALL_DEADLINE_SECONDS", 0.3)
    usage = _usage()
    client = _Provider(terra=reply).client(usage_service=usage)
    if in_job:
        await _run_streamed_job(client, usage)
    else:
        with pytest.raises(LLMProviderError):
            await _collect(client, streaming=True)

    (row,) = _rows(usage)
    assert row["success"] is False
    assert row["prompt_tokens"] > 0 and row["completion_tokens"] > 0
    assert row["total_tokens"] == row["prompt_tokens"] + row["completion_tokens"]
    assert row["response"] == "Bonsoir"


@pytest.mark.parametrize(
    "reply",
    [
        lambda _: _refuse(400),
        lambda _: _refuse(429),
        _raising(httpx.ConnectError("no route")),
        _raising(httpx.ConnectTimeout("no route")),
        _raising(httpx.PoolTimeout("no route")),
    ],
    ids=["400", "429", "hôte injoignable", "connexion trop lente", "file d'attente pleine"],
)
async def test_refused_call_costs_nothing(reply: Handler) -> None:
    """Refus, ou connexion jamais établie : ni ligne estimée, ni coût engagé."""
    usage = _usage()
    sink = await _run_streamed_job(_Provider(terra=reply).client(usage_service=usage), usage)

    assert _rows(usage) == []
    assert sink.cost_engaged_usd == 0.0


async def test_timed_out_call_stays_counted(monkeypatch: pytest.MonkeyPatch) -> None:
    """Délai dépassé : le prompt est parti, son entrée estimée compte au budget."""
    monkeypatch.setattr(provider_call, "CALL_DEADLINE_SECONDS", 0.05)
    usage = _usage()
    await _run_streamed_job(_Provider(terra=_silent).client(usage_service=usage), usage)

    (row,) = _rows(usage)
    assert row["success"] is False and row["prompt_tokens"] > 0


async def test_stream_without_final_answer_is_counted_once() -> None:
    """Flux fini sans ``response.completed`` : le client inscrit ce qu'il a reçu, le job n'y ajoute rien."""
    usage = _usage()
    client = _Provider(terra=lambda _: _sse(TEXT_DELTA)).client(usage_service=usage)

    await _run_streamed_job(client, usage)

    (row,) = _rows(usage)
    assert (row["success"], row["endpoint"], row["response"]) == (False, "test", "Bonsoir")
    assert row["prompt_tokens"] > 0 and row["completion_tokens"] > 0


async def test_provider_failure_keeps_the_paid_variants() -> None:
    """Deuxième variante refusée : la première, payée, est rendue ; la troisième n'est pas demandée."""
    usage = _usage()
    replies = iter([_answer, lambda _: _refuse(400)])
    provider = _Provider(terra=lambda body: next(replies)(body))

    answers = await provider.client(usage_service=usage).generate_variants("prompt", k=3)

    assert answers == [f"Réponse de {TERRA}"]
    assert [row["success"] for row in _rows(usage)] == [True, False]


async def test_unusable_answer_keeps_its_cost() -> None:
    """Réponse coupée d'un bloc : raison et tokens rendus, coût réel lisible sur le client."""
    body = _response_body(TERRA, status="incomplete", incomplete_details={"reason": "max_output_tokens"})
    client = _Provider(terra=lambda _: httpx.Response(200, json=body)).client(usage_service=_usage())

    (answer,) = await client.generate_variants("prompt")

    assert isinstance(answer, UnusableAnswer)
    assert answer.reason is UnusableReason.OUTPUT_LIMIT
    assert answer.usage.total_tokens == 18000
    assert client.last_call_cost == pytest.approx(0.018)


def _silent_openrouter(usage_service: Any) -> OpenRouterClient:
    """Client OpenRouter dont le fournisseur ne répond jamais."""
    client = OpenRouterClient(api_key="test", usage_service=usage_service)
    client.client = client.client.copy(http_client=httpx.AsyncClient(transport=httpx.MockTransport(_silent)))
    return client


def _silent_mistral(usage_service: Any) -> MistralClient:
    """Client Mistral dont le fournisseur ne répond jamais."""
    client = MistralClient(api_key="test", usage_service=usage_service)
    client.client = MagicMock()
    client.client.chat.complete_async = _silent_call
    return client


async def _silent_call(**_: Any) -> None:
    """Appel du SDK Mistral sans réponse."""
    _unanswered.append(None)
    await asyncio.Event().wait()


@pytest.mark.parametrize("second", [_silent_openrouter, _silent_mistral], ids=["openrouter", "mistral"])
async def test_timed_out_chain_is_counted_once_per_model(
    second: Callable[[Any], Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Chaque client inscrit son délai dépassé : le job n'y ajoute pas une troisième ligne."""
    monkeypatch.setattr(provider_call, "CALL_DEADLINE_SECONDS", 0.05)
    usage = _usage()
    provider = _Provider(terra=_silent)
    chain = FallbackLLMClient(
        model_ids=[TERRA, "autre"],
        create_client_fn=lambda model_id, usage_service, **_: (
            provider.client(usage_service=usage_service) if model_id == TERRA else second(usage_service)
        ),
        create_client_kwargs={},
        usage_service=usage,
    )

    await _run_streamed_job(chain, usage)

    assert [row["success"] for row in _rows(usage)] == [False, False]
    assert all(row["prompt_tokens"] > 0 for row in _rows(usage))


@pytest.mark.parametrize(
    "client",
    [lambda usage: _Provider(terra=_silent).client(usage_service=usage), _silent_openrouter, _silent_mistral],
    ids=["openai", "openrouter", "mistral"],
)
async def test_call_cancelled_in_flight_says_why(client: Callable[[Any], Any]) -> None:
    """Arrêt du serveur pendant l'appel : échec inscrit avec sa raison et son entrée, qui est facturée."""
    usage = _usage()
    task = asyncio.create_task(_collect(client(usage), streaming=False))
    await _until_unanswered(task)

    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    (row,) = _rows(usage)
    assert (row["success"], row["error_message"], row["completion_tokens"]) == (False, CALL_CANCELLED_MESSAGE, 0)
    assert row["total_tokens"] == row["prompt_tokens"] > 0


async def test_call_cancelled_between_two_attempts_costs_nothing(monkeypatch: pytest.MonkeyPatch) -> None:
    """Annulé pendant l'attente avant une relance : rien n'est en vol, aucune entrée n'est comptée."""
    waiting = asyncio.Event()

    async def wait_forever(_: float) -> None:
        waiting.set()
        await asyncio.Event().wait()

    monkeypatch.setattr("api.utils.retry.asyncio.sleep", wait_forever)
    usage = _usage()
    client = _Provider(terra=lambda _: _refuse(503)).client(usage_service=usage)
    task = asyncio.create_task(_collect(client, streaming=False))
    await waiting.wait()

    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    (row,) = _rows(usage)
    assert (row["success"], row["total_tokens"]) == (False, 0)


def _silent_chain(usage: MagicMock) -> FallbackLLMClient:
    """Chaîne de repli dont le premier client répond d'un bloc, et ne répond jamais."""
    chain = _chain_without_stream(usage)
    chain._get_client(0).client.chat.complete_async = _silent_call
    return chain


@pytest.mark.parametrize(
    ("by_author", "reason"),
    [(True, INTERRUPTED_MESSAGE), (False, CALL_CANCELLED_MESSAGE)],
    ids=["auteur", "arrêt du serveur"],
)
@pytest.mark.parametrize("client", [_silent_openrouter, _silent_mistral, _silent_chain], ids=["openrouter", "mistral", "chaîne"])
async def test_cancelled_client_without_stream_is_counted_once(
    client: Callable[[MagicMock], Any], by_author: bool, reason: str
) -> None:
    """Client sans diffusion interrompu en vol : il inscrit son entrée et qui l'a arrêté, le job n'ajoute rien."""
    usage = _usage()
    task = asyncio.create_task(_cancelled_job(client(usage), usage, by_author=by_author))
    await _until_unanswered(task)

    task.cancel()
    await task

    (row,) = _rows(usage)
    assert row["request_id"] != "job" and row["prompt_tokens"] > 0
    assert (row["interrupted"], row["error_message"]) == (by_author, reason)


async def test_unusable_answer_without_stream_is_counted_once() -> None:
    """Client sans diffusion, réponse inutilisable : inscrite par le client, pas estimée en plus par le job."""
    usage = _usage()
    sink = GenerationStreamSink(model_name=TERRA, pricing_service=usage.pricing_service)
    with pytest.raises(ValueError):
        with stream_generation_to(sink):
            await UnityDialogueGenerationService().generate_dialogue_node(_chain_without_stream(usage), "prompt")
    record_interrupted_usage(sink, usage, request_id="job", endpoint="job", error_message="inutilisable")

    assert [row["total_tokens"] for row in _rows(usage)] == [15]


def _threads(usage: MagicMock) -> List[int]:
    """Fils où ``track_usage`` tournera, dans l'ordre des inscriptions."""
    seen: List[int] = []

    def record(**_: Any) -> str:
        seen.append(threading.get_ident())
        return "call-1"

    usage.track_usage.side_effect = record
    return seen


@both_paths
async def test_paid_call_is_recorded_off_the_loop(streaming: bool) -> None:
    """Réécrire le fichier d'usage du jour ne fige plus les autres auteurs."""
    usage = _usage()
    threads = _threads(usage)
    chain = _Provider(terra=lambda _: _refuse(503)).chain(usage)

    assert await _collect(chain, streaming) == [f"Réponse de {LUNA}"]

    assert _rows(usage)[-1]["fallback_from"] == TERRA
    assert chain.last_call_cost == pytest.approx(0.018)
    assert threads and threading.get_ident() not in threads


def _slow_recording(usage: MagicMock) -> tuple[threading.Event, threading.Event, List[Dict[str, Any]]]:
    """Inscription tenue ouverte par le test : (commencée, à libérer, lignes finies d'écrire)."""
    writing, release = threading.Event(), threading.Event()
    written: List[Dict[str, Any]] = []

    def record(**fields: Any) -> str:
        writing.set()
        assert release.wait(10)
        written.append(fields)
        return "call-1"

    usage.track_usage.side_effect = record
    return writing, release, written


@both_paths
async def test_call_cancelled_while_it_is_recorded_stays_recorded(streaming: bool) -> None:
    """Réponse reçue, puis tâche annulée pendant l'inscription : la ligne s'écrit quand même."""
    usage = _usage()
    writing, release, written = _slow_recording(usage)
    task = asyncio.create_task(_collect(_Provider().client(usage_service=usage), streaming))
    while not writing.is_set():
        await asyncio.wait({task}, timeout=0.01)

    task.cancel()
    await asyncio.wait({task}, timeout=0.01)
    release.set()

    with pytest.raises(asyncio.CancelledError):
        await task
    assert [row["total_tokens"] for row in written] == [18000]


def _chain_without_stream(usage: MagicMock) -> FallbackLLMClient:
    """Chaîne dont le premier client répond d'un bloc : le puits ne reçoit aucun morceau."""
    mistral = _silent_mistral(usage)
    mistral.client.chat.complete_async = AsyncMock(
        return_value=ChatCompletionResponse(
            id="cmpl",
            object="chat.completion",
            model="mistral",
            usage=UsageInfo(prompt_tokens=10, completion_tokens=5, total_tokens=15),
            created=0,
            choices=[],
        )
    )
    return FallbackLLMClient(
        model_ids=["mistral", LUNA],
        create_client_fn=lambda model_id, **_: mistral,
        create_client_kwargs={},
        usage_service=usage,
    )


@pytest.mark.parametrize(
    "client",
    [
        lambda usage: _Provider(terra=_disconnected).client(usage_service=usage),
        lambda usage: _Provider(terra=_failed).client(usage_service=usage),
        _chain_without_stream,
    ],
    ids=["connexion perdue", "échec facturé", "client sans diffusion"],
)
async def test_call_cancelled_while_it_is_recorded_is_not_estimated_too(
    client: Callable[[MagicMock], Any],
) -> None:
    """Job annulé pendant que le client inscrit son appel : pas de seconde ligne estimée."""
    usage = _usage()
    writing, release, written = _slow_recording(usage)
    task = asyncio.create_task(_cancelled_job(client(usage), usage))
    while not writing.is_set():
        await asyncio.wait({task}, timeout=0.01)

    task.cancel()
    await asyncio.wait({task}, timeout=0.01)
    release.set()
    await task

    assert [row["success"] for row in written] == [False]
    assert written[0]["request_id"] != "job"


async def test_fallback_cancelled_in_flight_is_counted_after_a_recorded_failure() -> None:
    """Terra en échec et inscrite, Luna interrompue sans réponse : Luna reste à compter."""
    usage = _usage()
    body = _response_body(TERRA, status="failed", error={"code": "server_error", "message": SECRET}, output=[])
    provider = _Provider(terra=lambda _: _sse({"type": "response.failed", "response": body}), luna=_silent)
    task = asyncio.create_task(_cancelled_job(provider.chain(usage), usage))
    while not provider.requests[LUNA]:
        await asyncio.wait({task}, timeout=0.01)

    task.cancel()
    await task

    assert [row["endpoint"] for row in _rows(usage)] == ["test", "job"]


async def test_author_stop_after_the_whole_answer_keeps_its_real_usage() -> None:
    """Flux arrêté entre la réponse finale et sa fermeture : tokens réels, et l'arrêt reste celui de l'auteur."""
    answered = asyncio.Event()

    async def body() -> AsyncIterator[bytes]:
        yield _sse({"type": "response.completed", "response": _response_body(TERRA)}).content
        answered.set()
        await asyncio.Event().wait()

    usage = _usage()
    provider = _Provider(
        terra=lambda _: httpx.Response(200, headers={"content-type": "text/event-stream"}, content=body())
    )
    task = asyncio.create_task(_cancelled_job(provider.client(usage_service=usage), usage))
    await answered.wait()

    task.cancel()
    await task

    (row,) = _rows(usage)
    assert (row["total_tokens"], row["success"]) == (18000, False)
    assert (row["interrupted"], row["error_message"]) == (True, INTERRUPTED_MESSAGE)


_ONE_OUTCOME_LEFT = {
    "text": "Tenter",
    "test": "Force:8",
    "testFailureNode": "a",
    "testSuccessNode": "b",
    "testCriticalSuccessNode": "c",
}


@pytest.mark.parametrize("choice", [{"text": "Partir"}, _ONE_OUTCOME_LEFT], ids=["réponse", "issue de test"])
async def test_call_cancelled_in_a_task_group_is_counted_once(choice: Dict[str, Any]) -> None:
    """« Tous les choix » passe par un groupe de tâches : le job sait quand même l'appel déjà inscrit."""
    usage = _usage()
    task = asyncio.create_task(_cancelled_job(_silent_chain(usage), usage, choice=choice))
    await _until_unanswered(task)

    task.cancel()
    await task

    (row,) = _rows(usage)
    assert row["request_id"] != "job"


async def _cancelled_job(
    client: Any, usage: MagicMock, *, by_author: bool = True, choice: Optional[Dict[str, Any]] = None
) -> None:
    """Génération annulée sous un puits, puis inscription de l'interruption, comme le fait le job.

    Args:
        client: Client LLM appelé.
        usage: Suivi d'usage du client et du job.
        by_author: L'auteur a demandé l'arrêt.
        choice: Réponse à prolonger par « tous les choix » ; sans elle, un seul nœud est demandé.
    """
    sink = GenerationStreamSink(
        model_name=TERRA, stopped_by_author=lambda: by_author, pricing_service=usage.pricing_service
    )
    with pytest.raises(asyncio.CancelledError):
        with stream_generation_to(sink):
            if choice is None:
                await UnityDialogueGenerationService().generate_dialogue_node(client, "prompt")
            else:
                await GraphNodeOrchestrator().generate(
                    llm_client=client,
                    parent_node_id="P",
                    parent_node_content={"id": "P", "choices": [choice]},
                    user_instructions="Suite",
                    generate_all_choices=True,
                )
    record_interrupted_usage(sink, usage, request_id="job", endpoint="job", error_message="annulée")


# --- autres fournisseurs ------------------------------------------------------------------


async def test_mistral_failure_is_typed_and_recorded_once() -> None:
    """Mistral : trois tentatives, une erreur typée, une seule ligne d'usage."""
    usage = _usage()
    threads = _threads(usage)
    client = MistralClient(api_key="test", usage_service=usage)
    client.client = MagicMock()
    client.client.chat.complete_async = AsyncMock(side_effect=SDKError(SECRET, httpx.Response(503)))

    with pytest.raises(LLMProviderError) as caught:
        await client.generate_variants("prompt")

    assert (caught.value.status, caught.value.retryable) == (503, True)
    assert client.client.chat.complete_async.await_count == 3
    assert [row["success"] for row in _rows(usage)] == [False]
    assert threads != [threading.get_ident()]


async def test_openrouter_failure_is_typed_and_recorded_once() -> None:
    """OpenRouter : trois requêtes en tout, une erreur typée, une seule ligne d'usage."""
    usage = _usage()
    threads = _threads(usage)
    requests: List[httpx.Request] = []

    def handle(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return _refuse(429)

    client = OpenRouterClient(api_key="test", usage_service=usage)
    client.client = client.client.copy(http_client=httpx.AsyncClient(transport=httpx.MockTransport(handle)))

    with pytest.raises(LLMProviderError) as caught:
        await client.generate_variants("prompt")

    assert (caught.value.status, caught.value.retryable) == (429, True)
    assert len(requests) == 3
    assert [row["success"] for row in _rows(usage)] == [False]
    assert threads != [threading.get_ident()]
