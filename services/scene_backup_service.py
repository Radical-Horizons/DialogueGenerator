"""Sauvegarde des scènes et des données d'auteur (story 10.3, R4) : créer, lister, faire tourner, récupérer.

Le dossier des archives fait foi : l'échéance, la liste et la rotation s'y lisent, aucun registre
ne peut en diverger. ``state.json`` ne garde que ce qu'une archive ne dit pas (derniers échecs,
dernier envoi).
"""

from __future__ import annotations

from concurrent.futures import Future
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta, timezone
import errno
import json
import logging
import os
from pathlib import Path
import re
import sqlite3
import sys
import tempfile
import threading
from typing import IO, Any, Callable, Iterator, Literal, Mapping
from uuid import uuid4
from zoneinfo import ZoneInfo

from services.author_data_backup import AuthorData
from services.document_id_validation import validate_document_id
from services.document_persistence_service import (
    DocumentPersistenceService,
    RecoveredScene,
    SceneFiles,
)
from services.scene_backup_archive import (
    TEMPORARY_SUFFIX,
    ArchivedScene,
    SceneArchiveUnreadableError,
    SceneManifest,
    read_archive,
    read_archived_scene,
    read_outside_tree,
    write_archive,
    write_tree,
)
from services.scene_backup_heartbeat import SceneBackupHeartbeat
from services.scene_backup_remote import (
    SEND_FAILED,
    SceneBackupRemote,
    SceneBackupRemoteError,
)

logger = logging.getLogger(__name__)

PARIS = ZoneInfo("Europe/Paris")
BACKUP_HOUR = 4
DAILY_KEPT = 14
MONTHLY_KEPT = 6
LAST_KEPT_TODAY = 9
RETRY_DELAY = timedelta(hours=1)

DISK_FULL = "disque du serveur plein"
WRITE_FAILED = "écriture impossible dans le dossier des sauvegardes"
READ_FAILED = "une scène ne peut pas être lue sur le disque"
AUTHOR_DATA_UNREADABLE = "la base des comptes ou un fichier d'auteur ne peut pas être lu"
NO_SCENE_LEFT = "aucune scène trouvée sur le serveur, alors que la dernière sauvegarde en contient"
UNEXPECTED = "erreur inattendue du serveur"

_STATE_FILENAME = "state.json"
_OWN_NAME = re.compile(r"scenes-(\d{8}T\d{6}Z)")
_NAME_FORMAT = "%Y%m%dT%H%M%SZ"
_DISK_FULL_ERRORS = {errno.ENOSPC, getattr(errno, "EDQUOT", errno.ENOSPC)}
#: Équivalents Windows de ENOSPC : disque plein, descripteur plein.
_DISK_FULL_WINERRORS = {39, 112}
_MONTHS = (
    "janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split()
)

RemoteStatus = Literal["off", "pending", "sending", "sent", "failed"]


class SceneBackupError(RuntimeError):
    """Sauvegarde impossible ; ``reason`` est montrable telle quelle."""

    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason

    @property
    def disk_full(self) -> bool:
        """Vrai si c'est la place qui manque."""
        return self.reason == DISK_FULL


class SceneArchiveNotFoundError(LookupError):
    """Aucune archive de cet identifiant, ou scène absente de l'archive."""


@dataclass(frozen=True)
class SceneArchive:
    """Une archive du dossier ; ``manifest`` vaut ``None`` si elle est illisible.

    ``kept_as`` : ``monthly`` si seule la règle des mois la garde ; ``None`` hors rotation.
    """

    id: str
    path: Path
    created_at: datetime
    size: int
    manifest: SceneManifest | None
    own: bool
    kept_as: Literal["daily", "monthly"] | None = None

    @property
    def day(self) -> date:
        """Jour de Paris."""
        return self.created_at.astimezone(PARIS).date()


@dataclass(frozen=True)
class BackupRemoteState:
    """Où en est la copie hors du serveur."""

    status: RemoteStatus
    at: datetime | None = None
    reason: str | None = None


@dataclass(frozen=True)
class BackupOverview:
    """Ce que montre la section Sauvegardes."""

    archives: list[SceneArchive]
    late_days: int | None
    late: bool
    failure: str | None
    running: bool
    remote: BackupRemoteState


@dataclass(frozen=True)
class SceneRecovery:
    """Résultat d'une récupération, tel que l'écran l'affiche."""

    scene: RecoveredScene
    version_name: str


