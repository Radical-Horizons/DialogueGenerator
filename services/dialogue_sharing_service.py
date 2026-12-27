"""Qui d'autre voit une scène : co-éditeurs, et ouverture aux invités."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import TYPE_CHECKING, Mapping

from services.dialogue_access import DialogueAccess, DialogueAccessDeniedError
from services.repositories.sqlite.dialogue_shares_repository import (
    DialogueShareEntry,
    DialogueSharesRepository,
)
from services.repositories.sqlite.dialogues_index_repository import (
    DialogueIndexEntry,
    DialoguesIndexRepository,
    index_timestamp,
)
from services.repositories.sqlite.user_repository import UserRepository
from services.scene_files import file_creation_time_iso, read_recorded_created_at

if TYPE_CHECKING:
    from services.audit_log_service import AuditLogService


class DialogueShareNotFoundError(LookupError):
    """Signale l'absence d'un partage ou d'un utilisateur cible."""


class DialogueShareConflictError(ValueError):
    """Signale un conflit métier sur un partage (doublon, auto-partage)."""

    def __init__(self, message: str, *, code: str = "conflict") -> None:
        """Initialise le conflit avec un code stable pour le mapping HTTP."""
        super().__init__(message)
        self.code = code


class DialogueShareSelfShareError(DialogueShareConflictError):
    """Signale une tentative de partage avec le propriétaire."""

    def __init__(self, message: str) -> None:
        """Marque le conflit comme auto-partage (HTTP 400)."""
        super().__init__(message, code="self_share")


@dataclass(frozen=True)
class DialogueShareView:
    """Vue API d'un partage co-édition."""

    document_id: str
    user_id: str
    username: str
    permission: str
    created_at: str


@dataclass(frozen=True)
class DialoguePermissionUserView:
    """Identité publique minimale d'un propriétaire de dialogue."""

    user_id: str
    username: str


@dataclass(frozen=True)
class DialoguePermissionsView:
    """Agrégat lisible des permissions d'un dialogue."""

    owner: DialoguePermissionUserView
    co_editors: list[DialogueShareView]
    can_manage: bool
    guest_visible: bool


