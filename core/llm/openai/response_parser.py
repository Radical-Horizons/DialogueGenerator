"""Lecture d'une réponse finale de la Responses API."""
from __future__ import annotations

from typing import Any, List, Optional, Type

from pydantic import BaseModel

from core.llm.answers import Answer, UnusableAnswer, UnusableReason, read_structured_answer
from core.llm.tracking_format import STRUCTURED_TOOL_NAME


class OpenAIResponseParser:
    """Tire d'une réponse son texte ou sa réponse structurée, ou dit ce qui la rend inutilisable."""

    @staticmethod
    def parse_response(response: Any, response_model: Optional[Type[BaseModel]]) -> Answer:
        """Lit une réponse terminée ou coupée.

        Args:
            response: Réponse de l'API.
            response_model: Schéma demandé, ``None`` pour un texte libre.

        Returns:
            L'instance validée, le texte, ou une réponse inutilisable sans son usage (l'appelant le connaît).
        """
        # Coupée, raisonnement compris : son texte ne doit pas passer pour une réponse entière.
        if response.status == "incomplete":
            return OpenAIResponseParser.cut_off_answer(response)
        if response_model:
            return OpenAIResponseParser.read_structured(response.output, response_model)
        return OpenAIResponseParser.read_text(response.output)

    @staticmethod
    def cut_off_answer(response: Any) -> UnusableAnswer:
        """Réponse ``incomplete`` : longueur maximale atteinte, ou arrêt par le filtre de contenu."""
        reason = getattr(getattr(response, "incomplete_details", None), "reason", None)
        return UnusableAnswer(
            UnusableReason.OUTPUT_LIMIT if reason == "max_output_tokens" else UnusableReason.INTERRUPTED,
            f"Réponse coupée par l'API ({reason or 'sans raison donnée'})",
        )

    @staticmethod
    def read_structured(output_items: List[Any], response_model: Type[BaseModel]) -> Answer:
        """Valide les arguments de l'outil imposé ; sans lui, dit ce que le modèle a rendu à la place."""
        calls = [item for item in output_items if item.type == "function_call"]
        for call in calls:
            if call.name == STRUCTURED_TOOL_NAME:
                return read_structured_answer(call.arguments, response_model)
        if calls:
            return UnusableAnswer(UnusableReason.UNSTRUCTURED, f"Outil inattendu : {calls[0].name}")
        text = OpenAIResponseParser.read_text(output_items)
        if isinstance(text, UnusableAnswer):
            return text
        return UnusableAnswer(UnusableReason.UNSTRUCTURED, f"Texte à la place de l'outil : {str(text)[:500]}")

    @staticmethod
    def read_text(output_items: List[Any]) -> Answer:
        """Joint les parties ``output_text`` des messages, comme ``Response.output_text`` du SDK."""
        parts = [part for item in output_items if item.type == "message" for part in item.content]
        text = "".join(part.text for part in parts if part.type == "output_text").strip()
        if text:
            return text
        refusals = [part.refusal for part in parts if part.type == "refusal"]
        if refusals:
            return UnusableAnswer(UnusableReason.REFUSED, refusals[0])
        return UnusableAnswer(UnusableReason.EMPTY, "Ni texte ni appel d'outil")
