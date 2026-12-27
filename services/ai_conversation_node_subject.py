"""Sujet ``dialogue_node`` : discuter avec l'IA qui a produit une réplique.

La graine rejoue la génération en texte (instructions d'origine sans la consigne d'appel de fonction,
messages d'origine, sortie exacte en message assistant, note de l'application), ce qui marche quel que
soit le fournisseur. Voir ``docs/architecture/conversations-ia.md``.
"""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Dict, Mapping, Optional

from services.ai_conversation_contract import (
    ConversationSeed,
    InvalidSubjectError,
    SubjectAccessDeniedError,
)
from services.configuration_service import ConfigurationService
from services.dialogue_access import DialogueAccessDeniedError
from services.document_id_validation import validate_document_id
from services.document_persistence_service import DocumentPersistenceService
from services.generation_trace import (
    GenerationTrace,
    GenerationTraceUnavailableError,
    parse_generation_trace,
)
from services.llm_usage_service import LLMUsageService
from services.scene_files import DialogueNotFoundError

logger = logging.getLogger(__name__)

DIALOGUE_NODE_SUBJECT_KIND = "dialogue_node"
_TITLE_MAX_LENGTH = 120
_CURRENT_NODE_HEADER = (
    "Le nœud tel qu'il est aujourd'hui dans le dialogue (l'auteur a pu le retoucher) :"
)


def dialogue_node_subject_key(dialogue_id: str, node_id: Optional[str] = None) -> str:
    """Clé de sujet d'un nœud de dialogue, ou préfixe commun aux nœuds d'un dialogue.

    Args:
        dialogue_id: Identifiant du dialogue (sans ``.json``).
        node_id: Identifiant du nœud ; absent, la fonction rend le préfixe du dialogue.
    """
    prefix = f"{DIALOGUE_NODE_SUBJECT_KIND}:{dialogue_id}:"
    return prefix if node_id is None else f"{prefix}{node_id}"


def build_application_note(
    node_id: str,
    reasoning_summary: Optional[str],
    current_node: Optional[Mapping[str, Any]] = None,
) -> str:
    """Note qui ouvre la discussion après la génération rejouée.

    Elle dit au modèle ce qu'il retrouve (contexte, réponse, résumé de réflexion s'il
    existe) et ce qu'il ne retrouve pas (son raisonnement interne), pour qu'il distingue
    ce qu'il relit de ce qu'il reconstruit. Quand le nœud est lisible dans le dialogue,
    son état actuel est joint : l'auteur a pu le retoucher depuis la génération.

    Args:
        node_id: Nœud devenu la réponse du modèle.
        reasoning_summary: Résumé lisible du raisonnement de la génération, s'il existe.
        current_node: Le nœud tel qu'il est aujourd'hui dans le dialogue, s'il a été lu.
    """
    available = (
        "du contexte exact, de ta réponse exacte et du résumé de ta réflexion ci-dessous"
        if reasoning_summary
        else "du contexte exact et de ta réponse exacte"
    )
    lines = [
        "[Note de l'application] La génération est terminée : ta réponse ci-dessus est "
        f"devenue le nœud {node_id}.",
        "L'auteur du jeu ouvre une discussion avec toi sur ce nœud. Réponds en français, "
        "en texte libre, sans JSON ni appel de fonction. Ton raisonnement interne de la "
        f"génération n'a pas été conservé ; tu disposes {available}. Distingue ce que tu "
        "retrouves dans ces éléments de ce que tu reconstruis après coup ; n'invente pas "
        "de souvenir.",
    ]
    if reasoning_summary:
        lines.append(f"Résumé de ta réflexion pendant la génération :\n{reasoning_summary}")
    if current_node is not None:
        lines.append(
            f"{_CURRENT_NODE_HEADER}\n{json.dumps(dict(current_node), ensure_ascii=False)}"
        )
    return "\n".join(lines)


def _node_title(output_text: str, node_id: str) -> str:
    """Titre lisible : nom affiché du nœud généré s'il est lisible, sinon son id."""
    try:
        payload = json.loads(output_text)
    except (json.JSONDecodeError, TypeError):
        payload = None
    if isinstance(payload, dict):
        node = payload.get("node")
        candidates = [
            node.get("displayName") if isinstance(node, dict) else None,
            payload.get("title"),
        ]
        for candidate in candidates:
            if isinstance(candidate, str) and candidate.strip():
                return candidate.strip()[:_TITLE_MAX_LENGTH]
    return f"Nœud {node_id}"[:_TITLE_MAX_LENGTH]


def _aware(moment: datetime) -> datetime:
    """Rend comparables les horodatages anciens (naïfs) et récents (UTC)."""
    return moment if moment.tzinfo is not None else moment.replace(tzinfo=UTC)


