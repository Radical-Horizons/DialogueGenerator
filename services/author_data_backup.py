"""Données d'auteur hors des scènes : ce qu'une archive en prend, ce qui en sort, leur remise en place.

Chemins d'archive : ceux du dépôt (``data/app.db``, ``config/…``). La base y porte toujours ce nom,
même si ``APP_DATABASE`` la range ailleurs.

L'archive du serveur est complète. Ce qui en sort (dépôt privé, téléchargement) passe par
``without_accounts`` : ni nom, ni adresse, ni empreinte de mot de passe.
"""

from __future__ import annotations

from collections.abc import Iterable, Iterator, Mapping
from contextlib import closing
from dataclasses import dataclass
from datetime import datetime, timezone
import logging
from pathlib import Path
import re
import shutil
import sqlite3

from services.layered_config import LAYERED_FILES, local_path_of

logger = logging.getLogger(__name__)

DATABASE_PATH = "data/app.db"
#: GitHub refuse un fichier de plus de 100 Mo, et avec lui tout l'envoi, scènes comprises.
PART_BYTES = 50 * 1024 * 1024
#: Secrets exclus par construction : ni ``.env``, ni ``data/gdd_notion_sync/notion_token.secret``.
AUTHOR_FILES = (
    *(local_path_of(Path(relative)).as_posix() for relative in LAYERED_FILES),
    "data/context-rules/rules.json",
    "data/validation-rules/context-dropping.json",
    "data/cost_budgets.json",
)
AUTHOR_FOLDERS = (
    "data/templates/custom",
    "data/templates/versions",
    "data/author_profiles",
    "data/gdd_images",
    "data/ab-tests",
)

_IGNORED_SUFFIX = ".tmp"
_IGNORED_NAMES = {".gitkeep"}
# Ces noms finissent dans un flux ``git fast-import`` et sur un disque Windows.
_SEGMENT = re.compile(r"(?!\.{1,2}$)[\w.\-]+")
_DATABASE_PART = re.compile(rf"{re.escape(DATABASE_PATH)}\.\d{{3}}")
_WAL_COMPANIONS = ("", "-wal", "-shm")
# Octets 18 et 19 d'un fichier SQLite : 2 = journal WAL, refusé par une base en mémoire.
_WAL_VERSION, _ROLLBACK_VERSION = b"\x02\x02", b"\x01\x01"

# Lu à l'appel : la fixture ``isolated_local_state`` de ``tests/conftest.py`` le redirige.
_AUTHOR_DATA_ROOT = Path(__file__).resolve().parent.parent


class DatabaseInUseError(RuntimeError):
    """L'application tient encore la base : la remplacer perdrait ses écritures."""


@dataclass(frozen=True)
class DormantAccount:
    """Compte revenu sans nom ni mot de passe, à rouvrir."""

    id: str
    role: str
    scenes: int
    conversations: int


def default_author_data_root() -> Path:
    """Racine du dépôt."""
    return _AUTHOR_DATA_ROOT


def is_author_file(path: str) -> bool:
    """Vrai si une archive peut porter ce chemin."""
    if path == DATABASE_PATH or path in AUTHOR_FILES or _DATABASE_PART.fullmatch(path):
        return True
    return all(_SEGMENT.fullmatch(part) for part in path.split("/")) and any(
        path.startswith(f"{folder}/") for folder in AUTHOR_FOLDERS
    )


