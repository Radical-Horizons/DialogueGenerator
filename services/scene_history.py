"""Versions d'une scène telles que l'enregistrement les alimente et que l'auteur les consulte.

``SceneVersionService`` sait quand garder et quoi élaguer ; ce module y joint ce qu'il ignore : le
verrou d'écriture, les droits, et l'état qu'un enregistrement vient de remplacer.
"""

from __future__ import annotations

from collections.abc import Mapping
from datetime import datetime, timezone
import logging
from pathlib import Path
import threading

from services.dialogue_access import DialogueAccess, DialogueAccessDeniedError, is_guest
from services.repositories.sqlite.dialogues_index_repository import (
    DialogueIndexEntry,
    DialoguesIndexRepository,
)
from services.sample_scene import is_sample_scene
from services.scene_files import (
    LAYOUT_DIRECTORY,
    DialogueNotFoundError,
    layout_paths,
    read_scene_sheet,
    scene_exists,
    scene_sheet_path,
    without_scene,
)
from services.scene_version_service import (
    RequestedOrigin,
    SceneStamp,
    SceneState,
    SceneVersion,
    SceneVersionService,
    normalize_timestamp,
    parse_document,
    parse_object,
)

logger = logging.getLogger(__name__)


def recorded_stamp(entry: DialogueIndexEntry | None, document_path: Path) -> SceneStamp | None:
    """Date et auteur de l'état présent, lus avant de le remplacer."""
    try:
        if entry is not None:
            return SceneStamp(normalize_timestamp(entry.updated_at), entry.last_modified_by)
        modified = datetime.fromtimestamp(document_path.stat().st_mtime, tz=timezone.utc)
        return SceneStamp(normalize_timestamp(modified.isoformat()), None)
    except (OSError, ValueError):
        logger.warning("Date de modification illisible : %s", document_path, exc_info=True)
        return None


class SceneHistory:
    """Garde l'état remplacé par chaque enregistrement ; liste, lit et nomme les versions."""

    def __init__(
        self,
        repository: DialoguesIndexRepository,
        access: DialogueAccess,
        lock: threading.RLock,
        versions: SceneVersionService | None,
    ) -> None:
        """Injecte l'index, les droits, le verrou d'écriture des scènes et les règles de versions.

        Sans ``versions``, aucune version n'est gardée et toute lecture lève ``DialogueNotFoundError``.
        """
        self._repository = repository
        self._access = access
        self._lock = lock
        self._versions = versions

    def keep_replaced_document(
        self,
        base_dir: Path,
        document_id: str,
        snapshot: Mapping[Path, bytes | None],
        document: dict[str, object],
        scene: dict[str, object] | None,
        has_scene: bool,
        recorded: SceneStamp | None,
        origin: RequestedOrigin | None,
    ) -> None:
        """Confie l'état remplacé aux versions ; un échec n'atteint jamais l'enregistrement."""
        if self._versions is None:
            return
        try:
            replaced = snapshot[base_dir / f"{document_id}.json"]
            if replaced is None:
                # Document neuf : un dossier resté là appartient à une scène disparue.
                self._versions.delete_versions(base_dir, document_id)
                return
            before = parse_document(replaced)
            if recorded is None or before is None:
                return
            before_scene = parse_object(snapshot[scene_sheet_path(base_dir, document_id)])
            layout_path, _ = layout_paths(base_dir.parent / LAYOUT_DIRECTORY, document_id)
            layout = parse_object(layout_path.read_bytes() if layout_path.exists() else None)
            self._versions.after_document_write(
                base_dir,
                document_id,
                SceneState(without_scene(before), before_scene, layout),
                document,
                scene if has_scene else before_scene,
                recorded,
                origin,
            )
        except Exception:
            logger.exception("Version de scène non gardée pour %s", document_id)

    def keep_replaced_layout(
        self,
        base_dir: Path,
        document_id: str,
        previous: bytes | None,
        layout: dict[str, object],
        recorded: SceneStamp | None,
    ) -> None:
        """Pendant de ``keep_replaced_document`` pour les positions."""
        if self._versions is None or recorded is None:
            return
        try:
            document = parse_document((base_dir / f"{document_id}.json").read_bytes())
            if document is None:
                return
            before = SceneState(
                without_scene(document),
                read_scene_sheet(base_dir, document_id),
                parse_object(previous),
            )
            self._versions.after_layout_write(base_dir, document_id, before, layout, recorded)
        except Exception:
            logger.exception("Version de scène non gardée pour %s", document_id)

    def drop(self, base_dir: Path, document_id: str) -> None:
        """Supprime les versions d'une scène supprimée ; un échec n'annule pas la suppression."""
        if self._versions is None:
            return
        try:
            self._versions.delete_versions(base_dir, document_id)
        except OSError:
            logger.exception("Versions de scène non supprimées pour %s", document_id)

    def _require_versions(
        self, base_dir: Path, document_id: str
    ) -> tuple[SceneVersionService, Path]:
        """Service des versions d'un document présent sur le disque."""
        document_path = base_dir / f"{document_id}.json"
        if self._versions is None or not scene_exists(base_dir, document_id):
            raise DialogueNotFoundError(document_id)
        return self._versions, document_path

    def list_versions(
        self,
        base_dir: Path,
        document_id: str,
        current_user: Mapping[str, object],
    ) -> tuple[SceneStamp | None, list[SceneVersion]]:
        """Dernière modification de la scène (auteur en clair) et ses versions, récentes d'abord."""
        with self._lock:
            versions, document_path = self._require_versions(base_dir, document_id)
            self._access.require_access(document_id, current_user, document_path)
            if is_sample_scene(document_id):
                return None, []
            recorded = recorded_stamp(
                self._repository.find_by_document_id(document_id), document_path
            )
            current = None
            if recorded is not None:
                stamp = versions.current_stamp(base_dir, document_id, recorded)
                current = SceneStamp(stamp.at, versions.username_of(stamp.by))
            return current, versions.list_versions(base_dir, document_id)

    def read_version(
        self,
        base_dir: Path,
        document_id: str,
        version_id: str,
        current_user: Mapping[str, object],
    ) -> tuple[SceneVersion, SceneState]:
        """Lit une version entière après contrôle de lecture.

        Raises:
            SceneVersionNotFoundError: Version inconnue de cette scène.
            SceneVersionUnreadableError: Fichier absent ou abîmé.
        """
        with self._lock:
            versions, document_path = self._require_versions(base_dir, document_id)
            self._access.require_access(document_id, current_user, document_path)
            return versions.read_version(base_dir, document_id, version_id)

    def name_version(
        self,
        base_dir: Path,
        document_id: str,
        version_id: str,
        name: str | None,
        current_user: Mapping[str, object],
    ) -> SceneVersion:
        """Nomme une version (ou retire son nom) après contrôle d'écriture.

        Raises:
            SceneVersionNotFoundError: Version inconnue de cette scène.
        """
        with self._lock:
            if is_guest(current_user):
                raise DialogueAccessDeniedError(
                    f"Écriture refusée pour le dialogue {document_id}"
                )
            versions, document_path = self._require_versions(base_dir, document_id)
            self._access.require_edit(document_id, current_user, document_path)
            return versions.name_version(base_dir, document_id, version_id, name)
