"""Ce qu'un sujet de conversation doit au socle : une graine, un contrôle d'accès, ses refus.

Contrat commun aux résolveurs (``ai_conversation_node_subject``, ``ai_conversation_subjects``) et au
service qui joue les tours (``ai_conversation_service``) : chacun l'importe, aucun n'importe l'autre.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Mapping, Optional, Protocol


class InvalidSubjectError(ValueError):
    """Les paramètres de la conversation (sujet, modèle) sont invalides."""

    code: Optional[str] = None


class SubjectAccessDeniedError(PermissionError):
    """L'utilisateur n'a plus accès à l'objet sur lequel porte la conversation."""

    def __init__(self, code: str, message: str) -> None:
        """Mémorise le code d'erreur exposé par l'API.

        Args:
            code: Code stable (ex. ``dialogue_access_denied``).
            message: Message lisible.
        """
        super().__init__(message)
        self.code = code


@dataclass(frozen=True)
class ConversationSeed:
    """Ce qu'un résolveur fournit pour ouvrir une conversation."""

    subject: Dict[str, Any]
    subject_key: str
    title: str
    instructions: str
    context_messages: List[Dict[str, str]]
    generation: Dict[str, Any]
    origin_model_name: Optional[str] = None


class AIConversationSubjectResolver(Protocol):
    """Transforme un sujet en graine et contrôle l'accès à l'objet visé."""

    kind: str

    def resolve(
        self,
        subject: Mapping[str, Any],
        current_user: Mapping[str, object],
    ) -> ConversationSeed:
        """Vérifie l'accès et construit la graine.

        Raises:
            InvalidSubjectError: Identifiants invalides.
            SubjectAccessDeniedError: Accès refusé à l'objet.
            GenerationTraceUnavailableError: Rien à rejouer pour ce sujet.
        """
        ...

    def check_access(
        self,
        subject: Mapping[str, Any],
        current_user: Mapping[str, object],
    ) -> None:
        """Revérifie l'accès à l'objet (à chaque lecture et à chaque message).

        Raises:
            InvalidSubjectError: Identifiants invalides.
            SubjectAccessDeniedError: Accès refusé à l'objet.
        """
        ...
