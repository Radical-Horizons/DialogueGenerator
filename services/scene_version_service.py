"""Versions de la scène entière (story 10.5, R6).

Une version est l'état **d'avant** un enregistrement : document, fiche de scène et positions. Elle
s'écrit dans l'enregistrement qui la remplace (``DocumentPersistenceService``, même verrou), sans
révision ni aller-retour de plus. Seule définition des règles : quand garder, quoi élaguer.

Rangement : ``Versions/<id>.versions/index.json`` et ``<versionId>.json``, à côté de ``Dialogue``.
Aucun export ne lit ce dossier.

Une version d'origine ``backup`` (story 10.3) vient d'une archive, pas d'un enregistrement : les
règles « quand garder » ne la voient pas.
"""

from __future__ import annotations

from contextlib import contextmanager
from dataclasses import asdict, dataclass, replace
from datetime import datetime, timedelta, timezone
import hashlib
import json
import logging
import os
from pathlib import Path
import re
import shutil
from typing import Any, Callable, Iterable, Iterator, Literal, Mapping, get_args
from uuid import uuid4

from services.atomic_io import unlink_with_retry, write_text_atomic
from services.unity_dialogue_search_fields import count_replies
from services.unity_document_format import to_canonical_document

logger = logging.getLogger(__name__)

VersionOrigin = Literal[
    "writing", "deletion", "lot", "rename", "restore", "merge", "conflict", "recovery", "backup"
]
RequestedOrigin = Literal["lot", "rename", "restore", "merge", "conflict", "recovery"]

VERSIONS_DIRECTORY = "Versions"
VERSIONS_SUFFIX = ".versions"
VERSION_COALESCE = timedelta(minutes=10)
# Les conflits ont le leur : écrire à deux ne chasse pas l'historique, ni l'inverse.
MAX_UNNAMED_VERSIONS = 50
VERSION_NAME_MAX_LENGTH = 120

_INDEX_FILENAME = "index.json"
_VERSION_ID = re.compile(r"\d{8}T\d{12}")
_STAMP_FORMAT = "%Y%m%dT%H%M%S%f"
_ORIGINS = frozenset(get_args(VersionOrigin))
_CHOICE_LINKS = (
    "targetNode",
    "testCriticalFailureNode",
    "testFailureNode",
    "testSuccessNode",
    "testCriticalSuccessNode",
)
_NODE_LINKS = ("nextNode",)


class SceneVersionNotFoundError(LookupError):
    """Aucune version de cet identifiant dans la scène."""


class SceneVersionUnreadableError(ValueError):
    """Version listée dont le fichier est absent ou abîmé."""


@dataclass(frozen=True)
class SceneStamp:
    """Dernière modification d'un état : date ISO UTC et identifiant de l'auteur."""

    at: str
    by: str | None


@dataclass(frozen=True)
class SceneState:
    """Contenu entier d'une scène à un moment donné."""

    document: dict[str, Any]
    scene: dict[str, Any] | None
    layout: dict[str, Any] | None

    def as_payload(self) -> dict[str, Any]:
        """Contenu à sérialiser, sans copie."""
        return {"document": self.document, "scene": self.scene, "layout": self.layout}


@dataclass(frozen=True)
class SceneVersion:
    """Ligne de l'index : tout ce que la liste montre, sans le contenu. ``by`` : nom affiché."""

    id: str
    at: str
    by: str | None
    origin: VersionOrigin
    name: str | None
    reply_count: int
    kept_at: str
    fingerprint: str


def scene_versions_dir(base_dir: Path, document_id: str) -> Path:
    """Dossier des versions d'une scène, frère du dossier des dialogues.

    Args:
        base_dir: Dossier des documents (``Assets/Dialogue``).
        document_id: Identifiant du document (stem du fichier).

    Returns:
        ``<base_dir>/../Versions/{document_id}.versions``.
    """
    return base_dir.parent / VERSIONS_DIRECTORY / f"{document_id}{VERSIONS_SUFFIX}"


def is_version_filename(name: str) -> bool:
    """Vrai pour un fichier qu'écrit ce service : l'index ou une version."""
    return name == _INDEX_FILENAME or is_version_content_filename(name)


def is_version_content_filename(name: str) -> bool:
    """Vrai pour le fichier d'une version (``<versionId>.json``)."""
    return name.endswith(".json") and _VERSION_ID.fullmatch(name.removesuffix(".json")) is not None


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def normalize_timestamp(value: str) -> str:
    """Date ISO UTC (suffixe ``Z``) ; SQLite écrit une date sans fuseau, en UTC."""
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return _iso(parsed)


