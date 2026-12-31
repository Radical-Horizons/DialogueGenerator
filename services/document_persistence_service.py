"""Autorité unique pour l'accès et les mutations des documents dialogue.

Ce module écrit le document, sa fiche et ses positions, et assemble ceux qui travaillent sous le même
verrou : les droits (``access``), le journal d'édition (``journal``), les versions (``history``),
l'archivage (``recovery``) et la copie (``copies``).
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import datetime, timezone
import json
import logging
from pathlib import Path
import threading
from typing import TYPE_CHECKING, Callable, Mapping

from services.atomic_io import unlink_with_retry
from services.dialogue_access import (
    DialogueAccess,
    DialogueAccessDeniedError,
    DialogueCapabilities,
    is_guest,
    refuse_sample_scene,
)
from services.edit_journal_service import EditJournalService
from services.guest_scene import document_for_guest, sheet_for_guest
from services.repositories.sqlite.dialogue_shares_repository import (
    DialogueSharesRepository,
)
from services.repositories.sqlite.dialogues_index_repository import (
    DialoguesIndexRepository,
)
from services.sample_scene import is_sample_scene, read_sample_scene
from services.scene_copy_service import SceneCopyService
from services.scene_files import (
    SCENE_KEY,
    DialogueNotFoundError,
    DialogueRevisionConflictError,
    LayoutNotSavedError,
    capture,
    create_file,
    edit_journal_paths,
    file_creation_time_iso,
    json_bytes,
    layout_paths,
    meta_bytes,
    read_meta_revision,
    read_meta_text,
    read_recorded_created_at,
    read_revision,
    read_scene_sheet,
    replace_file,
    restored_on_failure,
    scene_exists,
    scene_sheet_path,
    without_scene,
)
from services.scene_history import SceneHistory, recorded_stamp
from services.scene_recovery_service import SceneRecoveryService
from services.scene_version_service import RequestedOrigin, SceneVersionService
from services.unity_document_format import empty_document, to_canonical_document

if TYPE_CHECKING:
    from services.audit_log_service import AuditLogService
    from services.dialogue_index_service import DialogueIndexService

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class PersistedDocument:
    """Document canonique lu avec révision et capacités."""

    document: dict[str, object]
    revision: int
    capabilities: DialogueCapabilities
    scene: dict[str, object] | None = None
    save_id: str | None = None
    """Enregistrement du client qui a écrit cette révision, s'il s'est nommé."""
    recovered_revision: int | None = None
    """Révision posée quand la scène est revenue d'une sauvegarde."""
    recovered_from_revision: int | None = None
    """Dernière révision d'avant la récupération dont la scène descend."""


@dataclass(frozen=True)
class PersistedLayout:
    """Layout lu avec sa révision."""

    layout: dict[str, object]
    revision: int


@dataclass(frozen=True)
class DialogueListingIndexFields:
    """Champs d'index utiles au listing bibliothèque (Story 8.1 / 8.3)."""

    created_at: str | None
    owner_id: str | None
    guest_visible: bool = False


