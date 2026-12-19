"""Notes d'intention d'une génération du graphe (story 20.23, option C de l'étude).

Un seul interrupteur, posé par le router autour de la génération (comme
:func:`services.llm_call_provenance.collect_node_provenance`) : :func:`intent_notes` ouvre
l'état de la requête, que les tâches filles partagent (copie superficielle du contexte).

- :func:`generation_response_model` choisit le schéma de sortie : celui d'aujourd'hui quand
  l'interrupteur est coupé (ou hors de toute requête), celui qui déclare ``intention`` avant
  ``node`` sinon.
- :func:`record_node_intention`, appelé là où l'on relie un nœud à son appel, range
  l'intention par ``node_id``. Elle n'entre jamais dans le nœud ni dans le document.
"""

from __future__ import annotations

import logging
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, Iterator, Optional, Type

from models.dialogue_structure.unity_dialogue_node import (
    UnityDialogueGenerationResponse,
    UnityDialogueGenerationWithIntentResponse,
)

logger = logging.getLogger(__name__)

INTENT_NOTES_DEFAULT_SETTING = "intent_notes_default"


@dataclass
class IntentNotesState:
    """État d'une requête : interrupteur et intentions rangées par nœud."""

    enabled: bool
    intentions: Dict[str, str] = field(default_factory=dict)


_state: ContextVar[Optional[IntentNotesState]] = ContextVar("generation_intent_notes", default=None)


@contextmanager
def intent_notes(enabled: bool) -> Iterator[Dict[str, str]]:
    """Ouvre l'interrupteur des notes d'intention pour la génération en cours.

    Args:
        enabled: ``True`` pour demander une intention à chaque appel de nœud.

    Yields:
        Table ``node_id → intention``, remplie par :func:`record_node_intention`
        (y compris depuis les tâches filles).
    """
    state = IntentNotesState(enabled=bool(enabled))
    token = _state.set(state)
    try:
        yield state.intentions
    finally:
        _state.reset(token)


def intent_notes_enabled() -> bool:
    """Vrai si la génération en cours demande une note d'intention."""
    state = _state.get()
    return state is not None and state.enabled


def generation_response_model() -> Type[UnityDialogueGenerationResponse]:
    """Schéma de sortie d'un nœud : avec intention seulement si l'interrupteur est ouvert."""
    if intent_notes_enabled():
        return UnityDialogueGenerationWithIntentResponse
    return UnityDialogueGenerationResponse


def intention_of(response: Any) -> Optional[str]:
    """Intention déclarée par une réponse de génération, sans blancs superflus, ou ``None``.

    Args:
        response: Réponse de génération (avec ou sans champ ``intention``).

    Returns:
        Le texte de l'intention, ``None`` si absent ou vide.
    """
    raw = getattr(response, "intention", None)
    if not isinstance(raw, str):
        return None
    text = raw.strip()
    return text or None


def record_node_intention(node_ids: Iterable[str], response: Any) -> None:
    """Range l'intention de ``response`` sous chaque nœud qu'elle a produit.

    No-op hors de :func:`intent_notes`, interrupteur coupé ou intention vide.

    Args:
        node_ids: Identifiants des nœuds produits par l'appel.
        response: Réponse de génération de cet appel.
    """
    state = _state.get()
    if state is None or not state.enabled:
        return
    intention = intention_of(response)
    if intention is None:
        return
    for node_id in node_ids:
        if node_id:
            state.intentions[str(node_id)] = intention
            logger.debug("Intention rangée pour le nœud %s (%d caractères)", node_id, len(intention))


def resolve_intent_notes(requested: Optional[bool], config_service: Any) -> bool:
    """Interrupteur effectif : la requête l'emporte, sinon le défaut serveur.

    Args:
        requested: ``intent_notes`` de la requête (``None`` = non précisé).
        config_service: Configuration LLM (``intent_notes_default`` de ``llm_config.json``).

    Returns:
        ``True`` si la génération doit demander une intention.
    """
    if requested is not None:
        return bool(requested)
    try:
        default = config_service.get_llm_setting(INTENT_NOTES_DEFAULT_SETTING, False)
    except AttributeError:
        logger.warning("Configuration sans get_llm_setting : notes d'intention coupées")
        return False
    return default is True
