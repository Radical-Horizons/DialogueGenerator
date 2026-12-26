"""Archive des scènes et des données d'auteur (story 10.3, R4) : écrire, lire et vérifier un zip.

Contenu : ``manifest.json``, par scène ses fichiers rangés comme dans ``Assets/``, et les données
d'auteur (``author_data_backup``) rangées comme dans le dépôt, octets d'origine. Une archive d'avant
le 2026-12-26 n'a que des scènes. Ce qui sort du serveur passe par ``read_outside_tree`` ; le dépôt privé
porte cet arbre-là, et ``git archive --format=zip`` en rend un fichier que ce lecteur accepte.

Le zip n'est jamais extrait : les chemins viennent de l'identifiant validé de chaque scène ou de la
liste fermée des données d'auteur, et toute entrée que le manifeste n'annonce pas rend l'archive
illisible.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import datetime, timezone
import errno
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import struct
from typing import IO, Any, Callable, Iterable, Iterator, Mapping
from uuid import uuid4
import zipfile
import zlib

from services.author_data_backup import in_parts, is_author_file, whole, without_accounts
from services.document_id_validation import validate_document_id
from services.document_persistence_service import (
    SceneFiles,
    is_scene_file,
    scene_companion_paths,
)
from services.scene_version_service import (
    is_version_content_filename,
    normalize_timestamp,
    parse_document,
)
from services.unity_dialogue_search_fields import count_replies, extract_explicit_title

ARCHIVE_FORMAT = 1
MANIFEST_NAME = "manifest.json"
#: Posé à la racine du dépôt privé, donc présent dans ce qu'en tire ``git archive``.
GIT_ATTRIBUTES_NAME = ".gitattributes"
TEMPORARY_SUFFIX = ".tmp"

_MAX_MANIFEST_BYTES = 64 * 1024 * 1024
_SHA256 = re.compile(r"[0-9a-f]{64}")
_READ_ERRORS = (
    zipfile.BadZipFile,
    zlib.error,
    EOFError,
    KeyError,
    TypeError,
    ValueError,
    NotImplementedError,
    RuntimeError,
    OverflowError,
    struct.error,
    sqlite3.DatabaseError,
)


class SceneArchiveUnreadableError(ValueError):
    """Archive abîmée, incomplète ou qui contient autre chose que ce que son manifeste annonce."""


@dataclass(frozen=True)
class ArchivedFile:
    """Fichier annoncé par le manifeste."""

    path: str
    size: int
    sha256: str


@dataclass(frozen=True)
class ArchivedScene:
    """Une scène du manifeste. ``readable`` : son dialogue était un JSON valide."""

    document_id: str
    title: str
    owner_id: str | None
    created_at: str
    updated_at: str
    reply_count: int
    version_count: int
    readable: bool
    files: tuple[ArchivedFile, ...]


@dataclass(frozen=True)
class SceneManifest:
    """Contenu de ``manifest.json``."""

    created_at: datetime
    scenes: tuple[ArchivedScene, ...]
    author_files: tuple[ArchivedFile, ...] = ()


def write_archive(
    path: Path,
    created_at: datetime,
    scenes: Iterable[SceneFiles],
    author_data: Iterable[tuple[str, bytes]] = (),
) -> SceneManifest:
    """Écrit une archive à côté, la relit entière, puis la met en place d'un seul renommage.

    Args:
        path: Archive à créer ; son dossier existe.
        created_at: Date de l'archive (avec fuseau).
        scenes: Scènes, lues une à une : l'appelant ne tient aucun verrou entre deux.
        author_data: Données d'auteur, par chemin d'archive, lues une à une elles aussi.

    Returns:
        Le manifeste écrit.

    Raises:
        OSError: Écriture impossible (disque plein) ; aucun fichier ne reste.
    """
    temporary = path.with_name(f".{path.name}.{uuid4().hex}{TEMPORARY_SUFFIX}")
    try:
        archived: list[ArchivedScene] = []
        with zipfile.ZipFile(temporary, "x", compression=zipfile.ZIP_DEFLATED) as bundle:
            for scene in scenes:
                archived.append(_describe(scene))
                for relative, content in scene.files.items():
                    bundle.writestr(relative, content)
            author_files: list[ArchivedFile] = []
            for relative, content in author_data:
                author_files.append(_described_file(relative, content))
                bundle.writestr(relative, content)
            manifest = SceneManifest(
                created_at.astimezone(timezone.utc), tuple(archived), tuple(author_files)
            )
            bundle.writestr(MANIFEST_NAME, _manifest_bytes(manifest))
        with open(temporary, "rb+") as stream:
            os.fsync(stream.fileno())
        read_archive(temporary)
        os.replace(temporary, path)
        return manifest
    finally:
        temporary.unlink(missing_ok=True)


def read_archive(path: Path) -> SceneManifest:
    """Vérifie une archive entière (noms, tailles, empreintes) et rend son manifeste.

    Raises:
        SceneArchiveUnreadableError: Archive abîmée ou suspecte.
        FileNotFoundError: Archive absente.
    """
    return _read(path, _verify_all)


def read_archived_scene(path: Path, document_id: str) -> tuple[SceneManifest, SceneFiles | None]:
    """Vérifie l'archive entière, puis rend une scène ; ``None`` si elle n'y est pas.

    Raises:
        SceneArchiveUnreadableError: Archive abîmée ou suspecte.
        FileNotFoundError: Archive absente.
    """
    found: list[SceneFiles] = []

    def visit(bundle: zipfile.ZipFile, manifest: SceneManifest) -> None:
        for _ in _verified_files(bundle, manifest.author_files):
            pass
        for scene, files in _verified_scenes(bundle, manifest):
            if scene.document_id == document_id:
                found.append(
                    SceneFiles(
                        document_id=document_id,
                        files=files,
                        owner_id=scene.owner_id,
                        created_at=scene.created_at,
                        updated_at=scene.updated_at,
                    )
                )

    return _read(path, visit), found[0] if found else None


def read_author_data(path: Path) -> dict[str, bytes]:
    """Vérifie l'archive entière, puis rend ses données d'auteur ; aucune avant le 2026-12-26.

    Raises:
        SceneArchiveUnreadableError: Archive abîmée ou suspecte.
        FileNotFoundError: Archive absente.
    """
    data: dict[str, bytes] = {}

    def visit(bundle: zipfile.ZipFile, manifest: SceneManifest) -> None:
        for _ in _verified_scenes(bundle, manifest):
            pass
        data.update(whole(_verified_files(bundle, manifest.author_files)))

    _read(path, visit)
    return data


def read_outside_tree(path: Path, *, author_data: bool = True) -> dict[str, bytes]:
    """Fichiers d'une archive vérifiée, par chemin, tels qu'ils peuvent quitter le serveur.

    Args:
        path: Archive complète.
        author_data: Faux : les scènes seules, pour qui n'administre pas le serveur.

    Raises:
        SceneArchiveUnreadableError: Archive abîmée ou suspecte.
        FileNotFoundError: Archive absente.
    """
    tree: dict[str, bytes] = {}

    def visit(bundle: zipfile.ZipFile, manifest: SceneManifest) -> None:
        for _, files in _verified_scenes(bundle, manifest):
            tree.update(files)
        described: list[ArchivedFile] = []
        for relative, content in whole(_verified_files(bundle, manifest.author_files)):
            if author_data:
                parts = in_parts(relative, without_accounts(relative, content))
                tree.update(parts)
                described += [_described_file(path, part) for path, part in parts.items()]
        tree[MANIFEST_NAME] = _manifest_bytes(replace(manifest, author_files=tuple(described)))

    _read(path, visit)
    return tree


def write_tree(target: IO[bytes], tree: Mapping[str, bytes]) -> None:
    """Range un arbre rendu par ``read_outside_tree`` dans un zip que ce lecteur accepte."""
    with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
        for relative, content in tree.items():
            bundle.writestr(relative, content)


def parse_manifest(content: bytes) -> SceneManifest:
    """Lit un manifeste.

    Raises:
        SceneArchiveUnreadableError: Manifeste invalide.
    """
    try:
        raw = json.loads(content.decode("utf-8"))
        if raw["format"] != ARCHIVE_FORMAT:
            raise ValueError("Format d'archive inconnu")
        scenes = tuple(_scene_from(entry) for entry in raw["scenes"])
        if len({scene.document_id for scene in scenes}) != len(scenes):
            raise ValueError("Scène en double")
        created_at = datetime.fromisoformat(
            normalize_timestamp(raw["created_at"]).replace("Z", "+00:00")
        )
        author_files = tuple(
            _file_from(entry, is_author_file) for entry in raw.get("author_files", [])
        )
        if len({file.path for file in author_files}) != len(author_files):
            raise ValueError("Donnée d'auteur en double")
        return SceneManifest(created_at, scenes, author_files)
    except (AttributeError, *_READ_ERRORS) as exc:
        raise SceneArchiveUnreadableError(f"Manifeste invalide : {type(exc).__name__}") from exc


def _describe(scene: SceneFiles) -> ArchivedScene:
    document = parse_document(scene.document)
    nodes = document.get("nodes") if document is not None else None
    return ArchivedScene(
        document_id=scene.document_id,
        title=extract_explicit_title(document) or scene.document_id,
        owner_id=scene.owner_id,
        created_at=scene.created_at,
        updated_at=scene.updated_at,
        reply_count=count_replies(nodes) if isinstance(nodes, list) else 0,
        version_count=sum(
            is_version_content_filename(relative.rpartition("/")[2]) for relative in scene.files
        ),
        readable=isinstance(nodes, list),
        files=tuple(_described_file(relative, content) for relative, content in scene.files.items()),
    )


def _described_file(path: str, content: bytes) -> ArchivedFile:
    return ArchivedFile(path, len(content), hashlib.sha256(content).hexdigest())


def _file_payload(files: Iterable[ArchivedFile]) -> list[dict[str, Any]]:
    return [{"path": file.path, "size": file.size, "sha256": file.sha256} for file in files]


def _manifest_bytes(manifest: SceneManifest) -> bytes:
    payload: dict[str, Any] = {
        "format": ARCHIVE_FORMAT,
        "created_at": manifest.created_at.isoformat().replace("+00:00", "Z"),
        "scenes": [
            {
                "id": scene.document_id,
                "title": scene.title,
                "owner_id": scene.owner_id,
                "created_at": scene.created_at,
                "updated_at": scene.updated_at,
                "reply_count": scene.reply_count,
                "version_count": scene.version_count,
                "readable": scene.readable,
                "files": _file_payload(scene.files),
            }
            for scene in manifest.scenes
        ],
    }
    if manifest.author_files:
        payload["author_files"] = _file_payload(manifest.author_files)
    return json.dumps(payload, ensure_ascii=False, indent=1).encode("utf-8")


def _text(value: object) -> str:
    if not isinstance(value, str) or not value:
        raise ValueError("Texte attendu")
    return value


def _count(value: object) -> int:
    if not isinstance(value, int) or isinstance(value, bool) or value < 0:
        raise ValueError("Nombre attendu")
    return value


def _scene_from(entry: dict[str, Any]) -> ArchivedScene:
    document_id = _text(entry["id"])
    if validate_document_id(document_id) != document_id:
        raise ValueError("Identifiant de scène invalide")
    files = tuple(
        _file_from(file, lambda path: is_scene_file(document_id, path)) for file in entry["files"]
    )
    paths = {file.path for file in files}
    if len(paths) != len(files) or scene_companion_paths(document_id)[0] not in paths:
        raise ValueError("Fichiers de scène invalides")
    owner_id = entry["owner_id"]
    return ArchivedScene(
        document_id=document_id,
        title=_text(entry["title"]),
        owner_id=None if owner_id is None else _text(owner_id),
        created_at=normalize_timestamp(_text(entry["created_at"])),
        updated_at=normalize_timestamp(_text(entry["updated_at"])),
        reply_count=_count(entry["reply_count"]),
        version_count=_count(entry["version_count"]),
        readable=entry["readable"] is True,
        files=files,
    )


def _file_from(entry: dict[str, Any], expected: Callable[[str], bool]) -> ArchivedFile:
    path, digest = _text(entry["path"]), _text(entry["sha256"])
    if not expected(path) or not _SHA256.fullmatch(digest):
        raise ValueError("Fichier inattendu")
    return ArchivedFile(path, _count(entry["size"]), digest)


def _read(path: Path, visit: Callable[[zipfile.ZipFile, SceneManifest], None]) -> SceneManifest:
    try:
        with zipfile.ZipFile(path) as bundle:
            entry = bundle.getinfo(MANIFEST_NAME)
            if entry.file_size > _MAX_MANIFEST_BYTES:
                raise ValueError("Manifeste trop gros")
            manifest = parse_manifest(bundle.read(entry))
            _check_names(bundle, manifest)
            visit(bundle, manifest)
            return manifest
    except SceneArchiveUnreadableError:
        raise
    except OSError as exc:
        if exc.errno != errno.EINVAL:
            raise
        # Une position abîmée dans le répertoire du zip : déplacement hors du fichier.
        raise SceneArchiveUnreadableError("Archive illisible : position invalide") from exc
    except _READ_ERRORS as exc:
        raise SceneArchiveUnreadableError(f"Archive illisible : {type(exc).__name__}") from exc


def _check_names(bundle: zipfile.ZipFile, manifest: SceneManifest) -> None:
    """Exactement les fichiers annoncés, une fois chacun ; dossiers parents tolérés (``git archive``)."""
    expected = {
        MANIFEST_NAME,
        *(file.path for scene in manifest.scenes for file in scene.files),
        *(file.path for file in manifest.author_files),
    }
    folders = {path[: i + 1] for path in expected for i, char in enumerate(path) if char == "/"}
    seen: set[str] = set()
    for info in bundle.infolist():
        # ``filename`` est déjà corrigé par zipfile (barre inverse sous Windows, octet nul).
        name = info.orig_filename
        if name in folders and info.file_size == 0:
            continue
        if name != info.filename or name in seen or name not in expected | {GIT_ATTRIBUTES_NAME}:
            raise SceneArchiveUnreadableError("Entrée inattendue dans l'archive")
        seen.add(name)
    if not expected <= seen:
        raise SceneArchiveUnreadableError("Fichier manquant dans l'archive")


def _verified_scenes(
    bundle: zipfile.ZipFile, manifest: SceneManifest
) -> Iterator[tuple[ArchivedScene, dict[str, bytes]]]:
    for scene in manifest.scenes:
        yield scene, dict(_verified_files(bundle, scene.files))


def _verified_files(
    bundle: zipfile.ZipFile, files: Iterable[ArchivedFile]
) -> Iterator[tuple[str, bytes]]:
    for file in files:
        info = bundle.getinfo(file.path)
        if info.file_size != file.size:
            raise SceneArchiveUnreadableError("Taille inattendue dans l'archive")
        content = bundle.read(info)
        if hashlib.sha256(content).hexdigest() != file.sha256:
            raise SceneArchiveUnreadableError("Contenu modifié dans l'archive")
        yield file.path, content


def _verify_all(bundle: zipfile.ZipFile, manifest: SceneManifest) -> None:
    for scene in manifest.scenes:
        for _ in _verified_files(bundle, scene.files):
            pass
    for _ in _verified_files(bundle, manifest.author_files):
        pass
