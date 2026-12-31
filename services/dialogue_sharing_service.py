"""Ouverture d'une scène aux invités : l'équipe, elle, voit déjà toutes les scènes."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING

from services.dialogue_access import DialogueAccessDeniedError
from services.document_persistence_service import DocumentPersistenceService
from services.repositories.sqlite.dialogues_index_repository import DialoguesIndexRepository
from services.scene_files import DialogueNotFoundError

if TYPE_CHECKING:
    from services.audit_log_service import AuditLogService


@dataclass(frozen=True)
class DialoguePermissionsView:
    """Ouverture d'une scène aux invités ; ``can_manage`` : le compte peut la changer."""

    can_manage: bool
    guest_visible: bool


class DialogueSharingService:
    """Lit l'ouverture aux invités pour tout compte ; la change pour le propriétaire et l'administrateur."""

    def __init__(
        self,
        *,
        dialogues_index_repository: DialoguesIndexRepository,
        persistence_service: DocumentPersistenceService,
        audit_log_service: AuditLogService | None = None,
    ) -> None:
        """Injecte l'index, qui porte l'ouverture, et l'autorité d'accès."""
        self._index = dialogues_index_repository
        self._persistence = persistence_service
        self._audit_log_service = audit_log_service

    def get_permissions(
        self,
        document_id: str,
        current_user: Mapping[str, object],
        document_path: Path,
    ) -> DialoguePermissionsView:
        """Dit à tout compte si la scène est ouverte aux invités, et s'il peut le changer.

        Raises:
            DialogueNotFoundError: Scène inconnue.
        """
        entry = self._index.find_by_document_id(document_id)
        if entry is None and not document_path.exists():
            raise DialogueNotFoundError(document_id)
        return DialoguePermissionsView(
            can_manage=self._persistence.access.require_access(document_id, current_user).can_delete,
            guest_visible=entry is not None and entry.guest_visible,
        )

    def set_guest_visibility(
        self,
        document_id: str,
        visible: bool,
        current_user: Mapping[str, object],
        document_path: Path,
    ) -> DialoguePermissionsView:
        """Ouvre la scène à tout visiteur du site, ou la referme.

        Une scène d'avant l'index y entre à cette occasion, sans propriétaire.

        Raises:
            DialogueAccessDeniedError: Ni propriétaire ni administrateur.
            DialogueNotFoundError: Scène inconnue.
        """
        if not self._persistence.access.capabilities(document_id, current_user).can_delete:
            raise DialogueAccessDeniedError(
                "Seul le propriétaire de la scène ou un administrateur peut changer ce réglage."
            )
        if self.get_permissions(document_id, current_user, document_path).guest_visible != visible:
            self._persistence.register(document_path.parent, document_id)
            self._index.set_guest_visible(document_id, visible)
            if self._audit_log_service is not None:
                self._audit_log_service.log_action(
                    action=f"dialogue.guests.{'opened' if visible else 'closed'}",
                    target_type="dialogue",
                    target_id=document_id,
                    actor=current_user,
                )
        return self.get_permissions(document_id, current_user, document_path)