class DocumentPersistenceService:
    """Centralise RBAC, révisions, fichiers et index SQLite."""

    def __init__(
        self,
        repository: DialoguesIndexRepository,
        shares_repository: DialogueSharesRepository | None = None,
        audit_log_service: "AuditLogService | None" = None,
        dialogue_index_service: "DialogueIndexService | None" = None,
        scene_versions: SceneVersionService | None = None,
        release_name: Callable[[str, str, str | None], None] | None = None,
    ) -> None:
        """Initialise le service avec l'index et les partages injectés.

        Sans ``scene_versions``, aucune version de scène n'est gardée. ``release_name`` range sous un
        autre nom ce que d'autres comptes ont laissé (appels au modèle, exports) sous le nom d'une
        scène supprimée ; reçoit ce nom, le nouveau, et le compte qui reprend le premier.
        """
        self._release_name = release_name
        self._repository = repository
        self._shares_repository = shares_repository
        self._audit_log_service = audit_log_service
        self._dialogue_index_service = dialogue_index_service
        # Un seul verrou pour tout ce qui écrit une scène : créé ici, partagé, jamais doublé.
        self._lock = threading.RLock()
        self.access = DialogueAccess(repository, shares_repository)
        self.journal = EditJournalService(self.access, self._lock)
        self.history = SceneHistory(repository, self.access, self._lock, scene_versions)
        self.recovery = SceneRecoveryService(
            repository,
            self.access,
            self._lock,
            scene_versions,
            self._index_document,
            audit_log_service,
        )
        self.copies = SceneCopyService(
            repository, self.access, self._lock, self._index_document, audit_log_service
        )

    def get_listing_index_fields(self, document_id: str) -> DialogueListingIndexFields:
        """Retourne date, propriétaire et ouverture aux invités, indexés, en une seule lecture.

        Args:
            document_id: Identifiant du document (stem du fichier).

        Returns:
            Champs d'index ; ``created_at`` / ``owner_id`` à ``None`` si le
            document n'est pas indexé (fichier historique).
        """
        entry = self._repository.find_by_document_id(document_id)
        if entry is None:
            return DialogueListingIndexFields(created_at=None, owner_id=None)
        return DialogueListingIndexFields(
            created_at=entry.created_at,
            owner_id=entry.owner_id,
            guest_visible=entry.guest_visible,
        )

    def read_document(
        self,
        base_dir: Path,
        document_id: str,
        current_user: Mapping[str, object],
    ) -> PersistedDocument:
        """Lit le document après contrôle d'accès ; un invité le reçoit sans les notes de l'équipe."""
        with self._lock:
            path = base_dir / f"{document_id}.json"
            capabilities = self.access.require_access(
                document_id,
                current_user,
                path,
            )
            persisted = self._read_document_unlocked(base_dir, document_id, capabilities)
        if not is_guest(current_user):
            return persisted
        return replace(
            persisted,
            document=document_for_guest(persisted.document),
            scene=sheet_for_guest(persisted.scene),
        )

    def read_document_for_titles(
        self,
        base_dir: Path,
        document_id: str,
        current_user: Mapping[str, object],
    ) -> PersistedDocument:
        """Lit le document même sans droit de lecture, ``capabilities`` disant s'il existe.

        L'appelant ne montre que des titres quand ``capabilities.can_read`` est faux.
        """
        with self._lock:
            path = base_dir / f"{document_id}.json"
            return self._read_document_unlocked(
                base_dir, document_id, self.access.capabilities(document_id, current_user, path)
            )

    def _read_document_unlocked(
        self,
        base_dir: Path,
        document_id: str,
        capabilities: DialogueCapabilities,
    ) -> PersistedDocument:
        """Lit le document et ses compagnons, sans verrou ni contrôle d'accès."""
        if is_sample_scene(document_id):
            sample = read_sample_scene()
            return PersistedDocument(
                document=to_canonical_document(sample.document),
                revision=1,
                capabilities=capabilities,
                scene=sample.scene,
            )
        path = base_dir / f"{document_id}.json"
        if not path.exists():
            raise DialogueNotFoundError(document_id)
        document = to_canonical_document(json.loads(path.read_text(encoding="utf-8")))
        meta_path = base_dir / f"{document_id}.meta"
        return PersistedDocument(
            document=without_scene(document),
            revision=read_revision(meta_path),
            capabilities=capabilities,
            scene=read_scene_sheet(base_dir, document_id),
            save_id=read_meta_text(meta_path, "save_id"),
            recovered_revision=read_meta_revision(meta_path, "recovered_revision"),
            recovered_from_revision=read_meta_revision(meta_path, "recovered_from_revision"),
        )

    def write_document(
        self,
        base_dir: Path,
        document_id: str,
        document: dict[str, object],
        client_revision: int,
        current_user: Mapping[str, object],
        create_only: bool = False,
        must_exist: bool = False,
        version_origin: RequestedOrigin | None = None,
        save_id: str | None = None,
        after_save_id: str | None = None,
        recovered_from_revision: int | None = None,
    ) -> int:
        """Écrit le document et sa révision puis indexe après succès fichier.

        L'état remplacé est gardé comme version de la scène si une règle le demande
        (``SceneVersionService``) ; ``version_origin`` dit ce qui le remplace quand le contenu
        seul ne le montre pas.

        ``must_exist`` : le client édite un document qu'il a lu sur le serveur ; s'il a
        disparu (supprimé), lever ``DialogueNotFoundError`` plutôt que le recréer.

        ``save_id`` nomme cet enregistrement, rendu avec l'état tant que rien ne le remplace.
        ``after_save_id`` : le client part sans attendre la réponse de l'enregistrement de ce nom et
        en devine la révision ; si un autre l'a écrite, c'est un conflit comme un autre.

        ``recovered_from_revision`` : révision d'avant la récupération d'où part la scène qu'un onglet
        remet entière. Un onglet parti de plus bas s'y réunit, un onglet parti de plus haut garde
        encore la sienne : le plus avancé l'emporte, même s'il écrit après l'autre.

        La clé ``scene`` est rangée dans le compagnon ``Scenes/{id}.scene.json`` et
        retirée du fichier du dialogue : absente, la fiche est inchangée ; ``None``,
        elle est supprimée. Une création sans fiche efface un compagnon orphelin.

        Raises:
            ValueError: ``scene`` n'est ni un objet ni ``None``.
            DialogueAccessDeniedError: Compte sans droit d'écrire, ou scène d'exemple.
        """
        refuse_sample_scene(document_id)
        has_scene = SCENE_KEY in document
        scene = document.get(SCENE_KEY)
        if scene is not None and not isinstance(scene, dict):
            raise ValueError("La fiche de scène doit être un objet")
        document = without_scene(document)
        document_path = base_dir / f"{document_id}.json"
        if not must_exist and client_revision == 1 and not is_guest(current_user):
            self._release_reused_name(document_id, document_path, current_user)
        with self._lock:
            meta_path = base_dir / f"{document_id}.meta"
            scene_path = scene_sheet_path(base_dir, document_id)
            existed = document_path.exists()
            entry = self._repository.find_by_document_id(document_id)
            if existed or entry is not None:
                new_revision = self._revision_after(
                    base_dir,
                    document_id,
                    client_revision,
                    current_user,
                    on_disk=existed,
                    create_only=create_only,
                    after_save_id=after_save_id,
                )
            else:
                if is_guest(current_user):
                    raise DialogueAccessDeniedError(
                        f"Écriture refusée pour le dialogue {document_id}"
                    )
                if must_exist or client_revision != 1:
                    # Une révision > 1 désigne un document qui a existé : il a été supprimé.
                    raise DialogueNotFoundError(document_id)
                new_revision = 1

            created_at = read_recorded_created_at(base_dir, document_id) or (
                file_creation_time_iso(document_path.stat())
                if existed
                else datetime.now(timezone.utc).isoformat()
            )
            recovered_revision = read_meta_revision(meta_path, "recovered_revision")
            recovered_from = max(
                read_meta_revision(meta_path, "recovered_from_revision") or 0,
                recovered_from_revision or 0,
            )
            snapshot = capture([document_path, meta_path, scene_path])
            recorded = recorded_stamp(entry, document_path) if existed else None
            actor_id = self.access.referenced_actor_id(current_user)
            content = json_bytes(document)
            if create_only:
                # Hors compensation : si un autre processus l'a créé entre-temps, ses fichiers restent.
                try:
                    create_file(document_path, content)
                except FileExistsError as exc:
                    self.access.require_edit(document_id, current_user, document_path)
                    raise self._conflict(base_dir, document_id, current_user) from exc
            with restored_on_failure(snapshot, f"persistance du dialogue {document_id}"):
                if not create_only:
                    replace_file(document_path, content)
                if scene is not None:
                    replace_file(scene_path, json_bytes(scene))
                elif has_scene or not existed:
                    unlink_with_retry(scene_path)
                replace_file(
                    meta_path,
                    meta_bytes(
                        new_revision, created_at, save_id, recovered_revision, recovered_from or None
                    ),
                )
                if entry is not None:
                    self._repository.update_after_write(document_id, actor_id)
                elif not existed:
                    self._repository.create(
                        document_id=document_id,
                        owner_id=actor_id,
                        storage_path=document_path,
                        last_modified_by=actor_id,
                    )
            self.history.keep_replaced_document(
                base_dir,
                document_id,
                snapshot,
                document,
                scene,
                has_scene,
                recorded,
                version_origin,
            )
            self._index_document(document_id, document)
            if self._audit_log_service is not None:
                self._audit_log_service.log_dialogue_saved(
                    document_id,
                    current_user,
                    revision=new_revision,
                    created=not existed,
                )
            return new_revision

    def _revision_after(
        self,
        base_dir: Path,
        document_id: str,
        client_revision: int,
        current_user: Mapping[str, object],
        *,
        on_disk: bool,
        create_only: bool,
        after_save_id: str | None,
    ) -> int:
        """Révision qui suit celle d'un document connu, ou le refus de l'écrire.

        À appeler sous le verrou de l'écriture : entre ce contrôle et elle, rien ne doit passer.
        """
        self.access.require_edit(document_id, current_user, base_dir / f"{document_id}.json")
        if not on_disk:
            if create_only:
                raise DialogueRevisionConflictError(payload=empty_document(), revision=1)
            raise DialogueNotFoundError(document_id)
        meta_path = base_dir / f"{document_id}.meta"
        revision = read_revision(meta_path)
        guessed_wrong = after_save_id is not None and after_save_id != read_meta_text(
            meta_path, "save_id"
        )
        if create_only or client_revision != revision or guessed_wrong:
            raise self._conflict(base_dir, document_id, current_user)
        return revision + 1

    def _conflict(
        self, base_dir: Path, document_id: str, current_user: Mapping[str, object]
    ) -> DialogueRevisionConflictError:
        """Refus qui rend au client l'état présent."""
        current = self.read_document(base_dir, document_id, current_user)
        return DialogueRevisionConflictError(
            payload=current.document,
            revision=current.revision,
            scene=current.scene,
            save_id=current.save_id,
            recovered_revision=current.recovered_revision,
            recovered_from_revision=current.recovered_from_revision,
        )

    def _index_document(self, document_id: str, document: dict[str, object]) -> None:
        """Met la recherche à jour ; un échec n'atteint jamais l'enregistrement."""
        if self._dialogue_index_service is None:
            return
        try:
            self._dialogue_index_service.index_document(document_id, document)
        except Exception:
            logger.exception("Échec d'indexation de %s pour la recherche", document_id)

    def read_layout(
        self,
        document_base_dir: Path,
        layout_base_dir: Path,
        document_id: str,
        current_user: Mapping[str, object],
    ) -> PersistedLayout:
        """Lit un layout après contrôle d'accès."""
        with self._lock:
            if not scene_exists(document_base_dir, document_id):
                raise DialogueNotFoundError(document_id)
            self.access.require_access(
                document_id,
                current_user,
                document_base_dir / f"{document_id}.json",
            )
            if is_sample_scene(document_id):
                return PersistedLayout(layout=read_sample_scene().layout, revision=1)
            path, meta_path = layout_paths(layout_base_dir, document_id)
            if not path.exists():
                raise LayoutNotSavedError(document_id)
            layout = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(layout, dict):
                raise ValueError("Le layout persisté doit être un objet")
            return PersistedLayout(layout=layout, revision=read_revision(meta_path))

    def write_layout(
        self,
        document_base_dir: Path,
        layout_base_dir: Path,
        document_id: str,
        layout: dict[str, object],
        client_revision: int,
        current_user: Mapping[str, object],
    ) -> int:
        """Écrit un layout révisionné et actualise l'index existant."""
        with self._lock:
            self.access.require_edit(
                document_id,
                current_user,
                document_base_dir / f"{document_id}.json",
            )
            if not (document_base_dir / f"{document_id}.json").exists():
                raise DialogueNotFoundError(document_id)
            layout_path, meta_path = layout_paths(layout_base_dir, document_id)
            if layout_path.exists():
                current_revision = read_revision(meta_path)
                if client_revision != current_revision:
                    current = self.read_layout(
                        document_base_dir,
                        layout_base_dir,
                        document_id,
                        current_user,
                    )
                    raise DialogueRevisionConflictError(
                        payload=current.layout,
                        revision=current.revision,
                    )
                new_revision = current_revision + 1
            else:
                if client_revision != 1:
                    raise DialogueRevisionConflictError(payload={}, revision=1)
                new_revision = 1

            document_path = document_base_dir / f"{document_id}.json"
            recorded = recorded_stamp(
                self._repository.find_by_document_id(document_id), document_path
            )
            snapshot = capture([layout_path, meta_path])
            with restored_on_failure(snapshot, f"persistance du layout {document_id}"):
                replace_file(layout_path, json_bytes(layout))
                replace_file(meta_path, meta_bytes(new_revision))
                self._repository.update_after_write(
                    document_id,
                    self.access.referenced_actor_id(current_user),
                )
            self.history.keep_replaced_layout(
                document_base_dir, document_id, snapshot[layout_path], layout, recorded
            )
            return new_revision

    def _release_reused_name(
        self, document_id: str, document_path: Path, current_user: Mapping[str, object]
    ) -> None:
        """Une scène naît sous un nom déjà porté : son auteur n'hérite pas des prompts de l'ancienne.

        Hors du verrou des scènes : relire l'usage ne doit pas retenir un enregistrement.
        """
        if self._release_name is None or document_path.exists():
            return
        if self._repository.find_by_document_id(document_id) is not None:
            return
        username = str(current_user.get("username") or "") or None
        new_name = f"{document_id} (avant le {datetime.now(timezone.utc):%Y-%m-%d %H:%M:%S})"
        self._release_name(document_id, new_name, username)

    def delete_document(
        self,
        document_base_dir: Path,
        layout_base_dir: Path | None,
        document_id: str,
        current_user: Mapping[str, object],
        journal_base_dir: Path | None = None,
    ) -> None:
        """Supprime document, révisions, layout, journal, séquence, fiche et index en compensation.

        Les versions de la scène partent en dernier : elles ne reviendraient pas d'un échec.
        """
        with self._lock:
            document_path = document_base_dir / f"{document_id}.json"
            self.access.require_delete(document_id, current_user, document_path)
            if not document_path.exists():
                raise DialogueNotFoundError(document_id)
            paths: list[Path] = [
                document_path,
                document_base_dir / f"{document_id}.meta",
                document_base_dir / f"{document_id}.seq",
                scene_sheet_path(document_base_dir, document_id),
            ]
            if layout_base_dir is not None:
                paths.extend(layout_paths(layout_base_dir, document_id))
            if journal_base_dir is not None:
                paths.extend(edit_journal_paths(journal_base_dir, document_id))
            # L'effacement de l'index emporte les partages avec lui.
            shares = (
                self._shares_repository.list_for_document(document_id)
                if self._shares_repository is not None
                else []
            )
            snapshot = capture(paths)
            with restored_on_failure(snapshot, f"suppression du dialogue {document_id}"):
                for path in paths:
                    unlink_with_retry(path)
                self._repository.delete(document_id)
            self.history.drop(document_base_dir, document_id)
            if self._dialogue_index_service is not None:
                try:
                    self._dialogue_index_service.remove_document(document_id)
                except Exception:
                    logger.exception(
                        "Échec de retrait FTS après suppression de %s",
                        document_id,
                    )
            if self._audit_log_service is not None:
                self._audit_log_service.log_action(
                    action="dialogue.deleted",
                    target_type="dialogue",
                    target_id=document_id,
                    actor=current_user,
                )
                for share in shares:
                    self._audit_log_service.log_action(
                        action="dialogue.share.revoked",
                        target_type="share",
                        target_id=f"{document_id}:{share.user_id}",
                        actor=current_user,
                        metadata={
                            "document_id": document_id,
                            "revoked_user_id": share.user_id,
                            "reason": "dialogue_deleted",
                        },
                    )