class DialogueNodeSubjectResolver:
    """Sujet ``dialogue_node`` : discuter avec l'IA qui a produit un nœud."""

    kind = DIALOGUE_NODE_SUBJECT_KIND

    def __init__(
        self,
        persistence_service: DocumentPersistenceService,
        usage_service: LLMUsageService,
        config_service: Optional[ConfigurationService] = None,
    ) -> None:
        """Injecte l'autorité d'accès aux dialogues, le suivi d'usage et la configuration.

        Args:
            persistence_service: Contrôle d'accès et lecture des dialogues.
            usage_service: Historique des appels LLM (traces de génération).
            config_service: Donne le dossier des dialogues, pour joindre l'état actuel du
                nœud ; absent, la note ne contient que la génération.
        """
        self._persistence = persistence_service
        self._usage = usage_service
        self._config = config_service

    @staticmethod
    def _normalize(subject: Mapping[str, Any]) -> tuple[str, str]:
        """Valide et normalise ``(dialogue_id, node_id)`` (``.json`` retiré)."""
        try:
            dialogue_id = validate_document_id(str(subject.get("dialogue_id") or ""))
        except ValueError as exc:
            raise InvalidSubjectError(str(exc)) from exc
        node_id = str(subject.get("node_id") or "").strip()
        if not node_id:
            raise InvalidSubjectError("L'identifiant du nœud est vide.")
        return dialogue_id, node_id

    def _require_access(self, dialogue_id: str, current_user: Mapping[str, object]) -> None:
        """Traduit le refus d'accès au dialogue en erreur de sujet."""
        try:
            self._persistence.access.require_access(dialogue_id, current_user)
        except DialogueAccessDeniedError as exc:
            raise SubjectAccessDeniedError("dialogue_access_denied", str(exc)) from exc

    def _require_edit(self, dialogue_id: str, current_user: Mapping[str, object]) -> None:
        """Droit d'édition, traduit en erreur de sujet.

        Ouvrir une conversation copie dans la graine le prompt de la génération : ses
        instructions et le contexte GDD envoyés par l'auteur. Un simple lecteur d'un
        dialogue partagé n'y a pas accès, comme pour l'annotation des nœuds générés.
        """
        try:
            self._persistence.access.require_edit(dialogue_id, current_user)
        except DialogueAccessDeniedError as exc:
            raise SubjectAccessDeniedError("dialogue_access_denied", str(exc)) from exc

    def check_access(
        self,
        subject: Mapping[str, Any],
        current_user: Mapping[str, object],
    ) -> None:
        """Revérifie la lecture du dialogue (un partage a pu être révoqué)."""
        dialogue_id, _ = self._normalize(subject)
        self._require_access(dialogue_id, current_user)

    def _read_current_node(
        self,
        dialogue_id: str,
        node_id: str,
        current_user: Mapping[str, object],
    ) -> Optional[Dict[str, Any]]:
        """Le nœud tel qu'il est enregistré dans le dialogue, ou None s'il est illisible."""
        if self._config is None:
            return None
        try:
            base_dir = self._config.get_unity_dialogues_path()
            if not base_dir:
                return None
            persisted = self._persistence.read_document(Path(base_dir), dialogue_id, current_user)
        except (
            DialogueNotFoundError,
            DialogueAccessDeniedError,
            ValueError,
            TypeError,
            OSError,
        ) as exc:
            logger.debug("Nœud %s de %s non joint à la graine : %s", node_id, dialogue_id, exc)
            return None
        nodes = persisted.document.get("nodes")
        for node in nodes if isinstance(nodes, list) else []:
            if isinstance(node, dict) and str(node.get("id")) == node_id:
                return node
        logger.debug("Nœud %s absent du dialogue %s : non joint à la graine", node_id, dialogue_id)
        return None

    def resolve(
        self,
        subject: Mapping[str, Any],
        current_user: Mapping[str, object],
    ) -> ConversationSeed:
        """Graine : la génération du nœud rejouée en texte, plus la note de l'application."""
        dialogue_id, node_id = self._normalize(subject)
        self._require_edit(dialogue_id, current_user)
        lookup = self._usage.find_node_generation_record(
            (dialogue_id, f"{dialogue_id}.json"), node_id
        )
        if lookup.record is None:
            raise GenerationTraceUnavailableError(
                "Aucune génération IA n'est enregistrée pour ce nœud."
            )
        if lookup.legacy_ambiguous:
            raise GenerationTraceUnavailableError(
                "La génération de ce nœud date d'avant le suivi par appel et sa requête en a "
                "produit d'autres : le lien nœud → génération n'est pas fiable."
            )
        record = lookup.record
        trace: GenerationTrace = parse_generation_trace(record)
        current_node = self._read_current_node(dialogue_id, node_id, current_user)
        context_messages = [
            *trace.input_messages,
            {"role": "assistant", "content": trace.output_text},
            {
                "role": "user",
                "content": build_application_note(
                    node_id, trace.reasoning_summary, current_node
                ),
            },
        ]
        return ConversationSeed(
            subject={
                "kind": self.kind,
                "dialogue_id": dialogue_id,
                "node_id": node_id,
            },
            subject_key=dialogue_node_subject_key(dialogue_id, node_id),
            title=_node_title(trace.output_text, node_id),
            instructions=trace.instructions,
            context_messages=context_messages,
            generation={
                "output_text": trace.output_text,
                "reasoning_summary": trace.reasoning_summary,
                "model_name": trace.model_name,
                "generated_at": _aware(trace.generated_at).isoformat(),
                "request_id": trace.request_id,
                "call_id": trace.call_id,
                # Option gardée parmi celles de la réplique (`option-kept`), copiée à la création.
                "option_rank": record.option_rank,
                "option_count": record.option_count,
            },
            origin_model_name=trace.model_name,
        )
