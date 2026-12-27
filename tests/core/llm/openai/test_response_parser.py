"""Lecture d'une réponse finale de la Responses API, dans la forme du SDK."""

from __future__ import annotations

from typing import Any, List

import pytest
from openai.types.responses import (
    Response,
    ResponseFunctionToolCall,
    ResponseOutputMessage,
    ResponseOutputRefusal,
    ResponseOutputText,
    ResponseReasoningItem,
)
from openai.types.responses.response import IncompleteDetails
from openai.types.responses.response_reasoning_item import Summary
from pydantic import BaseModel

from core.llm.answers import UnusableAnswer, UnusableReason
from core.llm.openai.response_parser import OpenAIResponseParser
from models.dialogue_structure.unity_dialogue_node import UnityDialogueGenerationResponse


class Line(BaseModel):
    """Schéma demandé au modèle."""

    title: str
    content: str


def _message(*parts: Any) -> ResponseOutputMessage:
    """Message d'assistant fait de ces parties (texte ou refus)."""
    content = [
        ResponseOutputText(type="output_text", text=part, annotations=[]) if isinstance(part, str) else part
        for part in parts
    ]
    return ResponseOutputMessage(id="msg", type="message", role="assistant", status="completed", content=content)


def _call(arguments: str, name: str = "generate_interaction") -> ResponseFunctionToolCall:
    """Appel d'outil rendu par le modèle."""
    return ResponseFunctionToolCall(type="function_call", id="fc", call_id="c", name=name, arguments=arguments)


def _response(*items: Any) -> Response:
    """Réponse terminée : un raisonnement, puis ces éléments."""
    output: List[Any] = [
        ResponseReasoningItem(
            id="rs", type="reasoning", summary=[Summary(type="summary_text", text="Je réfléchis.")]
        ),
        *items,
    ]
    return Response(
        id="resp",
        created_at=0.0,
        model="gpt-6.2-sol",
        object="response",
        status="completed",
        parallel_tool_calls=True,
        tool_choice="auto",
        tools=[],
        output=output,
    )


def test_structured_answer_is_validated() -> None:
    """Arguments de l'outil imposé : l'instance du schéma."""
    answer = OpenAIResponseParser.parse_response(_response(_call('{"title": "T", "content": "C"}')), Line)

    assert answer == Line(title="T", content="C")


def test_free_text_joins_message_parts() -> None:
    """Texte libre : les parties des messages jointes, comme ``Response.output_text``."""
    response = _response(_message("Bonjour ", "voyageur."), _message(" Suite."))

    answer = OpenAIResponseParser.parse_response(response, None)

    assert answer == response.output_text.strip() == "Bonjour voyageur. Suite."


def test_consequences_given_as_a_list_are_accepted() -> None:
    """``node.consequences`` en liste malgré le schéma : son premier objet est gardé, la réponse aussi."""
    arguments = (
        '{"title": "T", "node": {"line": "Bonjour.", '
        '"consequences": [{"flag": "VU"}, {"flag": "ENTENDU"}]}}'
    )

    answer = OpenAIResponseParser.parse_response(_response(_call(arguments)), UnityDialogueGenerationResponse)

    assert isinstance(answer, UnityDialogueGenerationResponse)
    assert answer.node.consequences.flag == "VU"


@pytest.mark.parametrize(
    ("items", "model", "reason", "detail"),
    [
        ([_call('{"title": "T"}')], Line, UnusableReason.INVALID, "content"),
        ([_call('{"title": "T", "cont')], Line, UnusableReason.INVALID, "hors schéma"),
        ([_call("{}", name="autre")], Line, UnusableReason.UNSTRUCTURED, "autre"),
        ([_message("Voici la réplique.")], Line, UnusableReason.UNSTRUCTURED, "Voici la réplique."),
        ([], Line, UnusableReason.EMPTY, ""),
        ([], None, UnusableReason.EMPTY, ""),
        (
            [_message(ResponseOutputRefusal(type="refusal", refusal="Je ne peux pas aider."))],
            None,
            UnusableReason.REFUSED,
            "Je ne peux pas aider.",
        ),
        (
            [_message(ResponseOutputRefusal(type="refusal", refusal="Je ne peux pas aider."))],
            Line,
            UnusableReason.REFUSED,
            "Je ne peux pas aider.",
        ),
    ],
    ids=["champ absent", "JSON coupé", "autre outil", "texte", "rien", "rien en texte", "refus", "refus structuré"],
)
def test_unusable_answer_says_why(items: List[Any], model: Any, reason: UnusableReason, detail: str) -> None:
    """Une réponse inutilisable porte sa raison, jamais un texte qui passerait pour une réponse."""
    answer = OpenAIResponseParser.parse_response(_response(*items), model)

    assert isinstance(answer, UnusableAnswer)
    assert answer.reason is reason
    assert detail in answer.detail


@pytest.mark.parametrize(
    ("cause", "reason"),
    [("max_output_tokens", UnusableReason.OUTPUT_LIMIT), ("content_filter", UnusableReason.INTERRUPTED)],
)
def test_cut_off_text_is_not_an_answer(cause: Any, reason: UnusableReason) -> None:
    """``status: incomplete`` : le texte coupé n'est pas rendu, sa cause est distinguée."""
    response = _response(_message("Début de réponse coup"))
    response.status = "incomplete"
    response.incomplete_details = IncompleteDetails(reason=cause)

    answer = OpenAIResponseParser.parse_response(response, None)

    assert isinstance(answer, UnusableAnswer)
    assert answer.reason is reason
