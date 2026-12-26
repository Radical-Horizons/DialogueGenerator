"""Autorité unique pour l'accès et les mutations des documents dialogue."""

from __future__ import annotations

from contextlib import nullcontext
from dataclasses import dataclass
from datetime import datetime, timezone
import json
import logging
import os
from pathlib import Path
import threading
import time
from typing import TYPE_CHECKING, Literal, Mapping
from uuid import uuid4

from services.atomic_io import replace_with_retry, unlink_with_retry
from services.repositories.sqlite.dialogue_shares_repository import (
    DialogueSharesRepository,
)
from services.repositories.sqlite.dialogues_index_repository import (
    DialogueIndexEntry,
    DialoguesIndexRepository,
)

from services.unity_document_format import empty_document, to_canonical_document
from services.scene_version_service import (
    RequestedOrigin,
    SceneStamp,
    SceneState,
    SceneVersion,
    SceneVersionService,
    VERSIONS_DIRECTORY,
    VERSIONS_SUFFIX,
    is_version_filename,
    normalize_timestamp,
    parse_document,
    parse_object,
    scene_versions_dir,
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
DIALOGUE_DIRECTORY = "Dialogue"
JOURNAL_DIRECTORY = "Journal"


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


def scene_companion_paths(document_id: str) -> tuple[str, ...]:
    """Fichiers d'une scène, relatifs à ``Assets`` : le dialogue d'abord, puis ses compagnons.

    Ses versions n'y sont pas (``is_scene_file``) : leur nombre varie. Un ``.seq`` ne s'écrit
    plus, mais d'anciennes scènes en ont un : il suit la leur.
    """
    return (
        f"{DIALOGUE_DIRECTORY}/{document_id}.json",
        f"{DIALOGUE_DIRECTORY}/{document_id}.meta",
        f"{DIALOGUE_DIRECTORY}/{document_id}.seq",
        f"{SCENE_DIRECTORY}/{document_id}.scene.json",
        f"{LAYOUT_DIRECTORY}/{document_id}.layout.json",
        f"{LAYOUT_DIRECTORY}/{document_id}.layout.meta",
        f"{JOURNAL_DIRECTORY}/{document_id}.journal.json",
        f"{JOURNAL_DIRECTORY}/{document_id}.journal.meta",
    )


def _versions_prefix(document_id: str) -> str:
    return f"{VERSIONS_DIRECTORY}/{document_id}{VERSIONS_SUFFIX}/"


def is_scene_file(document_id: str, relative_path: str) -> bool:
    """Vrai si ce chemin relatif à ``Assets`` est un fichier que l'application écrit pour la scène."""
    prefix = _versions_prefix(document_id)
    if relative_path.startswith(prefix):
        return is_version_filename(relative_path.removeprefix(prefix))
    return relative_path in scene_companion_paths(document_id)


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
    save_id: str | None = None
    recovered_revision: int | None = None
    recovered_from_revision: int | None = None


class SceneContentUnreadableError(ValueError):
    """Scène archivée au JSON illisible : aucune version ne peut en être tirée."""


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
class PersistedEditJournal:
    """Journal d'édition lu avec sa révision propre (A12)."""

    journal: dict[str, object]
    revision: int
    recovered_revision: int | None = None


@dataclass(frozen=True)
class SceneFiles:
    """Une scène entière telle qu'elle est sur le disque, avec ce que l'index en sait.

    ``files`` : octets par chemin relatif à ``Assets``. Dates en ISO UTC.
    """

    document_id: str
    files: Mapping[str, bytes]
    owner_id: str | None
    created_at: str
    updated_at: str

    @property
    def document(self) -> bytes:
        """Octets du dialogue."""
        return self.files[scene_companion_paths(self.document_id)[0]]


@dataclass(frozen=True)
class RecoveredScene:
    """Ce qu'une récupération a fait ; ``owner_kept`` : la scène est à son propriétaire.

    Faux si le serveur ne le connaît pas : compte disparu, ou scène archivée sans propriétaire.
    """

    outcome: Literal["recreated", "version_added"]
    owner_kept: bool
    can_open: bool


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
    payload = {
        **defaults,
        # Déjà récupérée avant l'archive : la sienne reste, un onglet d'alors peut être encore ouvert.
        "recovered_from_revision": archived_revision,
        **known,
        "revision": revision,
        "recovered_revision": revision,
    }
    return json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")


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
        return DocumentPersistenceService._read_meta_text(
            base_dir / f"{document_id}.meta", "created_at"
        )

    @staticmethod
    def _read_meta_text(path: Path, field: str) -> str | None:
        """Champ texte d'un sidecar ; ``None`` s'il est absent, vide ou illisible."""
        if not path.exists():
            return None
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            return None
        value = payload.get(field) if isinstance(payload, dict) else None
        return value if isinstance(value, str) and value else None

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
    def _read_meta_revision(path: Path, field: str) -> int | None:
        """Révision notée à la récupération ; ``None`` pour une scène jamais récupérée."""
        payload = parse_object(path.read_bytes()) if path.exists() else None
        value = payload.get(field) if payload else None
        return value if isinstance(value, int) else None

    @staticmethod
    def _meta_bytes(
        revision: int,
        created_at: str | None = None,
        save_id: str | None = None,
        recovered_revision: int | None = None,
        recovered_from_revision: int | None = None,
    ) -> bytes:
        """Sérialise un sidecar de révision, avec ce qui est connu du reste."""
        payload: dict[str, object] = {
            "revision": revision,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        if created_at:
            payload["created_at"] = created_at
        if save_id:
            payload["save_id"] = save_id
        if recovered_revision is not None:
            payload["recovered_revision"] = recovered_revision
        if recovered_from_revision is not None:
            payload["recovered_from_revision"] = recovered_from_revision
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
            return self._read_document_unlocked(base_dir, document_id, capabilities)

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
                base_dir, document_id, self.capabilities(document_id, current_user, path)
            )

    def _read_document_unlocked(
        self,
        base_dir: Path,
        document_id: str,
        capabilities: DialogueCapabilities,
    ) -> PersistedDocument:
        """Lit le document et ses compagnons, sans verrou ni contrôle d'accès."""
        path = base_dir / f"{document_id}.json"
        if not path.exists():
            raise DialogueNotFoundError(document_id)
        document = to_canonical_document(json.loads(path.read_text(encoding="utf-8")))
        meta_path = base_dir / f"{document_id}.meta"
        return PersistedDocument(
            document=without_scene(document),
            revision=self._read_revision(meta_path),
            capabilities=capabilities,
            scene=self._read_scene(scene_sheet_path(base_dir, document_id)),
            save_id=self._read_meta_text(meta_path, "save_id"),
            recovered_revision=self._read_meta_revision(meta_path, "recovered_revision"),
            recovered_from_revision=self._read_meta_revision(meta_path, "recovered_from_revision"),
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
        """
        has_scene = SCENE_KEY in document
        scene = document.get(SCENE_KEY)
        if scene is not None and not isinstance(scene, dict):
            raise ValueError("La fiche de scène doit être un objet")
        document = without_scene(document)
        with self._lock:
            document_path = base_dir / f"{document_id}.json"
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
                if self._is_guest(current_user):
                    raise DialogueAccessDeniedError(
                        f"Écriture refusée pour le dialogue {document_id}"
                    )
                if must_exist or client_revision != 1:
                    # Une révision > 1 désigne un document qui a existé : il a été supprimé.
                    raise DialogueNotFoundError(document_id)
                new_revision = 1

            created_at = self.read_recorded_created_at(base_dir, document_id) or (
                file_creation_time_iso(document_path.stat())
                if existed
                else datetime.now(timezone.utc).isoformat()
            )
            recovered_revision = self._read_meta_revision(meta_path, "recovered_revision")
            recovered_from = max(
                self._read_meta_revision(meta_path, "recovered_from_revision") or 0,
                recovered_from_revision or 0,
            )
            snapshot = self._snapshot([document_path, meta_path, scene_path])
            recorded = self._recorded_stamp(entry, document_path) if existed else None
            actor_id = self._referenced_actor_id(current_user)
            content = self._document_bytes(document)
            if create_only:
                # Hors compensation : si un autre processus l'a créé entre-temps, ses fichiers restent.
                try:
                    self._create_file(document_path, content)
                except FileExistsError as exc:
                    self.require_edit(document_id, current_user, document_path)
                    raise self._conflict(base_dir, document_id, current_user) from exc
            try:
                if not create_only:
                    self._replace_file(document_path, content)
                if scene is not None:
                    self._replace_file(scene_path, self._document_bytes(scene))
                elif has_scene or not existed:
                    unlink_with_retry(scene_path)
                self._replace_file(
                    meta_path,
                    self._meta_bytes(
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
            except Exception:
                self._restore(snapshot)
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
        self.require_edit(document_id, current_user, base_dir / f"{document_id}.json")
        if not on_disk:
            if create_only:
                raise DialogueRevisionConflictError(payload=empty_document(), revision=1)
            raise DialogueNotFoundError(document_id)
        meta_path = base_dir / f"{document_id}.meta"
        revision = self._read_revision(meta_path)
        guessed_wrong = after_save_id is not None and after_save_id != self._read_meta_text(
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
        recorded: SceneStamp | None,
        origin: RequestedOrigin | None,
    ) -> None:
        """Confie l'état remplacé aux versions ; un échec n'atteint jamais l'enregistrement."""
        if self._scene_versions is None:
            return
        try:
            replaced = snapshot[base_dir / f"{document_id}.json"]
            if replaced is None:
                # Document neuf : un dossier resté là appartient à une scène disparue.
                self._scene_versions.delete_versions(base_dir, document_id)
                return
            before = parse_document(replaced)
            if recorded is None or before is None:
                return
            before_scene = parse_object(snapshot[scene_sheet_path(base_dir, document_id)])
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

    def read_option_calls(
        self,
        journal_base_dir: Path,
        document_id: str,
    ) -> dict[str, str]:
        """``call_id → réplique`` des options du journal, sans contrôle d'accès : aucun texte n'en sort."""
        with self._lock:
            entries = self._read_edit_journal_unlocked(journal_base_dir, document_id).journal.get("entries")
        calls: dict[str, str] = {}
        for node_id, entry in entries.items() if isinstance(entries, Mapping) else ():
            variants = entry.get("variants") if isinstance(entry, Mapping) else None
            options = variants.get("options") if isinstance(variants, Mapping) else None
            for option in options if isinstance(options, list) else ():
                call_id = option.get("callId") if isinstance(option, Mapping) else None
                if isinstance(call_id, str):
                    calls[call_id] = str(node_id)
        return calls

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
        return PersistedEditJournal(
            journal=journal,
            revision=revision,
            recovered_revision=self._read_meta_revision(meta_path, "recovered_revision"),
        )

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
                    recovered_revision=current.recovered_revision,
                )
            new_revision = current.revision + 1
            journal_path, meta_path = edit_journal_paths(journal_base_dir, document_id)
            snapshot = self._snapshot([journal_path, meta_path])
            try:
                self._replace_file(journal_path, self._document_bytes(journal))
                self._replace_file(
                    meta_path,
                    self._meta_bytes(new_revision, recovered_revision=current.recovered_revision),
                )
            except Exception:
                self._restore(snapshot)
                logger.exception(
                    "Compensation après échec de persistance du journal d'édition %s",
                    document_id,
                )
                raise
            return new_revision

    def read_scene_files(self, base_dir: Path, document_id: str) -> SceneFiles | None:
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
                path = self._scene_file_path(base_dir, relative)
                if path.exists():
                    files[relative] = path.read_bytes()
            versions_dir = scene_versions_dir(base_dir, document_id)
            if versions_dir.is_dir():
                for path in sorted(versions_dir.iterdir()):
                    if is_version_filename(path.name):
                        files[f"{_versions_prefix(document_id)}{path.name}"] = path.read_bytes()
            entry = self._repository.find_by_document_id(document_id)
            stat = document_path.stat()
            modified = datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat()
            created = (
                entry.created_at
                if entry is not None
                else self.read_recorded_created_at(base_dir, document_id)
            )
            return SceneFiles(
                document_id=document_id,
                files=files,
                owner_id=entry.owner_id if entry is not None else None,
                created_at=self._valid_timestamp(created, file_creation_time_iso(stat)),
                updated_at=self._valid_timestamp(
                    entry.updated_at if entry is not None else None, modified
                ),
            )

    @staticmethod
    def _scene_file_path(base_dir: Path, relative: str) -> Path:
        """Chemin réel d'un fichier de scène ; ``Dialogue`` est ``base_dir``, quel que soit son nom."""
        directory, _, name = relative.partition("/")
        return (base_dir if directory == DIALOGUE_DIRECTORY else base_dir.parent / directory) / name

    @staticmethod
    def _valid_timestamp(value: str | None, fallback: str) -> str:
        try:
            return normalize_timestamp(value or fallback)
        except ValueError:
            return normalize_timestamp(fallback)

    def recover_scene(
        self,
        base_dir: Path,
        archived: SceneFiles,
        version_name: str,
        current_user: Mapping[str, object],
    ) -> RecoveredScene:
        """Remet une scène archivée, sans jamais toucher à celle qui serait là.

        Absente : elle revient entière, chez son propriétaire (à défaut, chez l'acteur), avec ses
        dates et sans dernier auteur connu. Présente : l'état archivé s'ajoute à ses versions, sans droit d'édition requis.
        La présence se décide ici, sous verrou, à la création exclusive du fichier du dialogue.

        Raises:
            DialogueAccessDeniedError: Invité.
            SceneContentUnreadableError: Scène présente et contenu archivé illisible.
        """
        document_id = archived.document_id
        with self._lock:
            if self._is_guest(current_user):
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
                can_open=self.capabilities(document_id, current_user, document_path).can_read,
            )

    def _add_archived_version(
        self, base_dir: Path, archived: SceneFiles, version_name: str
    ) -> None:
        document_id = archived.document_id
        document = parse_document(archived.document)
        if document is None or not isinstance(document.get("nodes"), list):
            raise SceneContentUnreadableError(document_id)
        if self._scene_versions is None:
            raise RuntimeError("Versions de scène indisponibles")
        _, _, _, scene, layout, *_ = scene_companion_paths(document_id)
        self._scene_versions.add_backup(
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
            self._scene_file_path(base_dir, relative)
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
            self._scene_file_path(base_dir, relative): files.get(relative)
            for relative in scene_companion_paths(document_id)
        }
        prefix = _versions_prefix(document_id)
        versions = {
            relative.removeprefix(prefix): content
            for relative, content in archived.files.items()
            if relative.startswith(prefix)
        }
        owner_kept = archived.owner_id is not None and self._repository.user_exists(
            archived.owner_id
        )
        owner_id = archived.owner_id if owner_kept else self._referenced_actor_id(current_user)
        snapshot = self._snapshot(companions)
        self._create_file(document_path, archived.document)
        try:
            for path in companions:
                content = contents[path]
                if content is None:
                    path.unlink(missing_ok=True)
                else:
                    self._replace_file(path, content)
            # La bibliothèque trie et date les scènes d'après le fichier.
            modified = self._parse_utc(archived.updated_at).timestamp()
            os.utime(document_path, (modified, modified))
            installing = (
                self._scene_versions.installing(base_dir, document_id, versions)
                if self._scene_versions is not None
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
                        created_at=self._sqlite_timestamp(archived.created_at),
                        updated_at=self._sqlite_timestamp(archived.updated_at),
                    )
                )
        except BaseException:
            document_path.unlink(missing_ok=True)
            self._restore(snapshot)
            logger.exception("Compensation après échec de récupération de %s", document_id)
            raise
        return owner_kept

    @staticmethod
    def _sqlite_timestamp(value: str) -> str:
        """Format de ``datetime('now')``, celui des autres lignes de l'index."""
        return DocumentPersistenceService._parse_utc(value).strftime("%Y-%m-%d %H:%M:%S")

    @staticmethod
    def _parse_utc(value: str) -> datetime:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)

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
            # L'effacement de l'index emporte les partages avec lui.
            shares = (
                self._shares_repository.list_for_document(document_id)
                if self._shares_repository is not None
                else []
            )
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
