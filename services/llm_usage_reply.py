"""Réplique qu'un appel a écrite : encore dans sa scène, absente, ou dans une scène non partagée."""
from __future__ import annotations

import logging
from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Literal, Mapping, Optional, Sequence, Tuple, Union

from models.llm_usage import NOT_NODE_GENERATION_ENDPOINTS
from services.document_id_validation import validate_document_id
from services.document_persistence_service import (
    DialogueAccessDeniedError,
    DialogueNotFoundError,
    DocumentPersistenceService,
)
from services.llm_usage_stats import aware
from services.repositories.llm_usage_repository import LLMUsageCostLine
from services.unity_dialogue_search_fields import extract_document_title

logger = logging.getLogger(__name__)

_EXCERPT_LENGTH = 50


@dataclass(frozen=True)
class UsageReply:
    """Réplique d'un appel ; titres et identifiants seulement si le lecteur peut l'ouvrir."""

    state: Literal["present", "missing", "forbidden"]
    dialogue_id: Optional[str] = None
    node_id: Optional[str] = None
    scene_title: Optional[str] = None
    node_title: Optional[str] = None


@dataclass(frozen=True)
class _Scene:
    """Scène lisible : son titre et ses répliques."""

    title: str
    nodes: Mapping[str, Mapping[str, Any]]


_SceneState = Union[_Scene, Literal["missing", "forbidden"]]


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
        if dialogue_id not in self._scenes:
            self._scenes[dialogue_id] = self._read_scene(dialogue_id)
        scene = self._scenes[dialogue_id]
        if isinstance(scene, str):
            return UsageReply(state=scene)
        node_id: Optional[str] = record.node_id
        if node_id not in scene.nodes:
            node_id = self._pending_reply(dialogue_id, record.call_id)
        elif self._replaced(record):
            node_id = None
        node = scene.nodes.get(node_id) if node_id else None
        if node_id is None or node is None:
            return UsageReply(state="missing")
        return UsageReply(
            state="present",
            dialogue_id=dialogue_id,
            node_id=node_id,
            scene_title=scene.title,
            node_title=_node_title(node, node_id),
        )

    @staticmethod
    def _reply_key(dialogue_id: str, node_id: str) -> Tuple[str, str]:
        """Clé d'une réplique, quelle que soit la forme de l'identifiant de la scène."""
        return dialogue_id.removesuffix(".json"), node_id

    def _pending_reply(self, dialogue_id: str, call_id: Optional[str]) -> Optional[str]:
        """Réplique dont une option pas encore gardée sort de cet appel.

        Une variante est rattachée à l'identifiant neuf de sa génération, que la scène ne reçoit
        jamais : seules les options du journal d'édition disent à quelle réplique elle appartient.
        """
        if not call_id:
            return None
        if dialogue_id not in self._pending:
            self._pending[dialogue_id] = self._read_pending(dialogue_id)
        return self._pending[dialogue_id].get(call_id)

    def _read_pending(self, dialogue_id: str) -> Mapping[str, str]:
        """``call_id → réplique`` des options gardées au journal d'une scène."""
        if self._base_dir is None or self._journal_base_dir is None:
            return {}
        try:
            journal = self._persistence.read_edit_journal(
                self._base_dir, self._journal_base_dir, dialogue_id, self._user
            ).journal
        except (DialogueAccessDeniedError, DialogueNotFoundError, ValueError, OSError):
            logger.warning("Journal de %s illisible pour le suivi d'usage", dialogue_id, exc_info=True)
            return {}
        entries = journal.get("entries")
        pending: Dict[str, str] = {}
        for node_id, entry in entries.items() if isinstance(entries, Mapping) else ():
            variants = entry.get("variants") if isinstance(entry, Mapping) else None
            options = variants.get("options") if isinstance(variants, Mapping) else None
            for option in options if isinstance(options, list) else ():
                call_id = option.get("callId") if isinstance(option, Mapping) else None
                if isinstance(call_id, str):
                    pending[call_id] = str(node_id)
        return pending

    def _replaced(self, record: LLMUsageCostLine) -> bool:
        """Vrai si l'auteur a gardé une option plus récente à la place de ce texte.

        La réplique garde l'identifiant de sa première option : sa présence ne suffit pas.
        """
        if record.endpoint in NOT_NODE_GENERATION_ENDPOINTS:
            return False
        kept = self._kept.get(self._reply_key(record.dialogue_id or "", record.node_id or ""), [])
        return any(moment > aware(record.timestamp) for moment in kept)

    def _read_scene(self, dialogue_id: str) -> _SceneState:
        """Lit une scène avec les droits du lecteur."""
        if self._base_dir is None:
            return "missing"
        try:
            safe_id = validate_document_id(dialogue_id)
            # Avant les droits : une scène supprimée n'a plus de propriétaire et serait dite non partagée.
            if not (self._base_dir / f"{safe_id}.json").exists():
                return "missing"
            document = self._persistence.read_document(self._base_dir, safe_id, self._user).document
        except DialogueAccessDeniedError:
            return "forbidden"
        except DialogueNotFoundError:
            return "missing"
        except (ValueError, OSError):
            logger.warning("Scène %s illisible pour le suivi d'usage", dialogue_id, exc_info=True)
            return "missing"
        raw_nodes = document.get("nodes")
        nodes = raw_nodes if isinstance(raw_nodes, list) else []
        return _Scene(
            title=extract_document_title(document) or safe_id,
            nodes={str(n["id"]): n for n in nodes if isinstance(n, Mapping) and n.get("id")},
        )


def _node_title(node: Mapping[str, Any], node_id: str) -> str:
    """Titre d'une réplique, sinon le début de son texte, sinon son identifiant."""
    for field in ("title", "line"):
        value = node.get(field)
        if isinstance(value, str) and value.strip():
            return value.strip()[:_EXCERPT_LENGTH]
    return node_id
