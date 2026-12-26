"""Lecture du flux Responses, avec les événements du SDK OpenAI."""

from types import SimpleNamespace
from typing import Any, AsyncIterator

import pytest
from openai.types.responses import (
    ResponseErrorEvent,
    ResponseFunctionCallArgumentsDeltaEvent,
    ResponseFunctionCallArgumentsDoneEvent,
    ResponseReasoningSummaryPartAddedEvent,
    ResponseReasoningSummaryTextDeltaEvent,
    ResponseReasoningSummaryTextDoneEvent,
    ResponseReasoningTextDeltaEvent,
    ResponseTextDeltaEvent,
)
from openai.types.responses.response_reasoning_summary_part_added_event import Part

from core.llm.openai.stream_parser import OpenAIStreamParser, StreamChunk


async def _read(parser: OpenAIStreamParser, *events: Any) -> list[StreamChunk]:
    async def stream() -> AsyncIterator[Any]:
        for event in events:
            yield event

    return [chunk async for chunk in parser.parse_stream(stream())]


def _text(delta: str) -> ResponseTextDeltaEvent:
    return ResponseTextDeltaEvent(
        type="response.output_text.delta",
        item_id="msg",
        output_index=0,
        content_index=0,
        delta=delta,
        logprobs=[],
        sequence_number=1,
    )


def _arguments(delta: str) -> ResponseFunctionCallArgumentsDeltaEvent:
    return ResponseFunctionCallArgumentsDeltaEvent(
        type="response.function_call_arguments.delta",
        item_id="call",
        output_index=0,
        delta=delta,
        sequence_number=1,
    )


def _summary(delta: str) -> ResponseReasoningSummaryTextDeltaEvent:
    return ResponseReasoningSummaryTextDeltaEvent(
        type="response.reasoning_summary_text.delta",
        item_id="rs",
        output_index=0,
        summary_index=0,
        delta=delta,
        sequence_number=1,
    )


def _arguments_done(arguments: str) -> ResponseFunctionCallArgumentsDoneEvent:
    return ResponseFunctionCallArgumentsDoneEvent(
        type="response.function_call_arguments.done",
        item_id="call",
        name="generate_interaction",
        output_index=0,
        arguments=arguments,
        sequence_number=9,
    )


@pytest.mark.asyncio
async def test_text_arrives_piece_by_piece() -> None:
    """Chaque morceau de texte est rendu tel qu'il arrive."""
    chunks = await _read(OpenAIStreamParser(), _text("Bon"), _text("jour"))
    assert chunks == [
        StreamChunk("response.output_text.delta", {"text": "Bon"}),
        StreamChunk("response.output_text.delta", {"text": "jour"}),
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize("repeated", ['{"line": "Test"}', ""], ids=["répétés", "absents"])
async def test_structured_answer_ends_with_its_whole_arguments(repeated: str) -> None:
    """Le client lit la réponse sur l'événement de fin, même quand il ne la répète pas."""
    chunks = await _read(
        OpenAIStreamParser(), _arguments('{"line": '), _arguments('"Test"}'), _arguments_done(repeated)
    )
    assert [chunk.data.get("delta") for chunk in chunks[:2]] == ['{"line": ', '"Test"}']
    assert chunks[2].data == {"item_id": "call", "arguments": '{"line": "Test"}'}


@pytest.mark.asyncio
async def test_reasoning_summary_is_streamed_part_by_part() -> None:
    """Le résumé de réflexion passe ; l'annonce d'une partie n'apporte rien et n'est pas une erreur."""
    chunks = await _read(
        OpenAIStreamParser(),
        ResponseReasoningSummaryPartAddedEvent(
            type="response.reasoning_summary_part.added",
            item_id="rs",
            output_index=0,
            summary_index=0,
            part=Part(text="", type="summary_text"),
            sequence_number=0,
        ),
        _summary("Je cherche"),
        ResponseReasoningSummaryTextDoneEvent(
            type="response.reasoning_summary_text.done",
            item_id="rs",
            output_index=0,
            summary_index=0,
            text="Je cherche",
            sequence_number=2,
        ),
    )
    assert [chunk.event_type for chunk in chunks] == [
        "response.reasoning_summary_text.delta",
        "response.reasoning_summary_text.done",
    ]
    assert chunks[0].data["delta"] == "Je cherche"


@pytest.mark.asyncio
async def test_received_text_keeps_everything_the_model_wrote() -> None:
    """Un appel coupé s'estime sur tout ce qui a été reçu, raisonnement non diffusé compris."""
    parser = OpenAIStreamParser()
    hidden = ResponseReasoningTextDeltaEvent(
        type="response.reasoning_text.delta",
        item_id="rs",
        output_index=0,
        content_index=0,
        delta="brut ",
        sequence_number=1,
    )
    chunks = await _read(parser, _summary("résumé "), hidden, _arguments("{}"))
    assert parser.received_text == "résumé brut {}"
    assert len(chunks) == 2


@pytest.mark.asyncio
@pytest.mark.parametrize("event_type", ["response.completed", "response.incomplete"])
async def test_final_response_is_handed_over(event_type: str) -> None:
    """La réponse finale, coupée ou non, porte l'usage facturé."""
    response = object()
    chunks = await _read(OpenAIStreamParser(), SimpleNamespace(type=event_type, response=response))
    assert chunks == [StreamChunk(event_type, {"response": response})]


@pytest.mark.asyncio
async def test_failure_reason_comes_from_the_response() -> None:
    """La raison d'un échec et son usage sont dans ``response``, pas sur l'événement."""
    response = SimpleNamespace(error="panne")
    chunks = await _read(OpenAIStreamParser(), SimpleNamespace(type="response.failed", response=response))
    assert chunks == [StreamChunk("response.failed", {"error": "panne", "response": response})]


@pytest.mark.asyncio
async def test_service_error_outside_a_response_is_a_failure() -> None:
    """Une erreur du service avant toute réponse se lit comme un échec sans usage."""
    event = ResponseErrorEvent(
        type="error", code="server_error", message="panne", param=None, sequence_number=1
    )
    chunks = await _read(OpenAIStreamParser(), event)
    assert chunks == [StreamChunk("response.failed", {"error": event, "response": None})]


@pytest.mark.asyncio
async def test_other_events_are_ignored() -> None:
    """Un événement inconnu ou sans type ne rend rien."""
    assert await _read(OpenAIStreamParser(), SimpleNamespace(type="response.created"), SimpleNamespace()) == []