def without_accounts(path: str, content: bytes) -> bytes:
    """Contenu d'un fichier d'auteur tel qu'il peut quitter le serveur.

    Un compte n'y garde que son identifiant et son rôle, pour que ses scènes, partages, collections
    et conversations lui restent rattachés ; ``reopen_account`` lui rend un nom et un mot de passe.

    Raises:
        sqlite3.DatabaseError: Base illisible.
    """
    if path != DATABASE_PATH:
        return content
    if content[18:20] == _WAL_VERSION:
        content = content[:18] + _ROLLBACK_VERSION + content[20:]
    with closing(sqlite3.connect(":memory:")) as copy:
        copy.deserialize(content)
        with copy:
            copy.execute(
                "UPDATE users SET username = id, email = '', hashed_password = '', is_active = 0"
            )
            _empty_audit_log(copy)
            # Texte des scènes, déjà dans l'archive ; l'application refait l'index au démarrage.
            copy.execute("DELETE FROM dialogues_search_fts")
            copy.execute("UPDATE dialogues_search_meta SET last_rebuild_at = NULL")
        # Les lignes d'avant restent sinon lisibles dans les pages libres.
        copy.execute("VACUUM")
        return copy.serialize()


def _empty_audit_log(copy: sqlite3.Connection) -> None:
    """Vide le journal, qui nomme des comptes à chaque ligne ; ses déclencheurs refusent un DELETE."""
    schema = copy.execute(
        "SELECT sql FROM sqlite_master WHERE tbl_name = 'audit_logs' AND sql IS NOT NULL ORDER BY rowid"
    ).fetchall()
    copy.execute("DROP TABLE audit_logs")
    for (statement,) in schema:
        copy.execute(statement)


def in_parts(path: str, content: bytes) -> dict[str, bytes]:
    """Un fichier d'auteur tel qu'il sort : la base, seul fichier sans borne, se coupe au besoin."""
    if path != DATABASE_PATH or len(content) <= PART_BYTES:
        return {path: content}
    return {
        f"{path}.{number:03d}": content[start : start + PART_BYTES]
        for number, start in enumerate(range(0, len(content), PART_BYTES), start=1)
    }


def whole(files: Iterable[tuple[str, bytes]]) -> Iterator[tuple[str, bytes]]:
    """Inverse de ``in_parts`` : les mêmes fichiers, la base rassemblée."""
    parts: list[bytes] = []
    for path, content in files:
        if _DATABASE_PART.fullmatch(path):
            parts.append(content)
        else:
            yield path, content
    if parts:
        yield DATABASE_PATH, b"".join(parts)


