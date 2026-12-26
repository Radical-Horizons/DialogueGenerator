"""Lire une scène entière pour l'archiver, et la remettre depuis une archive (story 10.3).

La seule écriture qui ne vienne pas d'un éditeur : elle ne touche jamais à une scène présente, et
s'annule entière si une étape échoue.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping
from contextlib import nullcontext
from dataclasses import dataclass
from datetime import datetime, timezone
import logging
import os
from pathlib import Path
import threading
import time
from typing import TYPE_CHECKING, Literal

from services.dialogue_access import DialogueAccess, DialogueAccessDeniedError, is_guest
from services.repositories.sqlite.dialogues_index_repository import (
    DialogueIndexEntry,
    DialoguesIndexRepository,
)
from services.scene_files import (
    DIALOGUE_DIRECTORY,
    SceneFiles,
    capture,
    create_file,
    file_creation_time_iso,
    json_bytes,
    read_recorded_created_at,
    replace_file,
    restore,
    scene_companion_paths,
    versions_prefix,
    without_scene,
)
from services.scene_version_service import (
    SceneStamp,
    SceneState,
    SceneVersionService,
    is_version_filename,
    normalize_timestamp,
    parse_document,
    parse_object,
    scene_versions_dir,
)

if TYPE_CHECKING:
    from services.audit_log_service import AuditLogService

logger = logging.getLogger(__name__)


class SceneContentUnreadableError(ValueError):
    """Scène archivée au JSON illisible : aucune version ne peut en être tirée."""


@dataclass(frozen=True)
class RecoveredScene:
    """Ce qu'une récupération a fait ; ``owner_kept`` : la scène est à son propriétaire.

    Faux si le serveur ne le connaît pas : compte disparu, ou scène archivée sans propriétaire.
    """

    outcome: Literal["recreated", "version_added"]
    owner_kept: bool
    can_open: bool


def _recovered_meta(archived: bytes | None, defaults: Mapping[str, object]) -> bytes:
    """Sidecar d'un fichier récupéré, à une révision qu'aucun client n'a pu atteindre.

    La révision archivée est basse : l'onglet resté ouvert sur la scène d'avant l'a dépassée, et une
    écriture de plus tomberait un jour sur la sienne. L'horloge en millisecondes passe devant toutes.
    """
    known = parse_object(archived) or {}
    archived_revision = known.get("revision")
    if not isinstance(archived_revision, int):
        archived_revision = 1
    revision = 1 + max(time.time_ns() // 1_000_000, archived_revision)
    return json_bytes(
        {
            **defaults,
            # Déjà récupérée avant l'archive : la sienne reste, un onglet d'alors peut être encore ouvert.
            "recovered_from_revision": archived_revision,
            **known,
            "revision": revision,
            "recovered_revision": revision,
        }
    )


def _scene_file_path(base_dir: Path, relative: str) -> Path:
    """Chemin réel d'un fichier de scène ; ``Dialogue`` est ``base_dir``, quel que soit son nom."""
    directory, _, name = relative.partition("/")
    return (base_dir if directory == DIALOGUE_DIRECTORY else base_dir.parent / directory) / name


def _valid_timestamp(value: str | None, fallback: str) -> str:
    try:
        return normalize_timestamp(value or fallback)
    except ValueError:
        return normalize_timestamp(fallback)


def _parse_utc(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)


def _sqlite_timestamp(value: str) -> str:
    """Format de ``datetime('now')``, celui des autres lignes de l'index."""
    return _parse_utc(value).strftime("%Y-%m-%d %H:%M:%S")


