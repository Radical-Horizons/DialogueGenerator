"""Autorité unique pour l'accès et les mutations des documents dialogue."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import json
import logging
import os
from pathlib import Path
import threading
from typing import TYPE_CHECKING, Mapping
from uuid import uuid4

from services.atomic_io import replace_with_retry, unlink_with_retry
from services.repositories.sqlite.dialogue_shares_repository import (
    DialogueSharesRepository,
)
from services.repositories.sqlite.dialogues_index_repository import (
    DialogueIndexEntry,
    DialoguesIndexRepository,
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

if TYPE_CHECKING:
    from services.audit_log_service import AuditLogService
    from services.dialogue_index_service import DialogueIndexService

logger = logging.getLogger(__name__)

# La fiche de scène voyage avec le document dans le contrat HTTP, jamais dans son fichier :
# le fichier du dialogue est celui qui part dans le jeu.
SCENE_KEY = "scene"
SCENE_DIRECTORY = "Scenes"
LAYOUT_DIRECTORY = "Layouts"


def scene_sheet_path(base_dir: Path, document_id: str) -> Path:
    """Chemin du compagnon de fiche de scène, frère du dossier des dialogues.

    Args:
        base_dir: Dossier des documents (``Assets/Dialogue``).
        document_id: Identifiant du document (stem du fichier).

    Returns:
        ``<base_dir>/../Scenes/{document_id}.scene.json``.
    """
    return base_dir.parent / SCENE_DIRECTORY / f"{document_id}.scene.json"


def without_scene(document: dict[str, object]) -> dict[str, object]:
    """Retourne le document sans sa fiche de scène, sans modifier l'original."""
    if SCENE_KEY not in document:
        return document
    return {key: value for key, value in document.items() if key != SCENE_KEY}


def file_creation_time_iso(stat_result: os.stat_result) -> str:
    """Retourne une date de création fichier ISO UTC.

    Utilise ``st_birthtime`` quand la plateforme l'expose ; sinon le plus ancien de
    ``st_ctime`` / ``st_mtime`` (``st_ctime`` n'est pas la date de création sous Linux).

    Args:
        stat_result: Résultat de ``Path.stat()``.

    Returns:
        Date de création approximative au format ISO-8601 UTC.
    """
    birthtime = getattr(stat_result, "st_birthtime", None)
    ctime = getattr(stat_result, "st_ctime", 0.0)
    mtime = getattr(stat_result, "st_mtime", ctime)
    timestamp = birthtime if birthtime is not None else min(ctime, mtime)
    return datetime.fromtimestamp(timestamp, tz=timezone.utc).isoformat()


class DialogueAccessDeniedError(PermissionError):
    """Signale qu'un utilisateur ne possède pas le dialogue demandé."""


class DialogueNotFoundError(FileNotFoundError):
    """Signale l'absence d'un document ou d'un layout."""


@dataclass(frozen=True)
class DialogueRevisionConflictError(Exception):
    """Porte l'état serveur lors d'un conflit de révision."""

    payload: dict[str, object]
    revision: int
    scene: dict[str, object] | None = None


@dataclass(frozen=True)
class DialogueCapabilities:
    """Capacités calculées par l'autorité d'accès."""

    can_read: bool
    can_edit: bool
    can_delete: bool
    is_owner: bool


@dataclass(frozen=True)
class PersistedDocument:
    """Document canonique lu avec révision et capacités."""

    document: dict[str, object]
    revision: int
    was_legacy_list: bool
    capabilities: DialogueCapabilities
    scene: dict[str, object] | None = None


@dataclass(frozen=True)
class PersistedLayout:
    """Layout lu avec sa révision."""

    layout: dict[str, object]
    revision: int


@dataclass(frozen=True)
class PersistedEditJournal:
    """Journal d'édition lu avec sa révision propre (A12)."""

    journal: dict[str, object]
    revision: int


