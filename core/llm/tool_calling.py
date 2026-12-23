"""Types d'un tour d'appels d'outils, communs aux clients LLM.

Un tour envoie toute la conversation (messages, items déjà rendus par le modèle, résultats
d'outils) et rend les items de sortie du modèle, à rejouer **tous** au tour suivant : un
``function_call`` rejoué sans son item ``reasoning`` est refusé (400) par l'API OpenAI.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List


class ToolCallingUnsupportedError(NotImplementedError):
    """Le client ne sait pas faire appeler des outils (client factice, autre fournisseur)."""


@dataclass(frozen=True)
class ToolTurnUsage:
    """Tokens d'un tour, tels que facturés (``total_tokens`` = entrée + sortie)."""

    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


class ToolTurnError(RuntimeError):
    """Réponse reçue mais inexploitable (échec, réponse tronquée) ; elle a été facturée.

    Attributes:
        usage: Tokens facturés pour cette réponse.
        output_limit_reached: La réponse a été coupée par ``max_output_tokens``.
    """

    def __init__(self, message: str, usage: ToolTurnUsage, *, output_limit_reached: bool = False) -> None:
        """Garde l'usage de la réponse pour le compteur de l'appelant."""
        super().__init__(message)
        self.usage = usage
        self.output_limit_reached = output_limit_reached


@dataclass(frozen=True)
class ToolCall:
    """Un appel d'outil demandé par le modèle (``arguments`` : JSON brut, non vérifié)."""

    call_id: str
    name: str
    arguments: str


@dataclass(frozen=True)
class ToolTurn:
    """Résultat d'un tour.

    Attributes:
        output_items: Items de sortie, à ajouter tels quels à l'entrée du tour suivant.
        tool_calls: Appels d'outils demandés, dans l'ordre du modèle.
        text: Texte libre éventuel (vide si le modèle n'a fait qu'appeler des outils).
        usage: Tokens du tour.
    """

    output_items: List[Dict[str, Any]] = field(default_factory=list)
    tool_calls: List[ToolCall] = field(default_factory=list)
    text: str = ""
    usage: ToolTurnUsage = field(default_factory=ToolTurnUsage)


def tool_output_item(call_id: str, output: str) -> Dict[str, Any]:
    """Item d'entrée qui rend au modèle le résultat de l'appel ``call_id``."""
    return {"type": "function_call_output", "call_id": call_id, "output": output}