class SceneRecoveryService:
    """Lit les fichiers d'une scène pour l'archive et la récupère depuis elle."""

    def __init__(
        self,
        repository: DialoguesIndexRepository,
        access: DialogueAccess,
        lock: threading.RLock,
        versions: SceneVersionService | None,
        index_document: Callable[[str, dict[str, object]], None],
        audit_log_service: AuditLogService | None,
    ) -> None:
        """Injecte ce que la récupération partage avec l'enregistrement.

        Args:
            repository: Index des scènes.
            access: Droits.
            lock: Verrou d'écriture des scènes.
            versions: Versions de scène ; ``None`` : une scène présente ne peut rien recevoir.
            index_document: Met la recherche à jour, sans jamais lever.
            audit_log_service: Journal d'audit.
        """
        self._repository = repository
        self._access = access
        self._lock = lock
        self._versions = versions
        self._index_document = index_document
        self._audit_log_service = audit_log_service

    def read_files(self, base_dir: Path, document_id: str) -> SceneFiles | None:
        """Lit une scène entière sous le verrou d'écriture, pour l'archiver.

        Args:
            base_dir: Dossier des documents (``Assets/Dialogue``).
            document_id: Identifiant du document.

        Returns:
            Ses fichiers en octets, ou ``None`` si elle vient d'être supprimée.
        """
        with self._lock:
            document_path = base_dir / f"{document_id}.json"
            if not document_path.exists():
                return None
            files: dict[str, bytes] = {}
            for relative in scene_companion_paths(document_id):
                path = _scene_file_path(base_dir, relative)
                if path.exists():
                    files[relative] = path.read_bytes()
            versions_dir = scene_versions_dir(base_dir, document_id)
            if versions_dir.is_dir():
                for path in sorted(versions_dir.iterdir()):
                    if is_version_filename(path.name):
                        files[f"{versions_prefix(document_id)}{path.name}"] = path.read_bytes()
            entry = self._repository.find_by_document_id(document_id)
            stat = document_path.stat()
            modified = datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat()
            created = (
                entry.created_at
                if entry is not None
                else read_recorded_created_at(base_dir, document_id)
            )
            return SceneFiles(
                document_id=document_id,
                files=files,
                owner_id=entry.owner_id if entry is not None else None,
                created_at=_valid_timestamp(created, file_creation_time_iso(stat)),
                updated_at=_valid_timestamp(
                    entry.updated_at if entry is not None else None, modified
                ),
            )

    def recover(
        self,
        base_dir: Path,
        archived: SceneFiles,
        version_name: str,
        current_user: Mapping[str, object],
    ) -> RecoveredScene:
        """Remet une scène archivée, sans jamais toucher à celle qui serait là.

        Absente : elle revient entière, chez son propriétaire (à défaut, chez l'acteur), avec ses
        dates et sans dernier auteur connu. Présente : l'état archivé s'ajoute à ses versions, sans
        droit d'édition requis.
        La présence se décide ici, sous verrou, à la création exclusive du fichier du dialogue.

        Raises:
            DialogueAccessDeniedError: Invité.
            SceneContentUnreadableError: Scène présente et contenu archivé illisible.
        """
        document_id = archived.document_id
        with self._lock:
            if is_guest(current_user):
                raise DialogueAccessDeniedError(f"Récupération refusée pour {document_id}")
            document_path = base_dir / f"{document_id}.json"
            if document_path.exists():
                self._add_archived_version(base_dir, archived, version_name)
                outcome: Literal["recreated", "version_added"] = "version_added"
                owner_kept = True
            else:
                try:
                    owner_kept = self._recreate_scene(base_dir, archived, current_user)
                    outcome = "recreated"
                except FileExistsError:
                    if not document_path.exists():
                        raise
                    # Un autre processus vient de la créer.
                    self._add_archived_version(base_dir, archived, version_name)
                    outcome, owner_kept = "version_added", True
            document = parse_document(archived.document) if outcome == "recreated" else None
            if document is not None:
                self._index_document(document_id, document)
            if self._audit_log_service is not None:
                self._audit_log_service.log_action(
                    action="dialogue.recovered",
                    target_type="dialogue",
                    target_id=document_id,
                    actor=current_user,
                    metadata={"outcome": outcome, "from": version_name},
                )
            return RecoveredScene(
                outcome=outcome,
                owner_kept=owner_kept,
                can_open=self._access.capabilities(document_id, current_user, document_path).can_read,
            )

    def _add_archived_version(
        self, base_dir: Path, archived: SceneFiles, version_name: str
    ) -> None:
        document_id = archived.document_id
        document = parse_document(archived.document)
        if document is None or not isinstance(document.get("nodes"), list):
            raise SceneContentUnreadableError(document_id)
        if self._versions is None:
            raise RuntimeError("Versions de scène indisponibles")
        _, _, _, scene, layout, *_ = scene_companion_paths(document_id)
        self._versions.add_backup(
            base_dir,
            document_id,
            SceneState(
                without_scene(document),
                parse_object(archived.files.get(scene)),
                parse_object(archived.files.get(layout)),
            ),
            SceneStamp(archived.updated_at, None),
            version_name,
        )

    def _recreate_scene(
        self,
        base_dir: Path,
        archived: SceneFiles,
        current_user: Mapping[str, object],
    ) -> bool:
        """Écrit fichiers, versions puis index ; tout ou rien. Vrai si le propriétaire est gardé.

        Raises:
            FileExistsError: Le dialogue existe finalement ; rien n'a été écrit.
        """
        document_id = archived.document_id
        document_path, *companions = (
            _scene_file_path(base_dir, relative)
            for relative in scene_companion_paths(document_id)
        )
        files = dict(archived.files)
        dialogue, meta, _, _, layout, layout_meta, journal, journal_meta = scene_companion_paths(
            document_id
        )
        for content_path, sidecar, defaults in (
            (dialogue, meta, {"created_at": archived.created_at}),
            (layout, layout_meta, {}),
            (journal, journal_meta, {}),
        ):
            if content_path in files:
                files[sidecar] = _recovered_meta(files.get(sidecar), defaults)
        contents = {
            _scene_file_path(base_dir, relative): files.get(relative)
            for relative in scene_companion_paths(document_id)
        }
        prefix = versions_prefix(document_id)
        versions = {
            relative.removeprefix(prefix): content
            for relative, content in archived.files.items()
            if relative.startswith(prefix)
        }
        owner_kept = archived.owner_id is not None and self._repository.user_exists(
            archived.owner_id
        )
        owner_id = archived.owner_id if owner_kept else self._access.referenced_actor_id(current_user)
        snapshot = capture(companions)
        create_file(document_path, archived.document)
        try:
            for path in companions:
                content = contents[path]
                if content is None:
                    path.unlink(missing_ok=True)
                else:
                    replace_file(path, content)
            # La bibliothèque trie et date les scènes d'après le fichier.
            modified = _parse_utc(archived.updated_at).timestamp()
            os.utime(document_path, (modified, modified))
            installing = (
                self._versions.installing(base_dir, document_id, versions)
                if self._versions is not None
                else nullcontext()
            )
            with installing:
                # En dernier : rien ne reste à défaire dans l'index si une étape d'avant échoue.
                self._repository.put(
                    DialogueIndexEntry(
                        document_id=document_id,
                        owner_id=owner_id,
                        storage_path=str(document_path),
                        last_modified_by=None,
                        created_at=_sqlite_timestamp(archived.created_at),
                        updated_at=_sqlite_timestamp(archived.updated_at),
                    )
                )
        except BaseException:
            document_path.unlink(missing_ok=True)
            restore(snapshot)
            logger.exception("Compensation après échec de récupération de %s", document_id)
            raise
        return owner_kept
