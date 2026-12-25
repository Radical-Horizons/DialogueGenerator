"""Type d'action d'un appel au modèle : seul endroit qui nomme les types.

La route qui lance l'appel pose son type par :func:`usage_action` ; le suivi d'usage le lit à
l'inscription. Une ``ContextVar`` couvre tout ce que la route déclenche : appels parallèles,
modèles de repli, ligne inscrite après un arrêt. Un appel dont la route n'a rien posé, ou inscrit
avant ce champ, tire son type de son ``endpoint`` quand celui-ci le dit.
"""
from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar
from typing import Final, Iterator, Literal, Mapping, Optional

from models.llm_usage import (
    AI_CONVERSATION_ENDPOINT,
    OPENING_ENDPOINT,
    QUALITY_ENDPOINT,
    REWRITE_SPAN_ENDPOINT,
    SCENE_REVIEW_ENDPOINT,
    SELECT_CONTEXT_ENDPOINT,
    TEMPLATE_TEST_ENDPOINT,
)
from services.repositories.llm_usage_repository import LLMUsageCostLine

UsageAction = Literal[
    "continuation",
    "variant",
    "lot",
    "regeneration",
    "opening",
    "rewrite",
    "scene_review",
    "context_search",
    "discussion",
    "quality",
    "template_test",
]

USAGE_ACTION_LABELS: Final[Mapping[str, str]] = {
    "continuation": "Suite",
    "variant": "Variante",
    "lot": "Lot",
    "regeneration": "Régénération",
    "opening": "Première réplique",
    "rewrite": "Réécriture",
    "scene_review": "Relecture de la scène",
    "context_search": "Recherche de fiches",
    "discussion": "Discussion",
    "quality": "Évaluation de qualité",
    "template_test": "Essai de template",
}

UNKNOWN_LABEL: Final = "Autre"
"""Type ou compte non enregistré."""

_ACTION_BY_ENDPOINT: Final[Mapping[str, UsageAction]] = {
    OPENING_ENDPOINT: "opening",
    REWRITE_SPAN_ENDPOINT: "rewrite",
    SCENE_REVIEW_ENDPOINT: "scene_review",
    SELECT_CONTEXT_ENDPOINT: "context_search",
    AI_CONVERSATION_ENDPOINT: "discussion",
    QUALITY_ENDPOINT: "quality",
    TEMPLATE_TEST_ENDPOINT: "template_test",
}

_current_action: ContextVar[Optional[UsageAction]] = ContextVar("llm_usage_action", default=None)


@contextmanager
def usage_action(action: UsageAction) -> Iterator[None]:
    """Donne leur type aux appels au modèle faits dans ce contexte.

    Args:
        action: Type d'action de la route.
    """
    token = _current_action.set(action)
    try:
        yield
    finally:
        _current_action.reset(token)


def action_for_new_call(endpoint: str) -> Optional[str]:
    """Type à inscrire : celui de la route, sinon celui que dit l'endpoint."""
    return _current_action.get() or _ACTION_BY_ENDPOINT.get(endpoint)


def action_of(record: LLMUsageCostLine) -> Optional[str]:
    """Type d'un appel inscrit, déduit de l'endpoint s'il n'en porte pas ; ``None`` s'il est inconnu."""
    if record.action in USAGE_ACTION_LABELS:
        return record.action
    return _ACTION_BY_ENDPOINT.get(record.endpoint)


def action_label(action: Optional[str]) -> str:
    """Libellé affiché d'un type d'action."""
    return USAGE_ACTION_LABELS.get(action or "", UNKNOWN_LABEL)
