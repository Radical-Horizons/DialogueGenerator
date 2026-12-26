"""Un flux du fournisseur quitté avant sa fin est refermé dans la tâche qui le lisait.

Sans fermeture explicite, le ``finally`` d'un générateur asynchrone abandonné ne court
qu'à sa collecte, dans une autre tâche planifiée par la boucle : hors du contexte de
facturation (``capture_llm_calls``) et après le retour de l'appelant. Chaque test pose
un flux factice dont le ``finally`` doit avoir couru **au retour** de la couche testée.
"""

from __future__ import annotations

import asyncio
import os
from contextlib import aclosing
from typing import Any, AsyncIterator, List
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
    """Un échec en cours de lecture referme le flux avant de remonter."""
    from services.generation_stream import GenerationStreamSink
    from services.unity_dialogue_generation_service import UnityDialogueGenerationService

    probe = _Probe([_delta("Bon", 0)])
    sink = Mock(spec=GenerationStreamSink)
    sink.feed.side_effect = RuntimeError("boom")
    service = UnityDialogueGenerationService()

    with pytest.raises(RuntimeError, match="boom"):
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
async def test_interrupted_opening_closes_provider_stream() -> None:
    """Une ouverture interrompue en cours de flux referme celui du fournisseur."""
    from api.schemas.dialogue import ContextSelection, GenerateUnityDialogueRequest
    from services.generation_stream import GenerationStreamSink, stream_generation_to
    from services.graph_node_orchestrator import GraphNodeOrchestrator

    streaming = asyncio.Event()
    closed: List[bool] = []

    async def provider_stream(**_: Any) -> AsyncIterator[Any]:
        try:
            yield _delta("a", 0)
            streaming.set()
            await asyncio.Event().wait()
        finally:
            closed.append(True)

    factory = Mock()
    factory.build_opening.return_value.raw_prompt = "prompt"
    request = GenerateUnityDialogueRequest(
        user_instructions="Ouverture",
        context_selections=ContextSelection(characters_full=["character_1"]),
        llm_model_identifier="gpt-5.6-terra",
    )
    with stream_generation_to(GenerationStreamSink(model_name="gpt-5.6-terra")):
        task = asyncio.create_task(
            GraphNodeOrchestrator(prompt_context_factory=factory).generate_opening(
                request, Mock(generate_variants_streaming=provider_stream)
            )
        )
    await asyncio.wait_for(streaming.wait(), 5)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    assert closed == [True]
