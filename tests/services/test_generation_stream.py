"""Diffusion d'une génération : brouillon tiré du JSON partiel, trace, coût engagé (story 20.11)."""

from __future__ import annotations

import asyncio
import json
from typing import Any, Dict, List
from unittest.mock import MagicMock

import pytest

from core.llm.errors import LLMProviderError
from core.llm.llm_client import DummyLLMClient, ILLMClient
from core.llm.openai.stream_parser import StreamChunk
from models.dialogue_structure.unity_dialogue_node import UnityDialogueGenerationResponse
from services.generation_stream import (
    GenerationStreamSink,
    current_generation_sink,
    empty_draft,
    extract_partial_node,
    interrupted_usage_estimate,
    parse_partial_json,
    record_interrupted_usage,
    stream_generation_to,
)
from services.unity_dialogue_generation_service import UnityDialogueGenerationService

NODE_JSON = json.dumps(
    {
        "title": "Titre de scène",
        "node": {
            "displayName": "La porte",
            "line": "*Il hésite.* \"Entrez\\u00a0donc\" — dit-il 😀.",
            "choices": [{"text": "J'entre"}, {"text": "Je recule", "influenceDelta": -2}],
        },
    },
    ensure_ascii=False,
)


def _delta(text: str, *, simulated: bool = False) -> StreamChunk:
    data: Dict[str, Any] = {"delta": text}
    if simulated:
        data["simulated"] = True
    return StreamChunk(event_type="response.function_call_arguments.delta", data=data)


def _trace(text: str) -> StreamChunk:
    return StreamChunk(event_type="response.reasoning_summary_text.delta", data={"delta": text})


def _pricing(cost_per_token: float = 0.001) -> MagicMock:
    pricing = MagicMock()
    pricing.calculate_cost.side_effect = (
        lambda model_name, prompt_tokens, completion_tokens, **_: (prompt_tokens + completion_tokens)
        * cost_per_token
    )
    return pricing


class TestPartialJson:
    """Le JSON partiel donne un brouillon à chaque préfixe, sans jamais lever."""

    def test_every_prefix_gives_a_draft_and_the_full_text_the_full_node(self) -> None:
        """Aucun préfixe ne lève ; le texte entier rend titre, réplique et réponses exacts."""
        for end in range(len(NODE_JSON) + 1):
            draft = extract_partial_node(NODE_JSON[:end])
            assert set(draft) == {"title", "line", "choices"}
        full = extract_partial_node(NODE_JSON)
        node = json.loads(NODE_JSON)["node"]
        assert full == {
            "title": node["displayName"],
            "line": node["line"],
            "choices": ["J'entre", "Je recule"],
        }

    def test_drafts_only_grow(self) -> None:
        """La réplique d'un préfixe est toujours un début de la réplique finale."""
        final_line = json.loads(NODE_JSON)["node"]["line"]
        for end in range(len(NODE_JSON) + 1):
            assert final_line.startswith(extract_partial_node(NODE_JSON[:end])["line"])

    @pytest.mark.parametrize(
        ("prefix", "line"),
        [
            ('{"node":{"line":"Il dit \\"bon', 'Il dit "bon'),
            ('{"node":{"line":"fin\\', "fin"),
            ('{"node":{"line":"a\\u00e9b\\u00', "aéb"),
            ('{"node":{"line":"a\\ud83d\\ude00b\\ud83d', "a😀b"),
            ('{"node":{"line":"deux\nlignes', "deux\nlignes"),
        ],
    )
    def test_cut_strings_and_escapes(self, prefix: str, line: str) -> None:
        """Échappement, \\u et paire de substitution coupés : ce qui est sûr reste, rien ne lève."""
        assert extract_partial_node(prefix)["line"] == line

    def test_cut_scalars_and_keys(self) -> None:
        """Nombre, littéral ou clé coupés : la valeur partielle est ignorée, le reste gardé."""
        assert parse_partial_json('{"a":1,"b":tr') == {"a": 1}
        assert parse_partial_json('{"a":-') == {}
        assert parse_partial_json('{"a":1.') == {}
        assert parse_partial_json('{"a":"x","lo') == {"a": "x"}
        assert parse_partial_json('[1,2,{"c":[3') == [1, 2, {"c": []}]
        assert parse_partial_json('[1,2,{"c":[3,') == [1, 2, {"c": [3]}]

    def test_garbage_gives_an_empty_draft(self) -> None:
        """Texte qui n'est pas du JSON : brouillon vide, pas d'exception."""
        assert extract_partial_node("pas du json") == empty_draft()
        assert extract_partial_node('["liste"]') == empty_draft()