def _parse(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _fingerprint(state: SceneState) -> str:
    canonical = json.dumps(
        state.as_payload(), ensure_ascii=False, sort_keys=True, separators=(",", ":")
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def parse_document(content: bytes | None) -> dict[str, Any] | None:
    """Document lu depuis ses octets, à la forme canonique ; ``None`` si absent ou illisible."""
    if content is None:
        return None
    try:
        raw = json.loads(content.decode("utf-8"))
    except ValueError:
        return None
    return to_canonical_document(raw) if isinstance(raw, (list, dict)) else None


def parse_object(content: bytes | None) -> dict[str, Any] | None:
    """Objet JSON (fiche, layout) ; ``None`` si absent ou illisible."""
    if content is None:
        return None
    try:
        raw = json.loads(content.decode("utf-8"))
    except ValueError:
        return None
    return raw if isinstance(raw, dict) else None


def _nodes(document: dict[str, Any]) -> list[dict[str, Any]]:
    nodes = document.get("nodes")
    return [node for node in nodes if isinstance(node, dict)] if isinstance(nodes, list) else []


def _nodes_by_id(document: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {node["id"]: node for node in _nodes(document) if isinstance(node.get("id"), str)}


def _has_text(value: object) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _choices(node: dict[str, Any]) -> list[dict[str, Any]]:
    choices = node.get("choices")
    return [c for c in choices if isinstance(c, dict)] if isinstance(choices, list) else []


def _is_written(node: dict[str, Any]) -> bool:
    """Une carte vide n'a rien à perdre : la supprimer ne garde pas de version."""
    return (
        _has_text(node.get("line"))
        or _has_text(node.get("title"))
        or any(_has_text(choice.get("text")) for choice in _choices(node))
    )


def _same_content(kept: dict[str, Any], removed: dict[str, Any], links: tuple[str, ...]) -> bool:
    """Même contenu, hors statut et hors liens tombés avec leur cible."""
    ignored = {*links, "status", "choices"}
    if {k: v for k, v in kept.items() if k not in ignored} != {
        k: v for k, v in removed.items() if k not in ignored
    }:
        return False
    return all(
        kept.get(field) == removed.get(field) or removed.get(field) in (None, "", "END")
        for field in links
    )


def _contains_reply(document: dict[str, Any], removed: dict[str, Any]) -> bool:
    kept = _nodes_by_id(document).get(str(removed.get("id")))
    if kept is None or not _same_content(kept, removed, _NODE_LINKS):
        return False
    kept_choices, removed_choices = _choices(kept), _choices(removed)
    return len(kept_choices) == len(removed_choices) and all(
        _same_content(before, after, _CHOICE_LINKS)
        for before, after in zip(kept_choices, removed_choices)
    )


def _typed_further(former: object, latest: object) -> bool:
    """``latest`` est-il ``former`` où l'on a seulement continué d'écrire ?

    Chaque texte n'a reçu qu'un ajout d'un seul tenant : ``former`` s'y lit encore en entier.
    """
    if isinstance(former, str) and isinstance(latest, str):
        kept = len(os.path.commonprefix([former, latest]))
        return len(former) <= len(latest) and latest.endswith(former[kept:])
    if isinstance(former, dict) and isinstance(latest, dict):
        return all(
            key in latest and _typed_further(value, latest[key]) for key, value in former.items()
        )
    if isinstance(former, list) and isinstance(latest, list):
        return len(former) <= len(latest) and all(map(_typed_further, former, latest))
    return former == latest


def _layout_loses_something(before: dict[str, Any], after: dict[str, Any]) -> bool:
    """Un layout qui ne fait que gagner une vue n'a rien remplacé."""
    return any(key not in after or after[key] != value for key, value in before.items())


@dataclass(frozen=True)
class _CachedIndex:
    signature: tuple[int, int]
    versions: tuple[SceneVersion, ...]


class SceneVersionService:
    """Garde, élague, liste, lit et nomme les versions d'une scène.

    Sans contrôle d'accès ni verrou : l'appelant (``DocumentPersistenceService``) tient les deux.
    """

    def __init__(
        self,
        resolve_username: Callable[[str], str | None] | None = None,
        clock: Callable[[], datetime] = _utc_now,
    ) -> None:
        """Initialise le service.

        Args:
            resolve_username: Nom d'utilisateur d'un identifiant, ou ``None`` s'il est inconnu.
            clock: Horloge (UTC, avec fuseau), injectée par les tests.
        """
        self._resolve_username = resolve_username
        self._clock = clock
        self._indexes: dict[Path, _CachedIndex] = {}
        # Un enregistrement qui ne change rien rafraîchit pourtant l'index SQLite : la date réelle
        # de l'état courant est retenue ici tant qu'elle diffère de celle de l'index.
        self._stamps: dict[Path, SceneStamp] = {}
        # Restauration dont le document était déjà le bon : seules des positions peuvent encore changer.
        self._restored_documents: set[Path] = set()

    def username_of(self, user_id: str | None) -> str | None:
        """Nom affiché d'un auteur ; ``None`` s'il est inconnu ou introuvable."""
        if not user_id or self._resolve_username is None:
            return None
        try:
            return self._resolve_username(user_id)
        except Exception:
            logger.warning("Auteur de version non résolu : %s", user_id, exc_info=True)
            return None

    def current_stamp(self, base_dir: Path, document_id: str, recorded: SceneStamp) -> SceneStamp:
        """Dernière vraie modification de la scène ; ``recorded`` est celle de l'index."""
        return self._stamps.get(scene_versions_dir(base_dir, document_id), recorded)

    def after_document_write(
        self,
        base_dir: Path,
        document_id: str,
        before: SceneState,
        after_document: dict[str, Any],
        after_scene: dict[str, Any] | None,
        recorded: SceneStamp,
        origin: RequestedOrigin | None,
    ) -> None:
        """Garde, si une règle le demande, l'état qu'un enregistrement du document remplace.

        Trois origines viennent d'un enregistrement parti d'une révision périmée : ``conflict``
        (un même champ écrit des deux côtés, l'autre texte n'est plus que là) se garde toujours, à
        la place du conflit d'avant s'il n'en était que le début (``_outgrown``) ; ``merge`` (rien
        n'est perdu) se garde au premier, puis au rythme de l'écriture ; ``recovery`` (la scène
        récupérée d'une sauvegarde cède à celle d'un onglet ouvert avant) se garde toujours.
        """
        directory = scene_versions_dir(base_dir, document_id)
        stamp = self._stamps.get(directory, recorded)
        self._restored_documents.discard(directory)
        if before.document == after_document and before.scene == after_scene:
            self._stamps[directory] = stamp
            if origin == "restore":
                self._restored_documents.add(directory)
            return
        self._stamps.pop(directory, None)
        versions = self._read_index(directory)
        chosen: VersionOrigin | None = origin
        if chosen == "merge" and self._follows_merge(versions):
            chosen = None
        if chosen is None and self._loses_reply(directory, versions, before.document, after_document):
            chosen = "deletion"
        if chosen is None and self._is_due(versions):
            chosen = "writing"
        if chosen is not None:
            self._keep(directory, versions, before, stamp, chosen)

    def after_layout_write(
        self,
        base_dir: Path,
        document_id: str,
        before: SceneState,
        after_layout: dict[str, Any],
        recorded: SceneStamp,
    ) -> None:
        """Garde l'état d'avant un déplacement : au rythme de l'écriture, ou s'il vient d'une restauration."""
        directory = scene_versions_dir(base_dir, document_id)
        restored = directory in self._restored_documents
        self._restored_documents.discard(directory)
        stamp = self._stamps.get(directory, recorded)
        if before.layout is None or not _layout_loses_something(before.layout, after_layout):
            self._stamps[directory] = stamp
            return
        self._stamps.pop(directory, None)
        versions = self._read_index(directory)
        if restored or self._is_due(versions):
            self._keep(directory, versions, before, stamp, "restore" if restored else "writing")

    def list_versions(self, base_dir: Path, document_id: str) -> list[SceneVersion]:
        """Versions de la plus récente à la plus ancienne.

        Une version venue d'une archive se range à la date de l'état qu'elle porte, pas à celle de
        son ajout.
        """
        versions = self._read_index(scene_versions_dir(base_dir, document_id))
        listed = [version for version in reversed(versions) if version.origin != "backup"]
        for backup in (version for version in versions if version.origin == "backup"):
            at = _parse(backup.at)
            place = next((i for i, v in enumerate(listed) if _parse(v.at) <= at), len(listed))
            listed.insert(place, backup)
        return listed

    def read_version(
        self, base_dir: Path, document_id: str, version_id: str
    ) -> tuple[SceneVersion, SceneState]:
        """Lit une version entière.

        Raises:
            SceneVersionNotFoundError: Identifiant inconnu de cette scène.
            SceneVersionUnreadableError: Fichier absent ou abîmé.
        """
        directory = scene_versions_dir(base_dir, document_id)
        version = self._find(self._read_index(directory), version_id)
        payload = self._read_payload(directory / f"{version.id}.json")
        if payload is None:
            raise SceneVersionUnreadableError(version_id)
        return version, payload[0]

    def name_version(
        self, base_dir: Path, document_id: str, version_id: str, name: str | None
    ) -> SceneVersion:
        """Nomme une version, ou lui retire son nom si ``name`` est vide.

        Raises:
            SceneVersionNotFoundError: Identifiant inconnu de cette scène.
        """
        directory = scene_versions_dir(base_dir, document_id)
        versions = self._read_index(directory)
        version = self._find(versions, version_id)
        cleaned = (name or "").strip()[:VERSION_NAME_MAX_LENGTH] or None
        if cleaned == version.name:
            return version
        named = replace(version, name=cleaned)
        path = directory / f"{version.id}.json"
        payload = self._read_payload(path)
        # Le nom vit aussi dans le fichier : un index reconstruit le garde.
        if payload is not None:
            self._write_version(path, named, payload[0])
        self._write_index(directory, [named if v.id == version.id else v for v in versions])
        return named

    def delete_versions(self, base_dir: Path, document_id: str) -> None:
        """Supprime toutes les versions d'une scène ; sans effet s'il n'y en a pas."""
        directory = scene_versions_dir(base_dir, document_id)
        self._forget(directory)
        if directory.exists():
            shutil.rmtree(directory)

    def add_backup(
        self, base_dir: Path, document_id: str, state: SceneState, stamp: SceneStamp, name: str
    ) -> SceneVersion:
        """Ajoute l'état tiré d'une archive, nommé ; le même état sous le même nom n'est pas doublé."""
        directory = scene_versions_dir(base_dir, document_id)
        versions = self._read_index(directory)
        fingerprint = _fingerprint(state)
        for version in versions:
            if (version.origin, version.name, version.fingerprint) == ("backup", name, fingerprint):
                return version
        now = self._clock()
        version = self._new_version(versions, state, stamp, "backup", name, fingerprint, now)
        path = directory / f"{version.id}.json"
        existed = directory.exists()
        directory.mkdir(parents=True, exist_ok=True)
        try:
            self._write_version(path, version, state)
            self._write_index(directory, [*versions, version])
        except BaseException:
            path.unlink(missing_ok=True)
            if not existed:
                shutil.rmtree(directory, ignore_errors=True)
            raise
        return version

    @contextmanager
    def installing(
        self, base_dir: Path, document_id: str, files: Mapping[str, bytes]
    ) -> Iterator[None]:
        """Pose les versions d'une scène recréée ; un échec dans le bloc rend le dossier d'avant.

        Args:
            base_dir: Dossier des documents.
            document_id: Scène recréée.
            files: Octets par nom de fichier (``is_version_filename``) ; vide : aucune version.
        """
        directory = scene_versions_dir(base_dir, document_id)
        self._forget(directory)
        # Un dossier resté là appartient à une scène disparue : mis de côté le temps de réussir.
        aside: Path | None = None
        if directory.exists():
            aside = directory.with_name(f".{directory.name}.{uuid4().hex}.old")
            os.replace(directory, aside)
        try:
            for name, content in files.items():
                directory.mkdir(parents=True, exist_ok=True)
                (directory / name).write_bytes(content)
            yield
        except BaseException:
            shutil.rmtree(directory, ignore_errors=True)
            if aside is not None:
                os.replace(aside, directory)
            raise
        finally:
            self._forget(directory)
        if aside is not None:
            shutil.rmtree(aside, ignore_errors=True)

    def _forget(self, directory: Path) -> None:
        self._indexes.pop(directory, None)
        self._stamps.pop(directory, None)
        self._restored_documents.discard(directory)

    @staticmethod
    def _find(versions: Iterable[SceneVersion], version_id: str) -> SceneVersion:
        for version in versions:
            if version.id == version_id:
                return version
        raise SceneVersionNotFoundError(version_id)

    @staticmethod
    def _last_kept(versions: list[SceneVersion]) -> SceneVersion | None:
        """Dernière version gardée par un enregistrement ; celles d'une archive ne comptent pas."""
        return next((version for version in reversed(versions) if version.origin != "backup"), None)

    @staticmethod
    def _last_paced(versions: list[SceneVersion]) -> SceneVersion | None:
        """Dernière version qui compte dans le rythme de l'écriture ; un conflit ne le retient pas."""
        return next(
            (v for v in reversed(versions) if v.origin not in ("backup", "conflict")), None
        )

    def _is_due(self, versions: list[SceneVersion]) -> bool:
        last = self._last_paced(versions)
        return last is None or self._clock() - _parse(last.kept_at) > VERSION_COALESCE

    def _follows_merge(self, versions: list[SceneVersion]) -> bool:
        """Écriture à deux déjà gardée depuis peu : chaque pause de frappe y est une fusion."""
        last = self._last_paced(versions)
        return last is not None and last.origin == "merge" and not self._is_due(versions)

    def _loses_reply(
        self,
        directory: Path,
        versions: list[SceneVersion],
        before: dict[str, Any],
        after: dict[str, Any],
    ) -> bool:
        """Une réplique écrite part-elle sans que la dernière version la contienne telle quelle ?"""
        remaining = _nodes_by_id(after)
        removed = [
            node
            for node_id, node in _nodes_by_id(before).items()
            if node_id not in remaining and _is_written(node)
        ]
        if not removed:
            return False
        last = self._last_kept(versions)
        payload = self._read_payload(directory / f"{last.id}.json") if last else None
        if payload is None:
            return True
        return not all(_contains_reply(payload[0].document, node) for node in removed)

    def _keep(
        self,
        directory: Path,
        versions: list[SceneVersion],
        state: SceneState,
        stamp: SceneStamp,
        origin: VersionOrigin,
    ) -> None:
        now = self._clock()
        fingerprint = _fingerprint(state)
        last = self._last_kept(versions)
        if last is not None and last.fingerprint == fingerprint:
            again = replace(last, kept_at=_iso(now))
            self._write_index(directory, [again if v.id == last.id else v for v in versions])
            return
        version = self._new_version(versions, state, stamp, origin, None, fingerprint, now)
        outgrown = self._outgrown(directory, versions, version, state)
        others = [v for v in versions if v not in outgrown]
        directory.mkdir(parents=True, exist_ok=True)
        self._write_version(directory / f"{version.id}.json", version, state)
        kept, dropped = self._prune([*others, version])
        self._write_index(directory, kept)
        for old in [*outgrown, *dropped]:
            unlink_with_retry(directory / f"{old.id}.json")

    def _outgrown(
        self,
        directory: Path,
        versions: list[SceneVersion],
        latest: SceneVersion,
        state: SceneState,
    ) -> list[SceneVersion]:
        """Conflits récents dont ``latest`` porte tout le texte : la même frappe, un peu plus loin.

        À deux dans la même réplique, il y a un conflit par frappe : les garder tous noierait, puis
        chasserait par le plafond, le seul qui tient le texte d'une autre réplique.
        """
        if latest.origin != "conflict":
            return []
        since = _parse(latest.kept_at) - VERSION_COALESCE

        def is_outgrown(version: SceneVersion) -> bool:
            if (version.origin, version.name, version.by) != ("conflict", None, latest.by):
                return False
            if _parse(version.kept_at) < since:
                return False
            payload = self._read_payload(directory / f"{version.id}.json")
            return (
                payload is not None
                and _typed_further(payload[0].document, state.document)
                and _typed_further(payload[0].scene, state.scene)
            )

        return [version for version in versions if is_outgrown(version)]

    def _new_version(
        self,
        versions: list[SceneVersion],
        state: SceneState,
        stamp: SceneStamp,
        origin: VersionOrigin,
        name: str | None,
        fingerprint: str,
        now: datetime,
    ) -> SceneVersion:
        return SceneVersion(
            id=self._next_id(versions, now),
            at=stamp.at,
            by=self.username_of(stamp.by),
            origin=origin,
            name=name,
            reply_count=count_replies(_nodes(state.document)),
            kept_at=_iso(now),
            fingerprint=fingerprint,
        )

    @staticmethod
    def _prune(versions: list[SceneVersion]) -> tuple[list[SceneVersion], list[SceneVersion]]:
        """Les plus anciennes sans nom partent au-delà du plafond ; une version nommée reste."""
        unnamed = [version for version in versions if version.name is None]
        conflicts = [version for version in unnamed if version.origin == "conflict"]
        others = [version for version in unnamed if version.origin != "conflict"]
        dropped = [*conflicts[:-MAX_UNNAMED_VERSIONS], *others[:-MAX_UNNAMED_VERSIONS]]
        gone = {version.id for version in dropped}
        return [version for version in versions if version.id not in gone], dropped

    @staticmethod
    def _next_id(versions: list[SceneVersion], now: datetime) -> str:
        """Identifiant horodaté, toujours après le dernier : l'ordre des ids est celui des versions."""
        candidate = now.astimezone(timezone.utc).strftime(_STAMP_FORMAT)
        if versions and candidate <= versions[-1].id:
            last = datetime.strptime(versions[-1].id, _STAMP_FORMAT)
            candidate = (last + timedelta(microseconds=1)).strftime(_STAMP_FORMAT)
        return candidate

    def _read_index(self, directory: Path) -> list[SceneVersion]:
        """Index de la plus ancienne à la plus récente ; reconstruit s'il est abîmé ou absent."""
        path = directory / _INDEX_FILENAME
        try:
            stat = path.stat()
        except FileNotFoundError:
            self._indexes.pop(directory, None)
            return self._rebuild_index(directory) if directory.is_dir() else []
        signature = (stat.st_mtime_ns, stat.st_size)
        cached = self._indexes.get(directory)
        if cached is not None and cached.signature == signature:
            return list(cached.versions)
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            versions = [_version_from(entry) for entry in raw["versions"]]
        except (ValueError, KeyError, TypeError):
            logger.warning("Index de versions illisible, reconstruit : %s", path)
            return self._rebuild_index(directory)
        self._indexes[directory] = _CachedIndex(signature, tuple(versions))
        return versions

    def _rebuild_index(self, directory: Path) -> list[SceneVersion]:
        versions: list[SceneVersion] = []
        for path in sorted(directory.glob("*.json")):
            if not _VERSION_ID.fullmatch(path.stem):
                continue
            payload = self._read_payload(path)
            if payload is not None and payload[1] is not None and payload[1].id == path.stem:
                versions.append(payload[1])
        if versions:
            try:
                self._write_index(directory, versions)
            except OSError:
                logger.warning("Index de versions reconstruit non écrit : %s", directory, exc_info=True)
        return versions

    @staticmethod
    def _read_payload(path: Path) -> tuple[SceneState, SceneVersion | None] | None:
        """Contenu et ligne d'index d'un fichier de version ; ``None`` s'il est absent ou abîmé."""
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        if not isinstance(raw, dict):
            return None
        document, scene, layout = raw.get("document"), raw.get("scene"), raw.get("layout")
        if not isinstance(document, dict) or not isinstance(document.get("nodes"), list):
            return None
        if not isinstance(scene, dict | None) or not isinstance(layout, dict | None):
            return None
        try:
            version = _version_from(raw["version"])
        except (KeyError, TypeError, ValueError):
            version = None
        return SceneState(document=document, scene=scene, layout=layout), version

    def _write_version(self, path: Path, version: SceneVersion, state: SceneState) -> None:
        self._write_json(path, {"version": asdict(version), **state.as_payload()})

    def _write_index(self, directory: Path, versions: list[SceneVersion]) -> None:
        path = directory / _INDEX_FILENAME
        self._indexes.pop(directory, None)
        self._write_json(path, {"versions": [asdict(version) for version in versions]})
        stat = path.stat()
        self._indexes[directory] = _CachedIndex((stat.st_mtime_ns, stat.st_size), tuple(versions))

    @staticmethod
    def _write_json(path: Path, payload: dict[str, Any]) -> None:
        write_text_atomic(path, json.dumps(payload, ensure_ascii=False, separators=(",", ":")))


def _version_from(entry: dict[str, Any]) -> SceneVersion:
    """Ligne d'index relue ; lève si elle est incomplète."""
    version_id, origin, name, by = entry["id"], entry["origin"], entry["name"], entry["by"]
    if not isinstance(version_id, str) or not _VERSION_ID.fullmatch(version_id):
        raise ValueError("Identifiant de version invalide")
    if origin not in _ORIGINS or not isinstance(name, str | None) or not isinstance(by, str | None):
        raise ValueError("Ligne d'index invalide")
    _parse(entry["at"])
    _parse(entry["kept_at"])
    return SceneVersion(
        id=version_id,
        at=entry["at"],
        by=by,
        origin=origin,
        name=name,
        reply_count=int(entry["reply_count"]),
        kept_at=entry["kept_at"],
        fingerprint=str(entry["fingerprint"]),
    )
