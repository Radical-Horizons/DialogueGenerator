"""Événements du flux Responses d'OpenAI, ramenés à ceux que l'application lit."""

from dataclasses import dataclass
from enum import StrEnum
from typing import Any, AsyncGenerator, AsyncIterator, Dict, Optional


class StreamEventType(StrEnum):
    """Événements du flux Responses qui portent quelque chose pour l'application."""

    OUTPUT_TEXT_DELTA = "response.output_text.delta"
    FUNCTION_CALL_ARGUMENTS_DELTA = "response.function_call_arguments.delta"
    FUNCTION_CALL_ARGUMENTS_DONE = "response.function_call_arguments.done"
    REASONING_SUMMARY_TEXT_DELTA = "response.reasoning_summary_text.delta"
    REASONING_SUMMARY_TEXT_DONE = "response.reasoning_summary_text.done"
    RESPONSE_COMPLETED = "response.completed"
    RESPONSE_INCOMPLETE = "response.incomplete"
    RESPONSE_FAILED = "response.failed"
    ERROR = "error"


@dataclass(frozen=True)
class StreamChunk:
    """Un morceau du flux : son type d'événement et ses données."""

    event_type: str
    data: Dict[str, Any]


class OpenAIStreamParser:
    """Lit un flux Responses ; une instance par appel."""

    def __init__(self) -> None:
        self.received_text = ""
        """Tout ce que le modèle a écrit, raisonnement compris : sert à estimer un appel coupé."""
        self._arguments: Dict[str, str] = {}

    async def parse_stream(self, stream: AsyncIterator[Any]) -> AsyncGenerator[StreamChunk, None]:
        """Rend les morceaux utiles du flux, dans l'ordre ; les autres événements sont ignorés.

        Args:
            stream: Flux du SDK (``client.responses.create(stream=True)``).
        """
        async for event in stream:
            event_type = getattr(event, "type", None) or ""
            if event_type.endswith(".delta"):
                self.received_text += event.delta or ""
            if event_type == StreamEventType.ERROR:
                # Erreur du service hors réponse : ``code`` et ``message`` sont sur l'événement.
                yield StreamChunk(StreamEventType.RESPONSE_FAILED, {"error": event, "response": None})
                continue
            data = self._read(event_type, event)
            if data is not None:
                yield StreamChunk(event_type, data)

    def _read(self, event_type: str, event: Any) -> Optional[Dict[str, Any]]:
        """Données d'un événement, ``None`` s'il n'apporte rien à l'application."""
        match event_type:
            case StreamEventType.OUTPUT_TEXT_DELTA:
                return {"text": event.delta}
            case StreamEventType.FUNCTION_CALL_ARGUMENTS_DELTA:
                self._arguments[event.item_id] = self._arguments.get(event.item_id, "") + event.delta
                return {"item_id": event.item_id, "delta": event.delta}
            case StreamEventType.FUNCTION_CALL_ARGUMENTS_DONE:
                return {
                    "item_id": event.item_id,
                    "arguments": event.arguments or self._arguments.get(event.item_id, ""),
                }
            case StreamEventType.REASONING_SUMMARY_TEXT_DELTA:
                return {"item_id": event.item_id, "delta": event.delta}
            case StreamEventType.REASONING_SUMMARY_TEXT_DONE:
                return {"item_id": event.item_id}
            case StreamEventType.RESPONSE_COMPLETED | StreamEventType.RESPONSE_INCOMPLETE:
                return {"response": event.response}
            case StreamEventType.RESPONSE_FAILED:
                # La raison et l'usage sont dans ``response`` : l'événement n'a pas d'``error``.
                return {"error": event.response.error, "response": event.response}
        return None
