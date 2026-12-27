"""Vues d'une conversation avec l'IA : ce que l'API en montre, calculé à la lecture.

Rien n'est stocké ici : la réplique et l'intention générées se relisent dans l'instantané de la
génération, les sources citées dans le texte de la réponse. Une conversation ouverte avant l'ajout
d'un de ces champs le montre donc aussi.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any, Dict, List, Mapping, Optional

from services.ai_conversation_subjects import split_cited_sources
from services.repositories.sqlite.ai_conversations_repository import (
    AIConversationMessageEntry,
)


@dataclass(frozen=True)
class AIConversationMessageView:
    """Message d'une conversation, prêt pour l'API."""

    id: str
    position: int
    role: str
    content: str
    reasoning_summary: Optional[str]
    llm_call_id: Optional[str]
    model_name: Optional[str]
    cost_usd: Optional[float]
    created_at: str
    # Sources citées par une réponse (sujets « Demander », story 20.22) : calculées à la
    # lecture depuis la graine, jamais stockées ; la ligne « SOURCES : … » est alors retirée.
    sources: List[Dict[str, Any]] = field(default_factory=list)


@dataclass(frozen=True)
class AIConversationSummary:
    """Conversation sans ses messages (listes)."""

    id: str
    subject_kind: str
    subject: Dict[str, Any]
    title: str
    model_name: str
    message_count: int
    created_at: str
    updated_at: str


@dataclass(frozen=True)
class AIConversationView:
    """Conversation complète : instantané de génération et messages."""

    id: str
    subject_kind: str
    subject: Dict[str, Any]
    title: str
    model_name: str
    generation: Dict[str, Any]
    created_at: str
    updated_at: str
    messages: List[AIConversationMessageView]
    max_messages: int


@dataclass(frozen=True)
class TurnEstimate:
    """Coût estimé d'un tour, avant tout appel (même calcul que le contrôle budget)."""

    model_name: str
    prompt_tokens: int
    completion_tokens: int
    estimated_cost_usd: float


@dataclass(frozen=True)
class AIConversationPreview:
    """Ce qu'une conversation reprendrait, sans rien créer ni appeler : trace et coût du premier tour."""

    generation: Dict[str, Any]
    estimate: TurnEstimate
    max_messages: int


@dataclass(frozen=True)
class AIConversationExchange:
    """Question posée et réponse obtenue lors d'un tour."""

    user_message: AIConversationMessageView
    assistant_message: AIConversationMessageView


def generated_line(output_text: Optional[str]) -> Optional[str]:
    """Réplique écrite par la génération : ``node.line`` des arguments ``{title, node}``.

    Lue à chaque lecture de l'instantané, donc valable aussi pour les conversations ouvertes
    avant que la route ne la renvoie.

    Args:
        output_text: Sortie exacte de la génération (JSON des arguments de l'appel de fonction).

    Returns:
        Le texte brut de la réplique, ou ``None`` si la sortie n'en porte pas.
    """
    if not output_text:
        return None
    try:
        payload = json.loads(output_text)
    except (json.JSONDecodeError, TypeError):
        return None
    if not isinstance(payload, dict):
        return None
    node = payload.get("node")
    line = node.get("line") if isinstance(node, dict) else payload.get("line")
    return line if isinstance(line, str) else None


def generated_intention(output_text: Optional[str]) -> Optional[str]:
    """Intention déclarée à la génération : ``intention`` des arguments (story 20.23).

    Lue dans la sortie exacte de l'appel, à chaque lecture : une conversation ouverte avant
    la route la montre aussi. Une génération sans intention (interrupteur coupé, ancienne
    génération) n'en a pas.

    Args:
        output_text: Sortie exacte de la génération (JSON des arguments de l'appel de fonction).

    Returns:
        Le texte de l'intention, ou ``None`` si la sortie n'en porte pas (ou une vide).
    """
    if not output_text:
        return None
    try:
        payload = json.loads(output_text)
    except (json.JSONDecodeError, TypeError):
        return None
    if not isinstance(payload, dict):
        return None
    intention = payload.get("intention")
    if not isinstance(intention, str) or not intention.strip():
        return None
    return intention.strip()


def with_output_line(generation: Mapping[str, Any]) -> Dict[str, Any]:
    """Instantané complété de la réplique (``output_line``) et de l'intention générées."""
    view = dict(generation)
    view["output_line"] = generated_line(view.get("output_text"))
    view["intention"] = generated_intention(view.get("output_text"))
    return view


def seed_sources(seed: Mapping[str, Any]) -> Optional[List[Dict[str, Any]]]:
    """Sources numérotées d'une graine (``generation.sources``), ``None`` si le sujet n'en a pas."""
    generation = seed.get("generation")
    sources = generation.get("sources") if isinstance(generation, Mapping) else None
    return [s for s in sources if isinstance(s, dict)] if isinstance(sources, list) else None


def message_view(
    entry: AIConversationMessageEntry,
    known_sources: Optional[List[Dict[str, Any]]] = None,
) -> AIConversationMessageView:
    """Mappe une ligne persistée vers sa vue.

    Avec ``known_sources`` (sujet à sources), une réponse perd sa ligne ``SOURCES : …`` et
    porte les sources citées connues de la graine. Le texte stocké reste complet : le modèle
    relit sa convention dans l'historique.
    """
    content = entry.content
    sources: List[Dict[str, Any]] = []
    if known_sources is not None and entry.role == "assistant":
        content, sources = split_cited_sources(entry.content, known_sources)
    return AIConversationMessageView(
        id=entry.id,
        position=entry.position,
        role=entry.role,
        content=content,
        reasoning_summary=entry.reasoning_summary,
        llm_call_id=entry.llm_call_id,
        model_name=entry.model_name,
        cost_usd=entry.cost_usd,
        created_at=entry.created_at,
        sources=sources,
    )
