"""Réplique qu'un appel a écrite : encore dans sa scène, absente, ou nommée sans pouvoir s'ouvrir."""
from __future__ import annotations

import logging
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Literal, Mapping, Optional, Sequence, Tuple, Union

from models.llm_usage import NOT_NODE_GENERATION_ENDPOINTS
from services.document_id_validation import validate_document_id
from services.document_persistence_service import DocumentPersistenceService
from services.scene_files import DialogueNotFoundError
from services.llm_usage_stats import aware
from services.repositories.llm_usage_repository import LLMUsageCostLine, is_unkept_option
from services.unity_dialogue_search_fields import extract_document_title, extract_explicit_title

logger = logging.getLogger(__name__)

_EXCERPT_LENGTH = 50


@dataclass(frozen=True)
class UsageReply:
    """Réplique d'un appel ; identifiants seulement si le lecteur peut l'ouvrir, titres dans tous les cas."""

    state: Literal["present", "missing", "forbidden"]
    dialogue_id: Optional[str] = None
    node_id: Optional[str] = None
    scene_title: Optional[str] = None
    node_title: Optional[str] = None


@dataclass(frozen=True)
class ReplyTitles:
    """Titres écrits par l'auteur, les mêmes pour tout lecteur : ni extrait de texte, ni identifiant."""

    scene: Optional[str] = None
    reply: Optional[str] = None


@dataclass(frozen=True)
class _Scene:
    """Scène présente : ses titres, ses répliques, et si le lecteur peut l'ouvrir."""

    title: Optional[str]
    """Titre écrit par l'auteur, ``None`` sans titre."""
    label: str
    """Titre, sinon début du texte ou identifiant : le nom montré dans l'historique."""
    nodes: Mapping[str, Mapping[str, Any]]
    readable: bool


_SceneState = Union[_Scene, Literal["missing"]]


