"""Ce qu'un client LLM rend quand le modèle a répondu : une réponse, ou ce qui la rend inutilisable.

Une réponse inutilisable est rendue à la place de la variante, jamais levée : les autres variantes
de la demande sont payées, et le client l'a déjà inscrite à l'usage. Une absence de réponse est une
``LLMProviderError`` (``core/llm/errors.py``).
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Dict, Sequence, Type, Union

from pydantic import BaseModel, ValidationError

from models.dialogue_structure.unity_dialogue_node import is_unity_generation_model


@dataclass(frozen=True)
class CallUsage:
    """Tokens d'un appel, tels que facturés (``total_tokens`` = entrée + sortie)."""

    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


class UnusableReason(str, Enum):
    """Pourquoi une réponse facturée ne sert à rien."""

    OUTPUT_LIMIT = "output_limit"
    """Coupée par la longueur maximale."""

    INTERRUPTED = "interrupted"
    """Arrêtée par le fournisseur avant la fin (filtre de contenu, erreur)."""

    REFUSED = "refused"
    """Le modèle refuse de répondre."""

    INVALID = "invalid"
    """Structurée, mais hors schéma."""

    UNSTRUCTURED = "unstructured"
    """Texte ou autre outil à la place de la réponse structurée demandée."""

    EMPTY = "empty"
    """Sans contenu."""


@dataclass(frozen=True)
class UnusableAnswer:
    """Réponse facturée mais inutilisable, déjà inscrite à l'usage par le client.

    Attributes:
        reason: Ce qui la rend inutilisable.
        detail: Précision technique, pour les journaux et le suivi d'usage : jamais montrée à l'auteur.
        usage: Tokens facturés, zéro si le fournisseur ne les a pas donnés.
    """

    reason: UnusableReason
    detail: str
    usage: CallUsage = field(default_factory=CallUsage)

    def __str__(self) -> str:
        """Raison et précision, pour les journaux et le suivi d'usage."""
        return f"{self.reason.value} : {self.detail}"


Answer = Union[str, BaseModel, Dict[str, Any], UnusableAnswer]
"""Réponse d'une variante ; ``dict`` : repli du client factice quand ses données ne suivent pas le schéma."""


def has_usable_answer(answers: Sequence[Answer]) -> bool:
    """Au moins une variante payée sert encore : une erreur sur la suivante ne doit pas la perdre."""
    return any(not isinstance(answer, UnusableAnswer) for answer in answers)


def read_structured_answer(
    arguments: Union[str, Dict[str, Any]], response_model: Type[BaseModel]
) -> Union[BaseModel, UnusableAnswer]:
    """Valide les arguments de l'outil que le modèle a dû appeler.

    Args:
        arguments: JSON rendu par le modèle, ou déjà décodé par le SDK.
        response_model: Schéma demandé.

    Returns:
        L'instance validée, ou une réponse ``INVALID`` sans son usage (l'appelant le connaît).
    """
    try:
        payload = json.loads(arguments) if isinstance(arguments, str) else arguments
        try:
            return response_model.model_validate(payload)
        except ValidationError:
            if not (is_unity_generation_model(response_model) and _unwrap_consequences(payload)):
                raise
            return response_model.model_validate(payload)
    except ValueError as exc:
        # ``ValidationError`` et ``JSONDecodeError`` en héritent.
        return UnusableAnswer(UnusableReason.INVALID, f"Réponse hors schéma : {exc}")


def _unwrap_consequences(payload: Any) -> bool:
    """Remplace ``node.consequences`` rendu en liste par son premier objet ; faux s'il n'y a rien à changer.

    Vu chez Mistral et chez OpenAI malgré le schéma : jeter la réponse la ferait payer deux fois.
    """
    node = payload.get("node") if isinstance(payload, dict) else None
    if not isinstance(node, dict):
        return False
    consequences = node.get("consequences")
    if not isinstance(consequences, list) or not consequences:
        return False
    node["consequences"] = consequences[0]
    return True