def backup_version_name(created_at: datetime) -> str:
    """« Sauvegarde du 24 décembre 2026 », au jour de Paris."""
    day = created_at.astimezone(PARIS).date()
    number = "1er" if day.day == 1 else str(day.day)
    return f"Sauvegarde du {number} {_MONTHS[day.month - 1]} {day.year}"


class SceneBackupService:
    """Archives des scènes et des données d'auteur : une par nuit, plus celles qu'on demande."""

    def __init__(
        self,
        persistence: DocumentPersistenceService,
        documents_dir: Callable[[], Path | None],
        author_data: AuthorData,
        directory: Path,
        remote: SceneBackupRemote | None = None,
        heartbeat: SceneBackupHeartbeat | None = None,
        *,
        clock: Callable[[], datetime] = lambda: datetime.now(timezone.utc),
    ) -> None:
        """Prépare le service ; le dossier naît à la première sauvegarde.

        Args:
            persistence: Autorité d'écriture des scènes, qui les lit et les récupère sous verrou.
            documents_dir: Dossier des dialogues.
            author_data: Comptes, conversations, templates, profils, images et réglages locaux.
            directory: Dossier des archives, hors de celui de l'application en production.
            remote: Dépôt privé ; ``None`` si aucun n'est réglé.
            heartbeat: Surveillant extérieur ; ``None`` si aucun n'est réglé.
            clock: Heure courante, avec fuseau.
        """
        self._persistence = persistence
        self._documents_dir = documents_dir
        self._author_data = author_data
        self._directory = directory
        self._remote = remote
        self._heartbeat = heartbeat
        self._clock = clock
        self._lock = threading.Lock()
        self._creation: Future[SceneArchive] | None = None
        self._state_lock = threading.Lock()
        self._memory_state: dict[str, Any] | None = None
        self._send_lock = threading.Lock()
        self._sending: threading.Thread | None = None
        self._send_again = False
        self._manifests: dict[str, tuple[tuple[int, int], SceneManifest | None]] = {}

    # --- Créer ---------------------------------------------------------------------------------

    def create(self) -> SceneArchive:
        """Archive tout ; une demande faite pendant une autre en a le résultat.

        Raises:
            SceneBackupError: Rien n'a été écrit ; ``reason`` dit pourquoi.
        """
        with self._lock:
            running = self._creation
            if running is None:
                mine: Future[SceneArchive] = Future()
                self._creation = mine
        if running is not None:
            return running.result()
        try:
            archive = self._create()
        except BaseException as exc:
            mine.set_exception(exc)
            raise
        else:
            mine.set_result(archive)
            return archive
        finally:
            with self._lock:
                self._creation = None

    def _create(self) -> SceneArchive:
        now = self._clock().astimezone(timezone.utc).replace(microsecond=0)
        try:
            base_dir = self._documents_dir()
            if base_dir is None:
                raise SceneBackupError("dossier des scènes introuvable")
            self._directory.mkdir(parents=True, exist_ok=True)
            if sys.platform != "win32":
                self._directory.chmod(0o700)
            created_at = now
            while (path := self._directory / f"scenes-{created_at:{_NAME_FORMAT}}.zip").exists():
                created_at += timedelta(seconds=1)
            manifest = write_archive(
                path, created_at, self._read_scenes(base_dir), self._read_author_data()
            )
            size = self._remember(path, manifest)
        except SceneBackupError as exc:
            self._note(last_failure={"at": now.isoformat(), "reason": exc.reason})
            raise
        except (OSError, SceneArchiveUnreadableError) as exc:
            reason = DISK_FULL if _is_disk_full(exc) else WRITE_FAILED
            logger.error("Sauvegarde des scènes impossible : %s", reason, exc_info=True)
            self._note(last_failure={"at": now.isoformat(), "reason": reason})
            raise SceneBackupError(reason) from exc
        except Exception as exc:
            logger.exception("Sauvegarde des scènes interrompue")
            self._note(last_failure={"at": now.isoformat(), "reason": UNEXPECTED})
            raise SceneBackupError(UNEXPECTED) from exc
        self._note(last_failure=None)
        unreadable = [scene.document_id for scene in manifest.scenes if not scene.readable]
        if unreadable:
            logger.warning("Scènes au JSON illisible, archivées telles quelles : %s", unreadable)
        logger.info("Scènes sauvegardées : %s (%d scènes)", path.name, len(manifest.scenes))
        self._rotate()
        return SceneArchive(path.stem, path, created_at, size, manifest, own=True, kept_as="daily")

    def _read_scenes(self, base_dir: Path) -> Iterator[SceneFiles]:
        found = False
        for path in sorted(base_dir.glob("*.json")):
            if path.name.endswith(".layout.json"):
                continue
            try:
                valid = validate_document_id(path.stem) == path.stem
            except ValueError:
                valid = False
            if not valid:
                logger.warning("Fichier ignoré par la sauvegarde, nom invalide : %s", path.name)
                continue
            try:
                scene = self._persistence.read_scene_files(base_dir, path.stem)
            except OSError as exc:
                # Une archive sans elle passerait pour complète, puis chasserait les bonnes.
                logger.error("Scène illisible sur le disque : %s", path.name, exc_info=True)
                raise SceneBackupError(READ_FAILED) from exc
            if scene is not None:
                found = True
                yield scene
        if found:
            return
        latest = next((archive.manifest for archive in self._scan() if archive.manifest), None)
        if latest is not None and latest.scenes:
            # Dossier des scènes perdu : une archive vide passerait pour bonne, puis chasserait les autres.
            logger.error("Aucune scène à sauvegarder dans %s", base_dir)
            raise SceneBackupError(NO_SCENE_LEFT)

    def _read_author_data(self) -> Iterator[tuple[str, bytes]]:
        try:
            yield from self._author_data.read()
        except (OSError, sqlite3.Error) as exc:
            logger.error("Donnée d'auteur illisible", exc_info=True)
            raise SceneBackupError(AUTHOR_DATA_UNREADABLE) from exc

    # --- Lister --------------------------------------------------------------------------------

    def overview(self) -> BackupOverview:
        """État complet pour l'écran, archives de la plus récente à la plus ancienne."""
        archives = self._scan()
        kept = self._kept(archives)
        state = self._state()
        failure = state.get("last_failure")
        readable = [archive for archive in archives if archive.manifest is not None]
        late_days = (self._today() - readable[0].day).days if readable else None
        with self._lock:
            running = self._creation is not None
        return BackupOverview(
            archives=[replace(archive, kept_as=kept.get(archive.id)) for archive in archives],
            late_days=late_days,
            # Hier est normal jusqu'à la prochaine nuit, sauf si elle vient d'échouer.
            late=late_days is None or late_days >= 2 or (late_days == 1 and failure is not None),
            failure=failure["reason"] if failure else None,
            running=running,
            remote=self._remote_state(state),
        )

    def is_due(self) -> bool:
        """Vrai si la sauvegarde du jour manque, 4 h passées à Paris, hors attente d'un échec."""
        now = self._clock()
        if now.astimezone(PARIS).hour < BACKUP_HOUR:
            return False
        today = self._today()
        if any(archive.own and archive.manifest and archive.day == today for archive in self._scan()):
            return False
        failure = self._state().get("last_failure")
        return failure is None or now - datetime.fromisoformat(failure["at"]) >= RETRY_DELAY

    def scenes(self, archive_id: str) -> list[tuple[ArchivedScene, bool]]:
        """Scènes d'une archive, avec leur présence sur le serveur.

        Raises:
            SceneArchiveNotFoundError: Archive inconnue.
            SceneArchiveUnreadableError: Archive abîmée.
        """
        archive = self.find(archive_id)
        if archive.manifest is None:
            raise SceneArchiveUnreadableError(archive_id)
        base_dir = self._documents_dir()
        return [
            (scene, base_dir is not None and (base_dir / f"{scene.document_id}.json").exists())
            for scene in sorted(archive.manifest.scenes, key=lambda scene: scene.title.casefold())
        ]

    def find(self, archive_id: str) -> SceneArchive:
        """Archive par identifiant, cherché dans le dossier : il ne sert jamais à bâtir un chemin.

        Raises:
            SceneArchiveNotFoundError: Archive inconnue.
        """
        for archive in self._scan():
            if archive.id == archive_id:
                return archive
        raise SceneArchiveNotFoundError(archive_id)

    # --- Récupérer -----------------------------------------------------------------------------

    def recover(
        self, archive_id: str, document_id: str, user: Mapping[str, object]
    ) -> SceneRecovery:
        """Récupère une scène ; l'archive entière est vérifiée avant toute écriture.

        Raises:
            SceneArchiveNotFoundError: Archive inconnue, ou scène absente de l'archive.
            SceneArchiveUnreadableError: Archive abîmée ; aucune scène n'est modifiée.
            SceneContentUnreadableError: Scène archivée illisible et encore présente.
            DialogueAccessDeniedError: Invité.
        """
        archive = self.find(archive_id)
        base_dir = self._documents_dir()
        if base_dir is None:
            raise SceneArchiveNotFoundError(document_id)
        try:
            manifest, scene = read_archived_scene(archive.path, document_id)
        except FileNotFoundError as exc:
            raise SceneArchiveNotFoundError(archive_id) from exc
        except SceneArchiveUnreadableError:
            self._remember(archive.path, None)
            raise
        if scene is None:
            raise SceneArchiveNotFoundError(document_id)
        name = backup_version_name(manifest.created_at)
        return SceneRecovery(self._persistence.recover_scene(base_dir, scene, name, user), name)

    # --- Sortir du serveur ---------------------------------------------------------------------

    def outside_copy(self, archive_id: str, *, author_data: bool) -> IO[bytes]:
        """Zip téléchargeable d'une archive : jamais de compte ni de mot de passe.

        Args:
            archive_id: Archive voulue.
            author_data: Faux : les scènes seules.

        Returns:
            Fichier sans nom, au début ; sa fermeture l'efface.

        Raises:
            SceneArchiveNotFoundError: Archive inconnue.
            SceneArchiveUnreadableError: Archive abîmée : impossible d'en retirer les comptes.
        """
        archive = self.find(archive_id)
        try:
            tree = read_outside_tree(archive.path, author_data=author_data)
        except FileNotFoundError as exc:
            raise SceneArchiveNotFoundError(archive_id) from exc
        except SceneArchiveUnreadableError:
            self._remember(archive.path, None)
            raise
        copy = tempfile.TemporaryFile(dir=self._directory)
        write_tree(copy, tree)
        copy.seek(0)
        return copy

    # --- Envoyer -------------------------------------------------------------------------------

    def send_is_due(self) -> bool:
        """Vrai si une archive n'est pas encore dans le dépôt, hors attente d'un échec."""
        if self._remote is None:
            return False
        latest = self._latest_own()
        if latest is None:
            return False
        sent = self._sending_state(self._state())
        return not _covers(sent, latest) and self._may_retry(sent)

    def start_sending(self) -> None:
        """Lance l'envoi en arrière-plan ; pendant un envoi, en demande un autre à la suite."""
        if self._remote is None:
            return
        with self._send_lock:
            if self._sending is not None:
                self._send_again = True
                return
            self._sending = threading.Thread(
                target=self._send_loop, name="scene-backup-send", daemon=True
            )
            self._sending.start()

    def wait_for_sending(self, timeout: float | None = None) -> None:
        """Attend la fin de l'envoi en cours, s'il y en a un."""
        with self._send_lock:
            thread = self._sending
        if thread is not None:
            thread.join(timeout)

    def _send_loop(self) -> None:
        while True:
            try:
                self.send()
            except Exception:
                logger.exception("Envoi des sauvegardes interrompu")
            with self._send_lock:
                if not self._send_again:
                    self._sending = None
                    return
                self._send_again = False

    def send(self) -> None:
        """Envoie les archives manquantes et note le résultat ; un échec ne remonte pas."""
        if self._remote is None:
            return
        archives = [
            (archive.created_at, archive.path)
            for archive in self._scan()
            if archive.own and archive.manifest is not None
        ]
        if not archives:
            return
        previous = self._sending_state(self._state())
        try:
            self._remote.send(archives)
        except SceneBackupRemoteError as exc:
            reason = exc.reason
            logger.error("Envoi des sauvegardes impossible : %s", reason)
        except Exception as exc:
            # Sans la trace : elle citerait l'adresse ou un chemin.
            logger.error("Envoi des sauvegardes impossible : %s", type(exc).__name__)
            reason = SEND_FAILED
        else:
            until = max(created_at for created_at, _ in archives)
            self._note(
                remote={
                    "key": self._remote.key,
                    "sent_at": self._clock().isoformat(),
                    "until": until.isoformat(),
                }
            )
            return
        failed = {"key": self._remote.key, "failed_at": self._clock().isoformat(), "reason": reason}
        self._note(remote={**previous, **failed})

    # --- Prévenir le surveillant -----------------------------------------------------------------

    def signal_is_due(self) -> bool:
        """Vrai si la dernière archive est en sûreté et que le surveillant ne le sait pas encore."""
        latest = self._latest_own()
        if self._heartbeat is None or latest is None:
            return False
        state = self._state()
        if self._remote is not None and not _covers(self._sending_state(state), latest):
            return False
        signal = state.get("signal") or {}
        return not _covers(signal, latest) and self._may_retry(signal)

    def signal(self) -> None:
        """Appelle le surveillant ; un échec est journalisé et retenté plus tard."""
        latest = self._latest_own()
        if self._heartbeat is None or latest is None:
            return
        try:
            self._heartbeat.ping()
        except Exception as exc:
            # Sans le message : il citerait l'adresse.
            logger.error("Surveillant des sauvegardes injoignable : %s", type(exc).__name__)
            self._note(signal={"failed_at": self._clock().isoformat()})
        else:
            self._note(signal={"until": latest.created_at.isoformat()})

    def _latest_own(self) -> SceneArchive | None:
        return next((archive for archive in self._scan() if archive.own and archive.manifest), None)

    def _may_retry(self, attempt: Mapping[str, Any]) -> bool:
        failed_at = attempt.get("failed_at")
        return failed_at is None or (
            self._clock() - datetime.fromisoformat(failed_at) >= RETRY_DELAY
        )

    def _sending_state(self, state: Mapping[str, Any]) -> dict[str, Any]:
        """État d'envoi du dépôt réglé aujourd'hui ; celui d'un autre dépôt ne compte pas."""
        remote = state.get("remote")
        if self._remote is None or not remote or remote.get("key") != self._remote.key:
            return {}
        return dict(remote)

    def _remote_state(self, state: Mapping[str, Any]) -> BackupRemoteState:
        if self._remote is None:
            return BackupRemoteState("off")
        with self._send_lock:
            if self._sending is not None:
                return BackupRemoteState("sending")
        sent = self._sending_state(state)
        if sent.get("failed_at"):
            return BackupRemoteState(
                "failed", datetime.fromisoformat(sent["failed_at"]), sent.get("reason")
            )
        if sent.get("sent_at"):
            return BackupRemoteState("sent", datetime.fromisoformat(sent["sent_at"]))
        return BackupRemoteState("pending")

    # --- Dossier -------------------------------------------------------------------------------

    def discard_leftovers(self) -> None:
        """Retire les archives restées à moitié écrites par un arrêt du serveur."""
        with self._lock:
            if self._creation is not None:
                return
            for path in self._directory.glob(f".*{TEMPORARY_SUFFIX}"):
                try:
                    path.unlink()
                except OSError:
                    logger.warning("Reste de sauvegarde non effaçable : %s", path.name)

    def _today(self) -> date:
        return self._clock().astimezone(PARIS).date()

    def _scan(self) -> list[SceneArchive]:
        """Archives du dossier, de la plus récente à la plus ancienne, vérifiées une fois chacune."""
        archives: list[SceneArchive] = []
        for path in self._directory.glob("*.zip"):
            try:
                stat = path.stat()
                manifest = self._manifest_of(path, (stat.st_mtime_ns, stat.st_size))
            except FileNotFoundError:
                continue
            match = _OWN_NAME.fullmatch(path.stem)
            if manifest is not None:
                created_at = manifest.created_at
            else:
                created_at = _date_of_name(match) or datetime.fromtimestamp(
                    stat.st_mtime, tz=timezone.utc
                )
            archives.append(
                SceneArchive(
                    path.stem, path, created_at, stat.st_size, manifest, own=match is not None
                )
            )
        present = {archive.path.name for archive in archives}
        for name in [name for name in list(self._manifests) if name not in present]:
            self._manifests.pop(name, None)
        return sorted(archives, key=lambda archive: (archive.created_at, archive.id), reverse=True)

    def _manifest_of(self, path: Path, key: tuple[int, int]) -> SceneManifest | None:
        cached = self._manifests.get(path.name)
        if cached is not None and cached[0] == key:
            return cached[1]
        try:
            manifest: SceneManifest | None = read_archive(path)
        except SceneArchiveUnreadableError:
            logger.warning("Archive illisible : %s", path.name)
            manifest = None
        except FileNotFoundError:
            raise
        except OSError:
            # Peut-être passager (fichier tenu par un antivirus) : à relire la fois suivante.
            logger.warning("Archive inaccessible : %s", path.name, exc_info=True)
            self._manifests.pop(path.name, None)
            return None
        self._manifests[path.name] = (key, manifest)
        return manifest

    def _remember(self, path: Path, manifest: SceneManifest | None) -> int:
        stat = path.stat()
        self._manifests[path.name] = ((stat.st_mtime_ns, stat.st_size), manifest)
        return stat.st_size

    def _kept(self, archives: list[SceneArchive]) -> dict[str, Literal["daily", "monthly"]]:
        """Archives lisibles que garde la rotation, avec la règle qui les garde.

        Args:
            archives: De la plus récente à la plus ancienne.
        """
        candidates = [archive for archive in archives if archive.own and archive.manifest]
        by_day: dict[date, SceneArchive] = {}
        for archive in candidates:
            by_day.setdefault(archive.day, archive)
        days = list(by_day)
        first_of_month = {(day.year, day.month): by_day[day].id for day in days}
        kept: dict[str, Literal["daily", "monthly"]] = {
            archive_id: "monthly" for archive_id in list(first_of_month.values())[:MONTHLY_KEPT]
        }
        kept.update({by_day[day].id: "daily" for day in days[:DAILY_KEPT]})
        today = [archive.id for archive in candidates if archive.day == self._today()]
        kept.update({archive_id: "daily" for archive_id in [*today[:LAST_KEPT_TODAY], *today[-1:]]})
        return kept

    def _is_damaged(self, archive: SceneArchive) -> bool:
        """Vrai si l'archive a été lue et trouvée abîmée ; inaccessible, elle est peut-être bonne."""
        checked = self._manifests.get(archive.path.name)
        return checked is not None and checked[1] is None

    def _rotate(self) -> None:
        archives = self._scan()
        kept = self._kept(archives)
        # Une archive illisible reste montrée le temps d'une fenêtre de jours.
        oldest_day = min((archive.day for archive in archives if kept.get(archive.id) == "daily"), default=None)
        for archive in archives:
            if not archive.own or archive.id in kept:
                continue
            if archive.manifest is None and (
                not self._is_damaged(archive) or oldest_day is None or archive.day >= oldest_day
            ):
                continue
            try:
                archive.path.unlink(missing_ok=True)
            except OSError:
                logger.error(
                    "Ancienne archive non effaçable : %s", archive.path.name, exc_info=True
                )

    # --- État ----------------------------------------------------------------------------------

    def _state(self) -> dict[str, Any]:
        with self._state_lock:
            return dict(self._load_state())

    def _load_state(self) -> dict[str, Any]:
        if self._memory_state is None:
            try:
                raw = json.loads((self._directory / _STATE_FILENAME).read_text(encoding="utf-8"))
                self._memory_state = raw if isinstance(raw, dict) else {}
            except FileNotFoundError:
                self._memory_state = {}
            except (OSError, ValueError):
                logger.warning("État des sauvegardes illisible : il repart à vide.")
                self._memory_state = {}
        return self._memory_state

    def _note(self, **changes: Any) -> None:
        """Retient l'état, d'abord en mémoire : disque plein, l'échec doit rester visible."""
        with self._state_lock:
            state = {**self._load_state(), **changes}
            self._memory_state = state
            path = self._directory / _STATE_FILENAME
            temporary = path.with_name(f".{path.name}.{uuid4().hex}{TEMPORARY_SUFFIX}")
            try:
                temporary.write_text(json.dumps(state, ensure_ascii=False), encoding="utf-8")
                os.replace(temporary, path)
            except OSError:
                logger.warning("État des sauvegardes non écrit.", exc_info=True)
            finally:
                try:
                    temporary.unlink(missing_ok=True)
                except OSError:
                    pass


def _covers(attempt: Mapping[str, Any], archive: SceneArchive) -> bool:
    """Vrai si un envoi ou un signal réussi vaut déjà pour cette archive."""
    until = attempt.get("until")
    return until is not None and datetime.fromisoformat(until) >= archive.created_at


def _date_of_name(match: re.Match[str] | None) -> datetime | None:
    if match is None:
        return None
    try:
        return datetime.strptime(match[1], _NAME_FORMAT).replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _is_disk_full(exc: BaseException) -> bool:
    return isinstance(exc, OSError) and (
        exc.errno in _DISK_FULL_ERRORS or getattr(exc, "winerror", None) in _DISK_FULL_WINERRORS
    )