class TestSink:
    """Le puits publie brouillons, trace et coût engagé."""

    def test_publishes_full_snapshots_with_engaged_cost(self) -> None:
        """Chaque `draft` est un instantané complet ; le coût engagé grandit avec les tokens."""
        events: List[Dict[str, Any]] = []
        sink = GenerationStreamSink(
            model_name="gpt-6.2-sol",
            publish=events.append,
            pricing_service=_pricing(),
            draft_interval_seconds=0,
        )
        sink.begin_call("prompt " * 50, "système")
        for start in range(0, len(NODE_JSON), 7):
            sink.feed(_delta(NODE_JSON[start : start + 7]))
        sink.flush()

        drafts = [event for event in events if event["type"] == "draft"]
        assert drafts, events
        assert drafts[-1]["draft"] == extract_partial_node(NODE_JSON)
        costs = [event["cost_engaged_usd"] for event in drafts]
        assert costs == sorted(costs) and costs[0] > 0
        # Les derniers morceaux (hors texte lu) comptent sans changer le brouillon.
        assert sink.cost_engaged_usd >= costs[-1]
        assert all(drafts[i]["draft"] != drafts[i + 1]["draft"] for i in range(len(drafts) - 1))

    def test_every_event_carries_received_tokens(self) -> None:
        """`received_tokens` (lot B) : tokens reçus, trace comprise, croissants d'un événement à l'autre."""
        events: List[Dict[str, Any]] = []
        sink = GenerationStreamSink(
            model_name="gpt-6.2-sol", publish=events.append, draft_interval_seconds=0
        )
        sink.begin_call("prompt " * 50)
        sink.feed(_trace("Je lis la scène."))
        for start in range(0, len(NODE_JSON), 9):
            sink.feed(_delta(NODE_JSON[start : start + 9]))
        sink.flush()

        received = [event["received_tokens"] for event in events]
        assert len(received) == len(events) and received[0] == 0 < received[1]
        assert received == sorted(received)
        assert sink.received_tokens == sink.completion_tokens >= received[-1]

    def test_throttles_drafts_and_flush_sends_the_last_one(self) -> None:
        """Sous l'intervalle, un seul brouillon part ; `flush` envoie le dernier état."""
        now = [0.0]
        events: List[Dict[str, Any]] = []
        sink = GenerationStreamSink(
            model_name="gpt-6.2-sol",
            publish=events.append,
            draft_interval_seconds=10,
            clock=lambda: now[0],
        )
        sink.begin_call("p")
        for start in range(0, len(NODE_JSON), 5):
            sink.feed(_delta(NODE_JSON[start : start + 5]))
        assert len([e for e in events if e["type"] == "draft"]) == 1
        sink.flush()
        drafts = [e for e in events if e["type"] == "draft"]
        assert len(drafts) == 2
        assert drafts[-1]["draft"] == extract_partial_node(NODE_JSON)

    def test_trace_deltas_and_parts(self) -> None:
        """La trace part en deltas ; deux parties sont séparées par une ligne vide."""
        events: List[Dict[str, Any]] = []
        sink = GenerationStreamSink(model_name="gpt-6.2-sol", publish=events.append)
        assert sink.trace is None
        sink.feed(_trace("Je lis "))
        sink.feed(_trace("la scène."))
        sink.feed(StreamChunk(event_type="response.reasoning_summary_text.done", data={}))
        sink.feed(_trace("Puis j'écris."))
        assert [e["delta"] for e in events if e["type"] == "trace"] == [
            "Je lis ",
            "la scène.",
            "\n\nPuis j'écris.",
        ]
        assert sink.trace == "Je lis la scène.\n\nPuis j'écris."

    def test_simulated_client_engages_nothing(self) -> None:
        """Morceaux factices : coût 0, aucune ligne d'usage."""
        usage = MagicMock()
        sink = GenerationStreamSink(model_name="gpt-6.2-sol", pricing_service=_pricing())
        sink.begin_call("prompt")
        sink.feed(_delta('{"node":{"line":"x', simulated=True))
        assert sink.cost_engaged_usd == 0.0
        assert record_interrupted_usage(
            sink, usage, request_id="r", endpoint="e", error_message="stop"
        ) is None
        usage.track_usage.assert_not_called()

    def test_interrupted_call_is_recorded_as_failed(self) -> None:
        """Appel coupé : une ligne `success=False` aux tokens estimés."""
        usage = MagicMock()
        usage.track_usage.return_value = "call-1"
        sink = GenerationStreamSink(model_name="gpt-6.2-sol", pricing_service=_pricing())
        sink.begin_call("prompt " * 20)
        sink.feed(_delta('{"node":{"line":"Il dit'))
        estimate = interrupted_usage_estimate(sink)
        assert estimate is not None and estimate[0] > 0 and estimate[1] > 0

        call_id = record_interrupted_usage(
            sink, usage, request_id="job-1", endpoint="graph/generate-node", error_message="stop"
        )
        assert call_id == "call-1"
        kwargs = usage.track_usage.call_args.kwargs
        assert kwargs["success"] is False
        assert kwargs["prompt_tokens"] == estimate[0]
        assert kwargs["completion_tokens"] == estimate[1]
        assert kwargs["response"] == '{"node":{"line":"Il dit'

    def test_completed_or_unstarted_call_records_nothing(self) -> None:
        """Réponse complète (le client a inscrit l'usage) ou appel jamais parti : rien."""
        assert interrupted_usage_estimate(GenerationStreamSink(model_name="m")) is None
        sink = GenerationStreamSink(model_name="m")
        sink.begin_call("p")
        sink.feed(StreamChunk(event_type="response.completed", data={"response": {"id": "r"}}))
        assert interrupted_usage_estimate(sink) is None

    def test_completed_without_response_object_still_counts(self) -> None:
        """`response.completed` sans objet `response` : le client n'inscrit rien, l'appel reste à compter."""
        usage = MagicMock()
        sink = GenerationStreamSink(model_name="gpt-6.2-sol")
        sink.begin_call("prompt")
        sink.feed(_delta('{"node":{"line":"x"}}'))
        sink.feed(StreamChunk(event_type="response.completed", data={}))

        assert sink.completed is False
        assert interrupted_usage_estimate(sink) is not None
        record_interrupted_usage(sink, usage, request_id="r", endpoint="e", error_message="vide")
        assert usage.track_usage.call_args.kwargs["success"] is False

        sink.end_call(True)
        assert interrupted_usage_estimate(sink) is None

    def test_context_var_is_scoped(self) -> None:
        """Le puits n'est actif que dans son bloc."""
        sink = GenerationStreamSink(model_name="m")
        assert current_generation_sink() is None
        with stream_generation_to(sink):
            assert current_generation_sink() is sink
        assert current_generation_sink() is None