@dataclass(frozen=True)
class AuthorData:
    """Où vivent les données d'auteur de cette installation."""

    root: Path
    database: Path

    def read(self) -> Iterator[tuple[str, bytes]]:
        """Chaque fichier, par chemin d'archive, la base d'abord.

        Raises:
            OSError: Fichier présent et illisible.
            sqlite3.Error: Base absente, illisible ou abîmée.
        """
        yield DATABASE_PATH, self._database_copy()
        for relative, path in self._files():
            try:
                yield relative, path.read_bytes()
            except FileNotFoundError:
                continue

    def restore(self, files: Mapping[str, bytes], now: datetime) -> Path:
        """Remet les données d'une archive ; celles en place partent dans un dossier daté.

        Service arrêté. Rien ne bouge tant que tout n'est pas écrit à côté.

        Args:
            files: Contenu par chemin d'archive, base comprise.
            now: Heure courante, avec fuseau, qui nomme le dossier des données remplacées.

        Returns:
            Le dossier des données remplacées.

        Raises:
            DatabaseInUseError: L'application tourne encore ; rien n'a bougé.
            OSError: Écriture ou déplacement impossible.
        """
        stamp = f"{now.astimezone(timezone.utc):%Y%m%dT%H%M%SZ}"
        incoming = self.root / "data" / f".restauration-{stamp}"
        replaced = self.root / "data" / f"avant-restauration-{stamp}"
        try:
            for relative, content in files.items():
                target = incoming / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(content)
            self._release_database()
            for suffix in _WAL_COMPANIONS:
                current = self.database.with_name(self.database.name + suffix)
                if current.exists():
                    _move(current, replaced / f"{DATABASE_PATH}{suffix}")
            for relative, path in list(self._files()):
                _move(path, replaced / relative)
            for relative in files:
                target = self.database if relative == DATABASE_PATH else self.root / relative
                _move(incoming / relative, target)
        finally:
            shutil.rmtree(incoming, ignore_errors=True)
        return replaced

    def dormant_accounts(self) -> list[DormantAccount]:
        """Comptes sans nom ni mot de passe, le plus fourni en scènes d'abord."""
        with closing(self._connect()) as database:
            rows = database.execute(
                """
                SELECT id, role,
                    (SELECT COUNT(*) FROM dialogues_index WHERE owner_id = users.id),
                    (SELECT COUNT(*) FROM ai_conversations WHERE owner_id = users.id)
                FROM users WHERE username = id AND hashed_password = ''
                ORDER BY 3 DESC, 4 DESC, id
                """
            ).fetchall()
        return [DormantAccount(*row) for row in rows]

    def reopen_account(self, user_id: str, username: str, hashed_password: str) -> None:
        """Rend un nom et un mot de passe à un compte sans l'un ni l'autre.

        Args:
            user_id: Identifiant donné par ``dormant_accounts``.
            username: Nom, dans sa forme canonique.
            hashed_password: Empreinte du nouveau mot de passe.

        Raises:
            LookupError: Aucun compte à rouvrir sous cet identifiant.
            sqlite3.IntegrityError: Nom déjà pris.
        """
        with closing(self._connect()) as database, database:
            reopened = database.execute(
                """
                UPDATE users
                SET username = ?, hashed_password = ?, is_active = 1,
                    token_version = token_version + 1, updated_at = ?
                WHERE id = ? AND hashed_password = ''
                """,
                (username, hashed_password, datetime.now(timezone.utc).isoformat(), user_id),
            )
            if reopened.rowcount != 1:
                raise LookupError(user_id)

    def _files(self) -> Iterator[tuple[str, Path]]:
        for relative in AUTHOR_FILES:
            path = self.root / relative
            if path.is_file():
                yield relative, path
        for folder in AUTHOR_FOLDERS:
            for path in sorted((self.root / folder).rglob("*")):
                if (
                    not path.is_file()
                    or path.name in _IGNORED_NAMES
                    or path.suffix == _IGNORED_SUFFIX
                ):
                    continue
                relative = path.relative_to(self.root).as_posix()
                if is_author_file(relative):
                    yield relative, path
                else:
                    logger.warning("Fichier ignoré par la sauvegarde, nom invalide : %s", relative)

    def _connect(self, timeout: float = 30.0) -> sqlite3.Connection:
        """Connexion à la base existante ; une base absente n'est pas créée vide."""
        return sqlite3.connect(f"{self.database.resolve().as_uri()}?mode=rw", uri=True, timeout=timeout)

    def _database_copy(self) -> bytes:
        """Image cohérente de la base, sans son journal WAL, l'application continuant d'écrire."""
        with closing(self._connect()) as source, closing(sqlite3.connect(":memory:")) as copy:
            source.backup(copy)
            [(verdict,)] = copy.execute("PRAGMA quick_check(1)").fetchall()
            if verdict != "ok":
                # Une copie abîmée passerait pour bonne, puis chasserait les précédentes.
                raise sqlite3.DatabaseError("Base abîmée")
            return copy.serialize()

    def _release_database(self) -> None:
        """Referme le journal WAL dans la base ; impossible tant qu'un autre processus la tient."""
        if not self.database.exists():
            return
        try:
            with closing(self._connect(timeout=0)) as database:
                database.execute("PRAGMA journal_mode=DELETE")
        except sqlite3.DatabaseError as exc:
            if getattr(exc, "sqlite_errorcode", None) == sqlite3.SQLITE_BUSY:
                raise DatabaseInUseError(str(self.database)) from exc
            # Base abîmée : c'est peut-être pour elle qu'on restaure ; elle part à côté telle quelle.


def _move(source: Path, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.move(source, target)