def edit_journal_paths(journal_base_dir: Path, document_id: str) -> tuple[Path, Path]:
    """Chemins du journal d'édition et de son sidecar de révision.

    Args:
        journal_base_dir: Dossier des journaux (``Assets/Journal``).
        document_id: Identifiant du document.

    Returns:
        ``({id}.journal.json, {id}.journal.meta)``.
    """
    return (
        journal_base_dir / f"{document_id}.journal.json",
        journal_base_dir / f"{document_id}.journal.meta",
    )


def empty_edit_journal() -> dict[str, object]:
    """Journal d'un dialogue qui n'en a pas encore."""
    return {"entries": {}}


@dataclass(frozen=True)
class DialogueListingIndexFields:
    """Champs d'index utiles au listing bibliothèque (Story 8.1 / 8.3)."""

    created_at: str | None
    owner_id: str | None


class DocumentPersistenceService:
    """Centralise RBAC, révisions, fichiers et index SQLite."""

    def __init__(
        self,
        repository: DialoguesIndexRepository,
        shares_repository: DialogueSharesRepository | None = None,
        audit_log_service: "AuditLogService | None" = None,
        dialogue_index_service: "DialogueIndexService | None" = None,
        scene_versions: SceneVersionService | None = None,
    ) -> None:
        """Initialise le service avec l'index et les partages injectés.

        Sans ``scene_versions``, aucune version de scène n'est gardée.
        """
        self._repository = repository
        self._shares_repository = shares_repository
        self._audit_log_service = audit_log_service
        self._dialogue_index_service = dialogue_index_service
        self._scene_versions = scene_versions
        self._lock = threading.RLock()

    @staticmethod
    def _actor_id(current_user: Mapping[str, object]) -> str:
        """Retourne l'identifiant stable de l'acteur."""
        actor_id = str(current_user.get("id") or "").strip()
        if not actor_id:
            raise DialogueAccessDeniedError("Utilisateur sans identifiant stable")
        return actor_id

    @staticmethod
    def _is_admin(current_user: Mapping[str, object]) -> bool:
        """Indique si l'acteur est un administrateur actif."""
        return (
            current_user.get("role") == "admin"
            and current_user.get("is_active") is True
        )

    @staticmethod
    def _is_guest(current_user: Mapping[str, object]) -> bool:
        """Indique si l'acteur est une session invité JWT (hors table users)."""
        return current_user.get("role") == "guest"

    @staticmethod
    def _normalized_path(path: Path | str) -> str:
        """Normalise un chemin pour une comparaison fiable sous Windows."""
        return os.path.normcase(str(Path(path).resolve()))

    def _referenced_actor_id(
        self,
        current_user: Mapping[str, object],
    ) -> str | None:
        """Retourne un acteur référençable, avec bypass admin local nullable."""
        actor_id = self._actor_id(current_user)
        if self._repository.user_exists(actor_id):
            return actor_id
        if self._is_admin(current_user):
            return None
        raise DialogueAccessDeniedError("Utilisateur absent du référentiel SQLite")

    def capabilities(
        self,
        document_id: str,
        current_user: Mapping[str, object],
        document_path: Path | None = None,
    ) -> DialogueCapabilities:
        """Calcule les capacités owner/admin/guest/co-éditeur sans divulguer le propriétaire."""
        if self._is_guest(current_user):
            return DialogueCapabilities(
                can_read=True,
                can_edit=False,
                can_delete=False,
                is_owner=False,
            )
        actor_id = self._actor_id(current_user)
        entry = self._repository.find_by_document_id(document_id)
        path_matches = (
            entry is None
            or document_path is None
            or self._normalized_path(entry.storage_path)
            == self._normalized_path(document_path)
        )
        is_owner = (
            path_matches
            and entry is not None
            and entry.owner_id == actor_id
        )
        if path_matches and (self._is_admin(current_user) or is_owner):
            return DialogueCapabilities(
                can_read=True,
                can_edit=True,
                can_delete=True,
                is_owner=is_owner,
            )
        is_shared_writer = (
            path_matches
            and entry is not None
            and self._shares_repository is not None
            and self._shares_repository.has_writer_share(document_id, actor_id)
        )
        if is_shared_writer:
            return DialogueCapabilities(
                can_read=True,
                can_edit=True,
                can_delete=False,
                is_owner=False,
            )
        return DialogueCapabilities(
            can_read=False,
            can_edit=False,
            can_delete=False,
            is_owner=False,
        )

    def require_access(
        self,
        document_id: str,
        current_user: Mapping[str, object],
        document_path: Path | None = None,
    ) -> DialogueCapabilities:
        """Autorise la lecture pour le propriétaire, un admin ou un invité."""
        capabilities = self.capabilities(document_id, current_user, document_path)
        if not capabilities.can_read:
            raise DialogueAccessDeniedError(
                f"Accès refusé au dialogue {document_id}"
            )
        return capabilities

    def is_registered(self, document_id: str) -> bool:
        """Vrai si le dialogue a déjà été enregistré (il a donc un propriétaire)."""
        return self._repository.find_by_document_id(document_id) is not None

    def require_edit(
        self,
        document_id: str,
        current_user: Mapping[str, object],
        document_path: Path | None = None,
    ) -> DialogueCapabilities:
        """Autorise une mutation d'édition (owner/admin/co-éditeur writer)."""
        capabilities = self.require_access(document_id, current_user, document_path)
        if not capabilities.can_edit:
            raise DialogueAccessDeniedError(
                f"Écriture refusée pour le dialogue {document_id}"
            )
        return capabilities

    def require_delete(
        self,
        document_id: str,
        current_user: Mapping[str, object],
        document_path: Path | None = None,
    ) -> DialogueCapabilities:
        """Autorise uniquement la suppression (owner/admin, pas co-éditeur)."""
        capabilities = self.require_access(document_id, current_user, document_path)
        if not capabilities.can_delete:
            raise DialogueAccessDeniedError(
                f"Suppression refusée pour le dialogue {document_id}"
            )
        return capabilities

    def can_list(
        self,
        document_id: str,
        current_user: Mapping[str, object],
        document_path: Path,
    ) -> bool:
        """Indique si le dialogue peut apparaître dans la bibliothèque."""
        return self.capabilities(
            document_id,
            current_user,
            document_path,
        ).can_read

    def get_listing_index_fields(self, document_id: str) -> DialogueListingIndexFields:
        """Retourne created_at et owner_id indexés en une seule lecture.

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
        )

    @staticmethod
    def read_recorded_created_at(base_dir: Path, document_id: str) -> str | None:
        """Retourne la date de création conservée dans le sidecar ``.meta``.

        Un document non indexé n'a que son fichier pour dater sa création ; or chaque
        écriture le remplace (écriture atomique) et remet sa date système à zéro. Le
        sidecar garde donc la date d'origine, relevée avant la première réécriture.

        Args:
            base_dir: Dossier des documents.
            document_id: Identifiant du document (stem du fichier).

        Returns:
            Date ISO conservée, ou ``None`` si le sidecar n'en porte pas.
        """
        meta_path = base_dir / f"{document_id}.meta"
        if not meta_path.exists():
            return None
        try:
            payload = json.loads(meta_path.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            return None
        created_at = payload.get("created_at") if isinstance(payload, dict) else None
        return created_at if isinstance(created_at, str) and created_at else None

    def get_created_at(self, document_id: str) -> str | None:
        """Retourne la date de création indexée d'un document, si disponible.

        Args:
            document_id: Identifiant du document (stem du fichier).

        Returns:
            La date de création ISO issue de ``dialogues_index`` si le document
            est indexé, sinon ``None`` (fichier historique non indexé).
        """
        return self.get_listing_index_fields(document_id).created_at

    @staticmethod
    def _read_revision(path: Path) -> int:
        """Lit une révision sidecar, avec repli historique à 1."""
        if not path.exists():
            return 1
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
            return int(payload.get("revision", 1))
        except (json.JSONDecodeError, OSError, TypeError, ValueError):
            return 1

    @staticmethod
    def _meta_bytes(revision: int, created_at: str | None = None) -> bytes:
        """Sérialise un sidecar de révision, avec la date de création si connue."""
        payload: dict[str, object] = {
            "revision": revision,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        if created_at:
            payload["created_at"] = created_at
        return json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")

    @staticmethod
    def _document_bytes(document: dict[str, object]) -> bytes:
        """Sérialise le document canonique en UTF-8."""
        return json.dumps(document, ensure_ascii=False, indent=2).encode("utf-8")

    @staticmethod
    def _replace_file(path: Path, content: bytes) -> None:
        """Remplace atomiquement un fichier sur Windows et POSIX."""
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_name(f".{path.name}.{uuid4().hex}.tmp")
        try:
            temporary.write_bytes(content)
            replace_with_retry(temporary, path)
        finally:
            temporary.unlink(missing_ok=True)

    @staticmethod
    def _create_file(path: Path, content: bytes) -> None:
        """Crée un fichier sans écrasement, même en présence de concurrence."""
        path.parent.mkdir(parents=True, exist_ok=True)
        descriptor = os.open(
            path,
            os.O_CREAT | os.O_EXCL | os.O_WRONLY,
            0o666,
        )
        try:
            with os.fdopen(descriptor, "wb") as stream:
                stream.write(content)
                stream.flush()
                os.fsync(stream.fileno())
        except BaseException:
            path.unlink(missing_ok=True)
            raise

    @staticmethod
    def _snapshot(paths: list[Path]) -> dict[Path, bytes | None]:
        """Capture les fichiers avant mutation pour compensation."""
        return {path: path.read_bytes() if path.exists() else None for path in paths}

    def _restore(self, snapshot: dict[Path, bytes | None]) -> None:
        """Restaure exactement un snapshot de fichiers."""
        for path, content in snapshot.items():
            if content is None:
                path.unlink(missing_ok=True)
            else:
                self._replace_file(path, content)

    @staticmethod
    def _read_scene(path: Path) -> dict[str, object] | None:
        """Lit la fiche de scène ; ``None`` si absente ou illisible."""
        if not path.exists():
            return None
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            logger.warning("Fiche de scène illisible : %s", path, exc_info=True)
            return None
        if not isinstance(payload, dict):
            logger.warning("Fiche de scène ignorée (objet attendu) : %s", path)
            return None
        return payload

    def read_scene_sheet(
        self, base_dir: Path, document_id: str
    ) -> dict[str, object] | None:
        """Fiche de scène d'un document, sans contrôle d'accès (l'appelant l'a fait).

        Args:
            base_dir: Dossier des documents (``Assets/Dialogue``).
            document_id: Identifiant du document (stem du fichier).

        Returns:
            La fiche, ou ``None`` si elle est absente ou illisible.
        """
        return self._read_scene(scene_sheet_path(base_dir, document_id))

    def read_document(
        self,
        base_dir: Path,
        document_id: str,
        current_user: Mapping[str, object],
    ) -> PersistedDocument:
        """Lit le document source de vérité après contrôle d'accès."""
        with self._lock:
            path = base_dir / f"{document_id}.json"
            capabilities = self.require_access(
                document_id,
                current_user,
                path,
            )
            if not path.exists():
                raise DialogueNotFoundError(document_id)
            raw = json.loads(path.read_text(encoding="utf-8"))
            was_legacy_list = isinstance(raw, list)
            document = (
                {"schemaVersion": "1.1.0", "nodes": raw}
                if was_legacy_list
                else raw
            )
            if not isinstance(document, dict):
                raise ValueError("Le document persisté doit être un objet ou une liste")
            return PersistedDocument(
                document=without_scene(document),
                revision=self._read_revision(base_dir / f"{document_id}.meta"),
                was_legacy_list=was_legacy_list,
                capabilities=capabilities,
                scene=self._read_scene(scene_sheet_path(base_dir, document_id)),
            )

    def write_document(
        self,
        base_dir: Path,
        document_id: str,
        document: dict[str, object],
        client_revision: int,
        current_user: Mapping[str, object],
        sequence: int | None = None,
        create_only: bool = False,
        must_exist: bool = False,
        version_origin: RequestedOrigin | None = None,
    ) -> int:
        """Écrit document, révision et séquence puis indexe après succès fichier.

        L'état remplacé est gardé comme version de la scène si une règle le demande
        (``SceneVersionService``) ; ``version_origin`` dit ce qui le remplace quand le contenu
        seul ne le montre pas.

        ``must_exist`` : le client édite un document qu'il a lu sur le serveur ; s'il a
        disparu (supprimé), lever ``DialogueNotFoundError`` plutôt que le recréer.

        La clé ``scene`` est rangée dans le compagnon ``Scenes/{id}.scene.json`` et
        retirée du fichier du dialogue : absente, la fiche est inchangée ; ``None``,
        elle est supprimée. Une création sans fiche efface un compagnon orphelin.

        Raises:
            ValueError: ``scene`` n'est ni un objet ni ``None``.
        """
        has_scene = SCENE_KEY in document
        scene = document.get(SCENE_KEY)
        if scene is not None and not isinstance(scene, dict):
            raise ValueError("La fiche de scène doit être un objet")
        document = without_scene(document)
        with self._lock:
            document_path = base_dir / f"{document_id}.json"
            meta_path = base_dir / f"{document_id}.meta"
            sequence_path = base_dir / f"{document_id}.seq"
            existed = document_path.exists()
            entry = self._repository.find_by_document_id(document_id)
            if existed or entry is not None:
                self.require_edit(document_id, current_user, document_path)
                if create_only:
                    if existed:
                        current = self.read_document(
                            base_dir,
                            document_id,
                            current_user,
                        )
                        raise DialogueRevisionConflictError(
                            payload=current.document,
                            revision=current.revision,
                            scene=current.scene,
                        )
                    raise DialogueRevisionConflictError(
                        payload={"schemaVersion": "1.1.0", "nodes": []},
                        revision=1,
                    )
                if entry is not None and not existed:
                    raise DialogueNotFoundError(document_id)
                current_revision = self._read_revision(meta_path)
                if client_revision != current_revision:
                    current = self.read_document(base_dir, document_id, current_user)
                    raise DialogueRevisionConflictError(
                        payload=current.document,
                        revision=current.revision,
                        scene=current.scene,
                    )
                new_revision = current_revision + 1
            else:
                if self._is_guest(current_user):
                    raise DialogueAccessDeniedError(
                        f"Écriture refusée pour le dialogue {document_id}"
                    )
                if must_exist or client_revision != 1:
                    # Une révision > 1 désigne un document qui a existé : il a été supprimé.
                    raise DialogueNotFoundError(document_id)
                new_revision = 1

            created_at = self.read_recorded_created_at(base_dir, document_id)
            if created_at is None:
                created_at = (
                    file_creation_time_iso(document_path.stat())
                    if existed
                    else datetime.now(timezone.utc).isoformat()
                )

            scene_path = scene_sheet_path(base_dir, document_id)
            snapshot_paths = [meta_path, sequence_path, scene_path]
            if not create_only:
                snapshot_paths.insert(0, document_path)
            snapshot = self._snapshot(snapshot_paths)
            recorded = self._recorded_stamp(entry, document_path) if existed else None
            actor_id = self._referenced_actor_id(current_user)
            created_document = False
            try:
                if create_only:
                    try:
                        self._create_file(
                            document_path,
                            self._document_bytes(document),
                        )
                    except FileExistsError as exc:
                        self.require_edit(
                            document_id,
                            current_user,
                            document_path,
                        )
                        current = self.read_document(
                            base_dir,
                            document_id,
                            current_user,
                        )
                        raise DialogueRevisionConflictError(
                            payload=current.document,
                            revision=current.revision,
                            scene=current.scene,
                        ) from exc
                    created_document = True
                else:
                    self._replace_file(document_path, self._document_bytes(document))
                if scene is not None:
                    self._replace_file(scene_path, self._document_bytes(scene))
                elif has_scene or not existed:
                    unlink_with_retry(scene_path)
                self._replace_file(meta_path, self._meta_bytes(new_revision, created_at))
                if sequence is not None:
                    self._replace_file(sequence_path, f"{sequence}\n".encode("utf-8"))
                if entry is not None:
                    self._repository.update_after_write(document_id, actor_id)
                elif not existed:
                    self._repository.create(
                        document_id=document_id,
                        owner_id=actor_id,
                        storage_path=document_path,
                        last_modified_by=actor_id,
                    )
            except Exception:
                self._restore(snapshot)
                if created_document:
                    document_path.unlink(missing_ok=True)
                logger.exception(
                    "Compensation après échec de persistance du dialogue %s",
                    document_id,
                )
                raise
            self._keep_replaced_document(
                base_dir,
                document_id,
                snapshot,
                document,
                scene,
                has_scene,
                existed,
                recorded,
                version_origin,
            )
            if self._dialogue_index_service is not None:
                try:
                    self._dialogue_index_service.index_document(document_id, document)
                except Exception:
                    logger.exception(
                        "Échec d'indexation FTS après écriture de %s",
                        document_id,
                    )
            if self._audit_log_service is not None:
                self._audit_log_service.log_action(
                    action="dialogue.saved",
                    target_type="dialogue",
                    target_id=document_id,
                    actor=current_user,
                    metadata={
                        "revision": new_revision,
                        "created": not existed and entry is None,
                    },
                )
            return new_revision

    def _recorded_stamp(
        self, entry: DialogueIndexEntry | None, document_path: Path
    ) -> SceneStamp | None:
        """Date et auteur de l'état présent, lus avant de le remplacer."""
        try:
            if entry is not None:
                return SceneStamp(normalize_timestamp(entry.updated_at), entry.last_modified_by)
            modified = datetime.fromtimestamp(document_path.stat().st_mtime, tz=timezone.utc)
            return SceneStamp(normalize_timestamp(modified.isoformat()), None)
        except (OSError, ValueError):
            logger.warning("Date de modification illisible : %s", document_path, exc_info=True)
            return None

    def _keep_replaced_document(
        self,
        base_dir: Path,
        document_id: str,
        snapshot: Mapping[Path, bytes | None],
        document: dict[str, object],
        scene: dict[str, object] | None,
        has_scene: bool,
        existed: bool,
        recorded: SceneStamp | None,
        origin: RequestedOrigin | None,
    ) -> None:
        """Confie l'état remplacé aux versions ; un échec n'atteint jamais l'enregistrement."""
        if self._scene_versions is None:
            return
        try:
            if not existed:
                # Document neuf : un dossier resté là appartient à une scène disparue.
                self._scene_versions.delete_versions(base_dir, document_id)
                return
            before = parse_document(snapshot.get(base_dir / f"{document_id}.json"))
            if recorded is None or before is None:
                return
            before_scene = parse_object(snapshot.get(scene_sheet_path(base_dir, document_id)))
            layout_path = self._layout_path(base_dir, document_id)
            layout = parse_object(layout_path.read_bytes() if layout_path.exists() else None)
            self._scene_versions.after_document_write(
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

    def _keep_replaced_layout(
        self,
        base_dir: Path,
        document_id: str,
        previous: bytes | None,
        layout: dict[str, object],
        recorded: SceneStamp | None,
    ) -> None:
        """Pendant de ``_keep_replaced_document`` pour les positions."""
        if self._scene_versions is None or recorded is None:
            return
        try:
            document = parse_document((base_dir / f"{document_id}.json").read_bytes())
            if document is None:
                return
            before = SceneState(
                without_scene(document),
                self._read_scene(scene_sheet_path(base_dir, document_id)),
                parse_object(previous),
            )
            self._scene_versions.after_layout_write(
                base_dir, document_id, before, layout, recorded
            )
        except Exception:
            logger.exception("Version de scène non gardée pour %s", document_id)

    def _drop_versions(self, base_dir: Path, document_id: str) -> None:
        if self._scene_versions is None:
            return
        try:
            self._scene_versions.delete_versions(base_dir, document_id)
        except OSError:
            logger.exception("Versions de scène non supprimées pour %s", document_id)

    @staticmethod
    def _layout_path(base_dir: Path, document_id: str) -> Path:
        return base_dir.parent / LAYOUT_DIRECTORY / f"{document_id}.layout.json"

    def _require_versions(
        self, base_dir: Path, document_id: str
    ) -> tuple[SceneVersionService, Path]:
        """Service des versions d'un document présent sur le disque."""
        document_path = base_dir / f"{document_id}.json"
        if self._scene_versions is None or not document_path.exists():
            raise DialogueNotFoundError(document_id)
        return self._scene_versions, document_path

    def list_scene_versions(
        self,
        base_dir: Path,
        document_id: str,
        current_user: Mapping[str, object],
    ) -> tuple[SceneStamp | None, list[SceneVersion]]:
        """Dernière modification de la scène (auteur en clair) et ses versions, récentes d'abord."""
        with self._lock:
            versions, document_path = self._require_versions(base_dir, document_id)
            self.require_access(document_id, current_user, document_path)
            recorded = self._recorded_stamp(
                self._repository.find_by_document_id(document_id), document_path
            )
            current = None
            if recorded is not None:
                stamp = versions.current_stamp(base_dir, document_id, recorded)
                current = SceneStamp(stamp.at, versions.username_of(stamp.by))
            return current, versions.list_versions(base_dir, document_id)

    def read_scene_version(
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
            self.require_access(document_id, current_user, document_path)
            return versions.read_version(base_dir, document_id, version_id)

    def name_scene_version(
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
            if self._is_guest(current_user):
                raise DialogueAccessDeniedError(
                    f"Écriture refusée pour le dialogue {document_id}"
                )
            versions, document_path = self._require_versions(base_dir, document_id)
            self.require_edit(document_id, current_user, document_path)
            return versions.name_version(base_dir, document_id, version_id, name)

    def read_layout(
        self,
        document_base_dir: Path,
        layout_base_dir: Path,
        document_id: str,
        current_user: Mapping[str, object],
    ) -> PersistedLayout:
        """Lit un layout après contrôle d'accès."""
        with self._lock:
            self.require_access(
                document_id,
                current_user,
                document_base_dir / f"{document_id}.json",
            )
            path = layout_base_dir / f"{document_id}.layout.json"
            if not path.exists():
                raise DialogueNotFoundError(document_id)
            layout = json.loads(path.read_text(encoding="utf-8"))
            if not isinstance(layout, dict):
                raise ValueError("Le layout persisté doit être un objet")
            return PersistedLayout(
                layout=layout,
                revision=self._read_revision(
                    layout_base_dir / f"{document_id}.layout.meta"
                ),
            )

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
            self.require_edit(
                document_id,
                current_user,
                document_base_dir / f"{document_id}.json",
            )
            if not (document_base_dir / f"{document_id}.json").exists():
                raise DialogueNotFoundError(document_id)
            layout_path = layout_base_dir / f"{document_id}.layout.json"
            meta_path = layout_base_dir / f"{document_id}.layout.meta"
            if layout_path.exists():
                current_revision = self._read_revision(meta_path)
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
            recorded = self._recorded_stamp(
                self._repository.find_by_document_id(document_id), document_path
            )
            snapshot = self._snapshot([layout_path, meta_path])
            try:
                self._replace_file(layout_path, self._document_bytes(layout))
                self._replace_file(meta_path, self._meta_bytes(new_revision))
                self._repository.update_after_write(
                    document_id,
                    self._referenced_actor_id(current_user),
                )
            except Exception:
                self._restore(snapshot)
                logger.exception(
                    "Compensation après échec de persistance du layout %s",
                    document_id,
                )
                raise
            self._keep_replaced_layout(
                document_base_dir, document_id, snapshot[layout_path], layout, recorded
            )
            return new_revision

    def read_edit_journal(
        self,
        document_base_dir: Path,
        journal_base_dir: Path,
        document_id: str,
        current_user: Mapping[str, object],
    ) -> PersistedEditJournal:
        """Lit le journal d'édition après contrôle de lecture.

        Un journal absent vaut ``{"entries": {}}`` à la révision 1 ; seul un document
        absent lève ``DialogueNotFoundError``.
        """
        with self._lock:
            document_path = document_base_dir / f"{document_id}.json"
            if not document_path.exists():
                raise DialogueNotFoundError(document_id)
            self.require_access(document_id, current_user, document_path)
            return self._read_edit_journal_unlocked(journal_base_dir, document_id)

    def _read_edit_journal_unlocked(
        self,
        journal_base_dir: Path,
        document_id: str,
    ) -> PersistedEditJournal:
        """Lit le journal et sa révision, sans verrou ni contrôle d'accès."""
        journal_path, meta_path = edit_journal_paths(journal_base_dir, document_id)
        if not journal_path.exists():
            return PersistedEditJournal(journal=empty_edit_journal(), revision=1)
        revision = self._read_revision(meta_path)
        try:
            journal = json.loads(journal_path.read_text(encoding="utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            journal = None
        if not isinstance(journal, dict):
            # Un historique illisible ne doit pas bloquer le dialogue : il repart vide à sa
            # révision, et la prochaine écriture le remplace.
            logger.warning("Journal d'édition illisible pour %s : repart vide", document_id)
            journal = empty_edit_journal()
        return PersistedEditJournal(journal=journal, revision=revision)

    def write_edit_journal(
        self,
        document_base_dir: Path,
        journal_base_dir: Path,
        document_id: str,
        journal: dict[str, object],
        client_revision: int,
        current_user: Mapping[str, object],
    ) -> int:
        """Écrit le journal d'édition à sa révision propre.

        Ne touche ni au document, ni à son sidecar, ni à l'index : écrire une version
        ne fait jamais monter la révision ni la date de modification du dialogue.

        Raises:
            DialogueRevisionConflictError: révision cliente périmée (porte l'état serveur).
        """
        with self._lock:
            document_path = document_base_dir / f"{document_id}.json"
            if not document_path.exists():
                raise DialogueNotFoundError(document_id)
            self.require_edit(document_id, current_user, document_path)
            current = self._read_edit_journal_unlocked(journal_base_dir, document_id)
            if client_revision != current.revision:
                raise DialogueRevisionConflictError(
                    payload=current.journal,
                    revision=current.revision,
                )
            new_revision = current.revision + 1
            journal_path, meta_path = edit_journal_paths(journal_base_dir, document_id)
            snapshot = self._snapshot([journal_path, meta_path])
            try:
                self._replace_file(journal_path, self._document_bytes(journal))
                self._replace_file(meta_path, self._meta_bytes(new_revision))
            except Exception:
                self._restore(snapshot)
                logger.exception(
                    "Compensation après échec de persistance du journal d'édition %s",
                    document_id,
                )
                raise
            return new_revision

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
            self.require_delete(document_id, current_user, document_path)
            if not document_path.exists():
                raise DialogueNotFoundError(document_id)
            paths: list[Path] = [
                document_path,
                document_base_dir / f"{document_id}.meta",
                document_base_dir / f"{document_id}.seq",
                scene_sheet_path(document_base_dir, document_id),
            ]
            if layout_base_dir is not None:
                paths.extend(
                    [
                        layout_base_dir / f"{document_id}.layout.json",
                        layout_base_dir / f"{document_id}.layout.meta",
                    ]
                )
            if journal_base_dir is not None:
                paths.extend(edit_journal_paths(journal_base_dir, document_id))
            snapshot = self._snapshot(paths)
            try:
                for path in paths:
                    unlink_with_retry(path)
                self._repository.delete(document_id)
            except Exception:
                self._restore(snapshot)
                logger.exception(
                    "Compensation après échec de suppression du dialogue %s",
                    document_id,
                )
                raise
            self._drop_versions(document_base_dir, document_id)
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
