"""Un flux du fournisseur quitté avant sa fin est refermé dans la tâche qui le lisait.

Sans fermeture explicite, le ``finally`` d'un générateur asynchrone abandonné ne court
qu'à sa collecte, dans une autre tâche planifiée par la boucle : hors du contexte de
facturation (``capture_llm_calls``) et après le retour de l'appelant. Chaque test pose
un flux factice dont le ``finally`` doit avoir couru **au retour** de la couche testée.
"""

from __future__ import annotations

import os
from contextlib import aclosing
from typing import Any, AsyncIterator, Dict, List
from unittest.mock import AsyncMock, MagicMock, Mock, patch

import pytest

from core.llm.openai.stream_parser import StreamChunk


def _delta(text: str, sequence: int) -> StreamChunk:
    """Delta de texte du fournisseur."""
    return StreamChunk(
        event_type="response.output_text.delta",
        data={"text": text, "type": "text"},
        sequence=sequence,
    )


class _Probe:
    """Flux factice : quelques deltas, puis attente ; ``closed`` passe à vrai dans son ``finally``."""

    def __init__(self, chunks: List[StreamChunk]) -> None:
        """Retient les deltas à rendre avant l'attente."""
        self.chunks = chunks
        self.started = False
        self.closed = False

    async def stream(self, *args: Any, **kwargs: Any) -> AsyncIterator[Any]:
        """Rend les deltas ; marque la fermeture quoi qu'il arrive."""
        try:
            for chunk in self.chunks:
                self.started = True
                yield chunk
            yield _delta("jamais lu", 99)
        finally:
            self.closed = True


@pytest.mark.asyncio
async def test_generate_streamed_closes_provider_stream_on_failure() -> None:
    """Un échec signalé en cours de flux referme le flux avant de remonter."""
    from services.generation_stream import GenerationStreamSink
    from services.unity_dialogue_generation_service import (
        ProviderFailureError,
        UnityDialogueGenerationService,
    )

    probe = _Probe(
        [
            _delta("Bon", 0),
            StreamChunk(event_type="response.failed", data={"error": "boom"}, sequence=1),
        ]
    )
    sink = Mock(spec=GenerationStreamSink)
    service = UnityDialogueGenerationService()

    with pytest.raises(ProviderFailureError):
        await service._generate_streamed(Mock(), probe.stream, sink, "prompt", None)

    assert probe.closed is True


@pytest.mark.asyncio
async def test_fallback_client_closes_inner_stream_when_consumer_leaves() -> None:
    """Fermer la chaîne de repli referme le flux du client qui répondait."""
    from core.llm.fallback_client import FallbackLLMClient

    probe = _Probe([_delta("a", 0), _delta("b", 1)])
    inner = Mock()
    inner.generate_variants_streaming = probe.stream
    client = FallbackLLMClient(
        model_ids=["m1", "m2"],
        create_client_fn=lambda *a, **k: inner,
        create_client_kwargs={},
        usage_service=None,
    )

    async with aclosing(client.generate_variants_streaming("prompt")) as items:
        async for _item in items:
            break

    assert probe.closed is True


@pytest.mark.asyncio
async def test_openai_client_closes_sdk_stream_when_consumer_leaves() -> None:
    """Fermer le flux du client OpenAI ferme le flux HTTP du SDK."""
    from core.llm.openai.client import OpenAIClient

    class _SdkStream:
        def __init__(self) -> None:
            self.closed = False

        def __aiter__(self) -> "_SdkStream":
            return self

        async def __anext__(self) -> Any:
            event = MagicMock()
            event.type = "response.output_text.delta"
            event.delta = "x"
            event.sequence_number = 1
            return event

        async def close(self) -> None:
            self.closed = True

    with patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}):
        client = OpenAIClient(api_key="test-key", config={"default_model": "gpt-5.6-terra"})
    sdk_stream = _SdkStream()
    with patch.object(client, "_make_api_call_streaming", new_callable=AsyncMock) as call:
        call.return_value = sdk_stream
        async with aclosing(client.generate_variants_streaming("prompt", k=1)) as items:
            async for _item in items:
                break

    assert sdk_stream.closed is True


@pytest.mark.asyncio
async def test_orchestrator_closes_provider_stream_when_cancelled() -> None:
    """Une génération annulée en cours de flux (page Générer) referme le flux du fournisseur."""
    from api.schemas.dialogue import ContextSelection, GenerateUnityDialogueRequest
    from services.unity_dialogue_orchestrator import UnityDialogueOrchestrator

    class _Built:
        prompt = "Test prompt"
        raw_prompt = "Test prompt"
        structured_prompt = None
        estimated_tokens = 100
        token_count = 100
        prompt_hash = "hash"

    services: Dict[str, Any] = {
        name: Mock()
        for name in (
            "dialogue_service",
            "prompt_engine",
            "skill_service",
            "trait_service",
            "config_service",
            "usage_service",
        )
    }
    context_builder = Mock()
    context_builder.get_characters_names.return_value = ["character_1"]
    context_builder.build_context_json.return_value = {"test": "context"}
    context_builder.serialize_context_to_text.return_value = "Context summary"
    services["dialogue_service"].context_builder = context_builder
    services["prompt_engine"].build_prompt = Mock(return_value=_Built())
    orchestrator = UnityDialogueOrchestrator(request_id="req", **services)

    probe = _Probe([_delta("a", 0), _delta("b", 1)])
    llm_client = Mock()
    llm_client.model_name = "gpt-5.6-terra"
    llm_client.max_tokens = 32000
    llm_client.reasoning_trace = None
    llm_client.warning = None
    llm_client.generate_variants_streaming = probe.stream

    request = GenerateUnityDialogueRequest(
        user_instructions="Test prompt",
        context_selections=ContextSelection(characters_full=["character_1"]),
        llm_model_identifier="gpt-5.6-terra",
    )
    with patch("services.unity_dialogue_orchestrator.LLMClientFactory") as factory:
        factory.create_client.return_value = llm_client
        events = [
            event
            async for event in orchestrator.generate_with_events(
                request, lambda: probe.started
            )
        ]

    assert any(e.type == "error" and e.data.get("code") == "cancelled" for e in events)
    assert probe.closed is True
