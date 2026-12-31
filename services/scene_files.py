"""Fichiers d'une scène : où ils sont, comment leur révision se lit, s'écrivent et se remettent en place.

Fonctions sans droit ni verrou : l'appelant (``DocumentPersistenceService`` et ses collaborateurs)
tient les deux.
"""

from __future__ import annotations

from collections.abc import Iterator, Mapping
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
import json
import logging
import os
from pathlib import Path
from uuid import uuid4

from services.atomic_io import replace_with_retry
from services.sample_scene import is_sample_scene
from services.scene_version_service import (
    VERSIONS_DIRECTORY,
    VERSIONS_SUFFIX,
    is_version_filename,
    parse_object,
)

logger = logging.getLogger(__name__)

# La fiche de scène voyage avec le document dans le contrat HTTP, jamais dans son fichier :
# le fichier du dialogue est celui qui part dans le jeu.
SCENE_KEY = "scene"
SCENE_DIRECTORY = "Scenes"
LAYOUT_DIRECTORY = "Layouts"
DIALOGUE_DIRECTORY = "Dialogue"
JOURNAL_DIRECTORY = "Journal"


class DialogueNotFoundError(FileNotFoundError):
    """Signale l'absence d'un document ou d'un layout."""


class LayoutNotSavedError(DialogueNotFoundError):
    """Scène présente dont les positions n'ont jamais été enregistrées : un état ordinaire."""


@dataclass(frozen=True)
class DialogueRevisionConflictError(Exception):
    """Porte l'état serveur lors d'un conflit de révision."""

    payload: dict[str, object]
    revision: int
    scene: dict[str, object] | None = None
    save_id: str | None = None
    recovered_revision: int | None = None
    recovered_from_revision: int | None = None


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


# --- Chemins ---------------------------------------------------------------------------------------


def scene_sheet_path(base_dir: Path, document_id: str) -> Path:
    """Chemin du compagnon de fiche de scène, frère du dossier des dialogues.

    Args:
        base_dir: Dossier des documents (``Assets/Dialogue``).
        document_id: Identifiant du document (stem du fichier).

    Returns:
        ``<base_dir>/../Scenes/{document_id}.scene.json``.
    """
    return base_dir.parent / SCENE_DIRECTORY / f"{document_id}.scene.json"


def scene_exists(base_dir: Path, document_id: str) -> bool:
    """Vrai si la scène a son fichier dans ``base_dir``, ou si c'est l'exemple, livré avec l'app."""
    return is_sample_scene(document_id) or (base_dir / f"{document_id}.json").exists()


def layout_paths(layout_base_dir: Path, document_id: str) -> tuple[Path, Path]:
    """Chemins du layout et de son sidecar de révision.

    Args:
        layout_base_dir: Dossier des layouts (``Assets/Layouts``).
        document_id: Identifiant du document.

    Returns:
        ``({id}.layout.json, {id}.layout.meta)``.
    """
    return (
        layout_base_dir / f"{document_id}.layout.json",
        layout_base_dir / f"{document_id}.layout.meta",
    )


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


def versions_prefix(document_id: str) -> str:
    """Début du chemin, relatif à ``Assets``, de tout fichier de version de la scène."""
    return f"{VERSIONS_DIRECTORY}/{document_id}{VERSIONS_SUFFIX}/"


def is_scene_file(document_id: str, relative_path: str) -> bool:
    """Vrai si ce chemin relatif à ``Assets`` est un fichier que l'application écrit pour la scène."""
    prefix = versions_prefix(document_id)
    if relative_path.startswith(prefix):
        return is_version_filename(relative_path.removeprefix(prefix))
    return relative_path in scene_companion_paths(document_id)


# --- Lecture ---------------------------------------------------------------------------------------


def without_scene(document: dict[str, object]) -> dict[str, object]:
    """Retourne le document sans sa fiche de scène, sans modifier l'original."""
    if SCENE_KEY not in document:
        return document
    return {key: value for key, value in document.items() if key != SCENE_KEY}


def read_scene_sheet(base_dir: Path, document_id: str) -> dict[str, object] | None:
    """Fiche de scène d'un document.

    Args:
        base_dir: Dossier des documents (``Assets/Dialogue``).
        document_id: Identifiant du document (stem du fichier).

    Returns:
        La fiche, ou ``None`` si elle est absente ou illisible.
    """
    path = scene_sheet_path(base_dir, document_id)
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
    return read_meta_text(base_dir / f"{document_id}.meta", "created_at")


def read_meta_text(path: Path, field: str) -> str | None:
    """Champ texte d'un sidecar ; ``None`` s'il est absent, vide ou illisible."""
    if not path.exists():
        return None
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (ValueError, OSError):
        return None
    value = payload.get(field) if isinstance(payload, dict) else None
    return value if isinstance(value, str) and value else None


def read_revision(path: Path) -> int:
    """Lit une révision sidecar, avec repli historique à 1."""
    if not path.exists():
        return 1
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
        return int(payload.get("revision", 1))
    except (json.JSONDecodeError, OSError, TypeError, ValueError):
        return 1


def read_meta_revision(path: Path, field: str) -> int | None:
    """Révision notée à la récupération ; ``None`` pour une scène jamais récupérée."""
    payload = parse_object(path.read_bytes()) if path.exists() else None
    value = payload.get(field) if payload else None
    return value if isinstance(value, int) else None


# --- Écriture --------------------------------------------------------------------------------------


def json_bytes(payload: dict[str, object]) -> bytes:
    """Sérialise un fichier de scène en UTF-8."""
    return json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")


def meta_bytes(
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
    return json_bytes(payload)


def replace_file(path: Path, content: bytes) -> None:
    """Remplace atomiquement un fichier sur Windows et POSIX."""
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{uuid4().hex}.tmp")
    try:
        temporary.write_bytes(content)
        replace_with_retry(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def create_file(path: Path, content: bytes) -> None:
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


def capture(paths: list[Path]) -> dict[Path, bytes | None]:
    """Capture les fichiers avant mutation pour compensation."""
    return {path: path.read_bytes() if path.exists() else None for path in paths}


def restore(before: Mapping[Path, bytes | None]) -> None:
    """Restaure exactement les fichiers relevés par ``capture``."""
    for path, content in before.items():
        if content is None:
            path.unlink(missing_ok=True)
        else:
            replace_file(path, content)


@contextmanager
def restored_on_failure(before: Mapping[Path, bytes | None], operation: str) -> Iterator[None]:
    """Remet les fichiers relevés par ``capture`` si le bloc échoue, puis laisse passer l'échec.

    Le relevé se prend à part : une création exclusive passe parfois entre lui et le bloc.
    """
    try:
        yield
    except Exception:
        restore(before)
        logger.exception("Compensation après échec de %s", operation)
        raise