class UsageReplyResolver:
    """Dit, pour un lecteur, où est la réplique de chaque appel. Une scène n'est lue qu'une fois."""

    def __init__(
        self,
        persistence_service: DocumentPersistenceService,
        base_dir: Optional[Path],
        journal_base_dir: Optional[Path],
        current_user: Mapping[str, object],
        kept_options: Sequence[LLMUsageCostLine],
    ) -> None:
        """Prépare la résolution.

        Args:
            persistence_service: Lecture des scènes, droits compris.
            base_dir: Dossier des scènes ; ``None`` s'il n'est pas configuré.
            journal_base_dir: Dossier des journaux d'édition ; ``None`` s'il n'est pas configuré.
            current_user: Lecteur de l'écran.
            kept_options: Appels dont l'option a été gardée, quelle que soit la période affichée.
        """
        self._persistence = persistence_service
        self._base_dir = base_dir
        self._journal_base_dir = journal_base_dir
        self._user = current_user
        self._scenes: Dict[str, _SceneState] = {}
        self._pending: Dict[str, Mapping[str, str]] = {}
        self._kept: Dict[Tuple[str, str], List[datetime]] = defaultdict(list)
        for record in kept_options:
            if record.dialogue_id and record.node_id:
                self._kept[self._reply_key(record.dialogue_id, record.node_id)].append(aware(record.timestamp))

    def resolve(self, record: LLMUsageCostLine) -> Optional[UsageReply]:
        """Réplique d'un appel, ``None`` s'il n'en a écrit aucune (bloquant)."""
        if not record.dialogue_id or not record.node_id:
            return None
        dialogue_id = record.dialogue_id.removesuffix(".json")
        scene = self._scene(dialogue_id)
        if isinstance(scene, str):
            return UsageReply(state=scene)
        node_id = self._written_reply(record, dialogue_id, scene)
        if node_id is None:
            return UsageReply(state="missing")
        node = scene.nodes[node_id]
        if not scene.readable:
            return UsageReply(state="forbidden", scene_title=scene.title, node_title=_node_title(node))
        return UsageReply(
            state="present",
            dialogue_id=dialogue_id,
            node_id=node_id,
            scene_title=scene.label,
            node_title=_node_title(node) or _node_excerpt(node) or node_id,
        )

    def titles(self, record: LLMUsageCostLine) -> ReplyTitles:
        """Titres de la scène et de la réplique d'un appel, quel que soit le lecteur (bloquant).

        La scène est nommée même si l'appel n'y a écrit aucune réplique, ou si elle n'y est plus.
        """
        if not record.dialogue_id:
            return ReplyTitles()
        dialogue_id = record.dialogue_id.removesuffix(".json")
        scene = self._scene(dialogue_id)
        if isinstance(scene, str):
            return ReplyTitles()
        node_id = self._written_reply(record, dialogue_id, scene) if record.node_id else None
        return ReplyTitles(scene.title, _full_text(scene.nodes[node_id], "title") if node_id else None)

    def _scene(self, dialogue_id: str) -> _SceneState:
        """Scène d'un appel, lue une seule fois."""
        if dialogue_id not in self._scenes:
            self._scenes[dialogue_id] = self._read_scene(dialogue_id)
        return self._scenes[dialogue_id]

    def _written_reply(self, record: LLMUsageCostLine, dialogue_id: str, scene: _Scene) -> Optional[str]:
        """Réplique de la scène qui porte encore le texte de cet appel, ``None`` sinon."""
        if record.node_id in scene.nodes and not is_unkept_option(record):
            return None if self._replaced(record) else record.node_id
        node_id = self._pending_reply(dialogue_id, record.call_id)
        return node_id if node_id in scene.nodes else None

    @staticmethod
    def _reply_key(dialogue_id: str, node_id: str) -> Tuple[str, str]:
        """Clé d'une réplique, quelle que soit la forme de l'identifiant de la scène."""
        return dialogue_id.removesuffix(".json"), node_id

    def _pending_reply(self, dialogue_id: str, call_id: Optional[str]) -> Optional[str]:
        """Réplique dont une option pas encore gardée sort de cet appel.

        Une variante reste rattachée à sa réplique une fois écartée : seules les options du
        journal d'édition disent qu'elle y est encore proposée.
        """
        if not call_id:
            return None
        if dialogue_id not in self._pending:
            self._pending[dialogue_id] = self._read_pending(dialogue_id)
        return self._pending[dialogue_id].get(call_id)

    def _read_pending(self, dialogue_id: str) -> Mapping[str, str]:
        """``call_id → réplique`` des options gardées au journal d'une scène."""
        if self._journal_base_dir is None:
            return {}
        try:
            return self._persistence.journal.read_option_calls(self._journal_base_dir, dialogue_id)
        except (ValueError, OSError):
            logger.warning("Journal de %s illisible pour le suivi d'usage", dialogue_id, exc_info=True)
            return {}

    def _replaced(self, record: LLMUsageCostLine) -> bool:
        """Vrai si l'auteur a gardé une option plus récente à la place de ce texte.

        La réplique garde l'identifiant de sa première option : sa présence ne suffit pas.
        """
        if record.endpoint in NOT_NODE_GENERATION_ENDPOINTS:
            return False
        kept = self._kept.get(self._reply_key(record.dialogue_id or "", record.node_id or ""), [])
        return any(moment > aware(record.timestamp) for moment in kept)

    def _read_scene(self, dialogue_id: str) -> _SceneState:
        """Lit une scène et le droit du lecteur de l'ouvrir."""
        if self._base_dir is None:
            return "missing"
        try:
            safe_id = validate_document_id(dialogue_id)
            persisted = self._persistence.read_document_for_titles(self._base_dir, safe_id, self._user)
        except DialogueNotFoundError:
            return "missing"
        except (ValueError, OSError):
            logger.warning("Scène %s illisible pour le suivi d'usage", dialogue_id, exc_info=True)
            return "missing"
        document = persisted.document
        raw_nodes = document.get("nodes")
        nodes = raw_nodes if isinstance(raw_nodes, list) else []
        return _Scene(
            title=extract_explicit_title(document),
            label=extract_document_title(document) or safe_id,
            nodes={str(n["id"]): n for n in nodes if isinstance(n, Mapping) and n.get("id")},
            readable=persisted.capabilities.can_read,
        )


def _node_title(node: Mapping[str, Any]) -> Optional[str]:
    """Titre d'une réplique, ``None`` si elle n'en a pas."""
    return _short_text(node, "title")


def _node_excerpt(node: Mapping[str, Any]) -> Optional[str]:
    """Début du texte d'une réplique, réservé à qui peut ouvrir la scène."""
    return _short_text(node, "line")


def _short_text(node: Mapping[str, Any], field: str) -> Optional[str]:
    """Texte d'un champ, coupé ; ``None`` s'il est vide."""
    text = _full_text(node, field)
    return text[:_EXCERPT_LENGTH] if text else None


def _full_text(node: Mapping[str, Any], field: str) -> Optional[str]:
    """Texte d'un champ ; ``None`` s'il est vide."""
    value = node.get(field)
    return value.strip() if isinstance(value, str) and value.strip() else None