class TestStreamedGenerationService:
    """`generate_dialogue_node` diffuse sous puits actif, avec la même validation."""

    @pytest.mark.asyncio
    async def test_dummy_streams_trace_and_drafts_then_same_result(self) -> None:
        """Dummy : trace factice, brouillons, résultat identique à l'appel d'un bloc."""
        service = UnityDialogueGenerationService()
        client = DummyLLMClient(delay_seconds=0)
        client.reasoning_summary = "auto"
        events: List[Dict[str, Any]] = []
        sink = GenerationStreamSink(
            model_name="gpt-6.2-sol", publish=events.append, draft_interval_seconds=0
        )
        with stream_generation_to(sink):
            streamed = await service.generate_dialogue_node(client, "prompt", max_choices=None)
        plain = await service.generate_dialogue_node(DummyLLMClient(delay_seconds=0), "prompt")

        assert streamed.model_dump() == plain.model_dump()
        types = [event["type"] for event in events]
        assert types.index("trace") < types.index("draft")
        assert events[-1]["draft"]["line"] == plain.node.line
        assert sink.trace and sink.simulated and sink.cost_engaged_usd == 0.0
        assert interrupted_usage_estimate(sink) is None

    @pytest.mark.asyncio
    async def test_streamed_branch_applies_the_same_choice_rules(self) -> None:
        """`max_choices=0` retire les choix, dans la branche diffusée comme dans l'autre."""
        service = UnityDialogueGenerationService()
        sink = GenerationStreamSink(model_name="m")
        with stream_generation_to(sink):
            result = await service.generate_dialogue_node(
                DummyLLMClient(delay_seconds=0), "prompt", max_choices=0
            )
        assert result.node.choices is None

    @pytest.mark.asyncio
    async def test_failed_stream_raises_and_keeps_the_draft(self) -> None:
        """Fournisseur en échec en cours de flux : son erreur remonte, le brouillon reste dans le puits."""

        class FailingClient(ILLMClient):
            model_name = "gpt-6.2-sol"

            async def generate_variants_streaming(self, **_: Any) -> Any:
                yield _delta('{"node":{"line":"Début')
                raise LLMProviderError(503, provider_detail="req_123")

            async def generate_variants(self, **_: Any) -> List[Any]:
                raise AssertionError("la branche diffusée doit être prise")

        sink = GenerationStreamSink(model_name="gpt-6.2-sol")
        with stream_generation_to(sink), pytest.raises(LLMProviderError):
            await UnityDialogueGenerationService().generate_dialogue_node(FailingClient(), "p")
        assert sink.draft["line"] == "Début"
        assert interrupted_usage_estimate(sink) is not None

    @pytest.mark.asyncio
    async def test_without_sink_the_plain_call_is_used(self) -> None:
        """Hors puits, l'appel d'un bloc reste le seul chemin (contrat inchangé)."""

        class PlainOnly:
            model_name = "m"

            async def generate_variants_streaming(self, **_: Any) -> Any:
                raise AssertionError("pas de diffusion hors puits")
                yield  # pragma: no cover

            async def generate_variants(self, **_: Any) -> List[Any]:
                return [
                    UnityDialogueGenerationResponse.model_validate(
                        {"title": "T", "node": {"line": "L", "choices": [{"text": "a"}, {"text": "b"}]}}
                    )
                ]

        result = await UnityDialogueGenerationService().generate_dialogue_node(PlainOnly(), "p")
        assert result.node.line == "L"


@pytest.mark.asyncio
async def test_dummy_spreads_its_delay_over_the_chunks() -> None:
    """Le délai du Dummy est réparti : l'interruption peut tomber au milieu du flux."""
    client = DummyLLMClient(delay_seconds=0.2)
    received: List[Any] = []

    async def consume() -> None:
        async for item in client.generate_variants_streaming(
            prompt="p", response_model=UnityDialogueGenerationResponse
        ):
            received.append(item)

    task = asyncio.create_task(consume())
    await asyncio.sleep(0.08)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    chunks = [item for item in received if isinstance(item, StreamChunk)]
    assert chunks and all(chunk.data.get("simulated") for chunk in chunks)
    assert not any(isinstance(item, UnityDialogueGenerationResponse) for item in received)