class DialogueSharingService:
    """Partages writer et ouverture aux invités, réservés au propriétaire et à l'administrateur.

    ``document_path`` : fichier de la scène, pour celles d'avant l'index. Seul l'administrateur les
    voit ; elles entrent à l'index, sans propriétaire, la première fois qu'il les partage ou les ouvre.
    """

    def __init__(
        self,
        *,
        shares_repository: DialogueSharesRepository,
        dialogues_index_repository: DialoguesIndexRepository,
        user_repository: UserRepository,
        access: DialogueAccess,
        audit_log_service: AuditLogService | None = None,
    ) -> None:
        """Injecte les dépendances SQLite et l'autorité d'accès."""
        self._shares = shares_repository
        self._index = dialogues_index_repository
        self._users = user_repository
        self._access = access
        self._audit_log_service = audit_log_service

    def _managed_entry(
        self,
        document_id: str,
        current_user: Mapping[str, object],
        document_path: Path,
    ) -> DialogueIndexEntry:
        """Entrée d'une scène que l'acteur peut gérer, lue sur son fichier si elle n'est pas indexée.

        Raises:
            DialogueAccessDeniedError: Ni propriétaire ni administrateur.
            DialogueShareNotFoundError: Scène inconnue.
        """
        if not self._is_manager(document_id, current_user):
            raise DialogueAccessDeniedError(
                f"Gestion des partages refusée pour {document_id}"
            )
        return self._known_entry(document_id, document_path)

    def _is_manager(self, document_id: str, current_user: Mapping[str, object]) -> bool:
        """Propriétaire ou administrateur : les seuls à qui l'autorité d'accès laisse supprimer."""
        return self._access.capabilities(document_id, current_user).can_delete

    def _known_entry(self, document_id: str, document_path: Path) -> DialogueIndexEntry:
        """Entrée indexée, sinon celle que le fichier d'une scène d'avant l'index permet d'écrire."""
        entry = self._index.find_by_document_id(document_id)
        if entry is not None:
            return entry
        try:
            stat = document_path.stat()
        except FileNotFoundError as exc:
            raise DialogueShareNotFoundError(f"Scène introuvable : {document_id}") from exc
        return DialogueIndexEntry(
            document_id=document_id,
            owner_id=None,
            storage_path=str(document_path),
            last_modified_by=None,
            created_at=index_timestamp(
                read_recorded_created_at(document_path.parent, document_id)
                or file_creation_time_iso(stat)
            ),
            updated_at=index_timestamp(
                datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat()
            ),
        )

    def _ensure_indexed(self, entry: DialogueIndexEntry) -> None:
        """Inscrit à l'index une entrée lue sur son fichier."""
        if self._index.find_by_document_id(entry.document_id) is None:
            self._index.put(entry)

    @staticmethod
    def _to_view(entry: DialogueShareEntry) -> DialogueShareView:
        """Normalise une entrée repository pour l'API."""
        return DialogueShareView(
            document_id=entry.document_id,
            user_id=entry.user_id,
            username=entry.username or entry.user_id,
            permission=entry.permission,
            created_at=entry.created_at,
        )

    def list_shares(
        self,
        document_id: str,
        current_user: Mapping[str, object],
        document_path: Path,
    ) -> list[DialogueShareView]:
        """Liste les co-éditeurs d'un dialogue pour owner/admin."""
        self._managed_entry(document_id, current_user, document_path)
        return [self._to_view(entry) for entry in self._shares.list_for_document(document_id)]

    def get_permissions(
        self,
        document_id: str,
        current_user: Mapping[str, object],
        document_path: Path,
    ) -> DialoguePermissionsView:
        """Rend propriétaire, co-éditeurs et ouverture aux invités à tout compte qui lit la scène."""
        entry = self._known_entry(document_id, document_path)
        capabilities = self._access.capabilities(document_id, current_user)
        if not capabilities.can_read:
            raise DialogueAccessDeniedError(
                f"Lecture des permissions refusée pour {document_id}"
            )

        if not entry.owner_id:
            owner = DialoguePermissionUserView(
                user_id="unknown",
                username="(sans propriétaire)",
            )
        else:
            owner_record = self._users.find_by_id(entry.owner_id)
            owner = DialoguePermissionUserView(
                user_id=entry.owner_id,
                username=(
                    owner_record["username"]
                    if owner_record is not None
                    else entry.owner_id
                ),
            )
        return DialoguePermissionsView(
            owner=owner,
            co_editors=[
                self._to_view(share)
                for share in self._shares.list_active_writers_for_document(
                    document_id
                )
            ],
            can_manage=capabilities.can_delete,
            guest_visible=entry.guest_visible,
        )

    def set_guest_visibility(
        self,
        document_id: str,
        visible: bool,
        current_user: Mapping[str, object],
        document_path: Path,
    ) -> DialoguePermissionsView:
        """Ouvre la scène à tout visiteur du site, ou la referme.

        Raises:
            DialogueAccessDeniedError: Ni propriétaire ni administrateur.
            DialogueShareNotFoundError: Scène inconnue.
        """
        entry = self._managed_entry(document_id, current_user, document_path)
        if entry.guest_visible != visible:
            self._ensure_indexed(entry)
            self._index.set_guest_visible(document_id, visible)
            if self._audit_log_service is not None:
                self._audit_log_service.log_action(
                    action=f"dialogue.guests.{'opened' if visible else 'closed'}",
                    target_type="dialogue",
                    target_id=document_id,
                    actor=current_user,
                )
        return self.get_permissions(document_id, current_user, document_path)

    def count_shares_by_document_ids(
        self,
        document_ids: list[str],
    ) -> dict[str, int]:
        """Retourne les nombres de co-éditeurs pour un lot de documents."""
        return self._shares.count_by_document_ids(document_ids)

    def grant_share(
        self,
        document_id: str,
        username: str,
        current_user: Mapping[str, object],
        document_path: Path,
    ) -> DialogueShareView:
        """Invite un writer actif par username à co-éditer le dialogue."""
        entry = self._managed_entry(document_id, current_user, document_path)
        target = self._users.find_by_username(username)
        if target is None:
            raise DialogueShareNotFoundError(
                f"Utilisateur introuvable: {username}"
            )
        if not target["is_active"] or target["role"] != "writer":
            raise DialogueShareNotFoundError(
                f"Utilisateur introuvable: {username}"
            )

        actor_id = str(current_user.get("id") or "").strip()
        if target["id"] == actor_id or (
            entry.owner_id is not None and target["id"] == entry.owner_id
        ):
            raise DialogueShareSelfShareError(
                "Impossible de partager un dialogue avec son propriétaire"
            )

        self._ensure_indexed(entry)
        try:
            created = self._shares.create(
                document_id=document_id,
                user_id=target["id"],
                permission="writer",
            )
        except LookupError as exc:
            raise DialogueShareNotFoundError(str(exc)) from exc
        except ValueError as exc:
            raise DialogueShareConflictError(str(exc), code="duplicate") from exc
        if self._audit_log_service is not None:
            self._audit_log_service.log_action(
                action="dialogue.share.granted",
                target_type="share",
                target_id=f"{document_id}:{target['id']}",
                actor=current_user,
                metadata={
                    "document_id": document_id,
                    "shared_user_id": target["id"],
                    "shared_username": target["username"],
                },
            )
        return self._to_view(created)

    def revoke_share(
        self,
        document_id: str,
        user_id: str,
        current_user: Mapping[str, object],
        document_path: Path,
    ) -> None:
        """Révoque le partage d'un co-éditeur."""
        self._managed_entry(document_id, current_user, document_path)
        if not self._shares.delete(document_id, user_id):
            raise DialogueShareNotFoundError(
                f"Partage introuvable: {document_id}/{user_id}"
            )
        if self._audit_log_service is not None:
            self._audit_log_service.log_action(
                action="dialogue.share.revoked",
                target_type="share",
                target_id=f"{document_id}:{user_id}",
                actor=current_user,
                metadata={
                    "document_id": document_id,
                    "revoked_user_id": user_id,
                },
            )
