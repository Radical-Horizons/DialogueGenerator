"""Données d'auteur dans les archives : contenu, sortie du serveur, remise en place."""

from __future__ import annotations

from contextlib import closing
from datetime import datetime, timezone
import json
import logging
from pathlib import Path
import sqlite3
import subprocess
import zipfile

import pytest

from services.author_data_backup import (
    AUTHOR_FILES,
    AUTHOR_FOLDERS,
    DATABASE_PATH,
    AuthorData,
    DatabaseInUseError,
    is_author_file,
    without_accounts,
)
from services.repositories.sqlite.connection import DatabaseConnection
from services.scene_backup_archive import (
    MANIFEST_NAME,
    SceneArchiveUnreadableError,
    read_archive,
    read_author_data,
    read_outside_tree,
    write_archive,
)
from services.scene_backup_service import AUTHOR_DATA_UNREADABLE, SceneBackupError
from tests.fixtures.author_data_library import (
    EMAIL,
    FILES,
    USERNAME,
    fill_database,
    write_author_files,
)
from tests.fixtures.scene_backup_library import SceneLibrary, document

NOW = datetime(2026, 12, 26, 9, 30, tzinfo=timezone.utc)

#: Tables qui sortent du serveur telles quelles. Une table nouvelle s'ajoute ici, ou se vide dans
#: ``without_accounts`` si elle porte un nom, une adresse ou un secret.
SENT_AS_IS = {
    "ai_conversation_messages",
    "ai_conversations",
    "collection_dialogues",
    "collections",
    "dialogue_shares",
    "dialogues_index",
    "dialogues_search_meta",
    "schema_migrations",
    "user_settings",
}
REDUCED = {"users", "audit_logs", "dialogues_search_fts"}


@pytest.fixture
def library(tmp_path: Path, isolated_app_database: DatabaseConnection) -> SceneLibrary:
    """Une scène, et des données d'auteur de chaque sorte."""
    scenes = SceneLibrary(tmp_path, isolated_app_database)
    scenes.write("forgeron", document("Bonjour."))
    write_author_files(scenes.author_data)
    return scenes


def _rows(content: bytes, sql: str) -> list[tuple[object, ...]]:
    with closing(sqlite3.connect(":memory:")) as copy:
        copy.deserialize(content[:18] + b"\x01\x01" + content[20:])
        return copy.execute(sql).fetchall()


@pytest.mark.parametrize("path", [DATABASE_PATH, *AUTHOR_FILES, *(f"{folder}/x.json" for folder in AUTHOR_FOLDERS)])
def test_what_authors_write_never_enters_git(path: str) -> None:
    """Versionnée, une donnée d'auteur serait remise à l'état du dépôt par le déploiement suivant."""
    ignored = subprocess.run(["git", "check-ignore", "-q", path], cwd=Path(__file__).resolve().parents[2])
    assert ignored.returncode == 0, f"{path} : à ajouter à .gitignore"


def test_archive_holds_every_author_file_and_a_clean_database_copy(library: SceneLibrary) -> None:
    """La base est copiée pendant que l'application l'utilise, journal WAL compris."""
    hashed = fill_database(library.database)
    archive = library.service.create()

    data = read_author_data(archive.path)
    assert {path: content for path, content in data.items() if path != DATABASE_PATH} == FILES
    assert _rows(data[DATABASE_PATH], "SELECT hashed_password FROM users WHERE id = 'lea-1'") == [
        (hashed,)
    ]
    assert _rows(data[DATABASE_PATH], "SELECT content FROM ai_conversation_messages") == [
        ("Réponse payée",)
    ]


def test_nothing_that_leaves_the_server_holds_an_account(library: SceneLibrary) -> None:
    """Ni nom, ni adresse, ni empreinte, même dans une page libre ; le reste est là."""
    hashed = fill_database(library.database)
    archive = library.service.create()

    tree = read_outside_tree(archive.path)
    assert set(FILES) | {DATABASE_PATH} <= set(tree)
    for secret in (USERNAME, EMAIL, hashed, hashed[:20]):
        assert not [name for name, content in tree.items() if secret.encode() in content], secret
    database = tree[DATABASE_PATH]
    assert _rows(database, "SELECT username, email, role, is_active FROM users WHERE id = 'lea-1'") == [
        ("lea-1", "", "writer", 0)
    ]
    assert _rows(database, "SELECT owner_id, name FROM collections") == [("lea-1", "Acte 1")]
    assert _rows(database, "SELECT content FROM ai_conversation_messages") == [("Réponse payée",)]
    assert _rows(database, "PRAGMA foreign_key_check") == []
    assert _rows(database, "SELECT COUNT(*) FROM audit_logs") == [(0,)]


def test_the_audit_log_stays_append_only_in_what_leaves(library: SceneLibrary) -> None:
    """Le journal sort vide ; sa table, ses index et ses déclencheurs restent ceux de la base."""
    fill_database(library.database)
    schema = "SELECT type, name, sql FROM sqlite_master WHERE tbl_name = 'audit_logs' ORDER BY name"
    sent = read_outside_tree(library.service.create().path)[DATABASE_PATH]
    assert _rows(sent, schema) == library.database.execute_fetchall(schema)
    assert {kind for kind, *_ in _rows(sent, schema)} == {"table", "index", "trigger"}


def test_every_table_is_either_reduced_or_known_to_leave(
    isolated_app_database: DatabaseConnection,
) -> None:
    """Une table nouvelle ne part pas au dépôt privé sans qu'on l'ait décidé."""
    tables = {
        str(name)
        for (name,) in isolated_app_database.execute_fetchall(
            "SELECT name FROM sqlite_master WHERE type = 'table'"
        )
        if not str(name).startswith("dialogues_search_fts_")
    }
    assert tables == SENT_AS_IS | REDUCED
    columns = {
        str(row[1]) for row in isolated_app_database.execute_fetchall("PRAGMA table_info(users)")
    }
    assert columns == {
        "id", "username", "email", "hashed_password", "role", "is_active",
        "created_at", "updated_at", "token_version",
    }


def test_scenes_alone_for_who_does_not_administer(library: SceneLibrary) -> None:
    """Le manifeste réduit ne parle pas des données retirées, et l'archive reste lisible."""
    archive = library.service.create()
    tree = read_outside_tree(archive.path, author_data=False)
    assert set(tree) == {MANIFEST_NAME, *library.files()}
    assert "author_files" not in json.loads(tree[MANIFEST_NAME])


def test_archive_from_before_author_data_is_still_read(tmp_path: Path) -> None:
    """Les archives déjà sur le serveur n'annoncent que des scènes."""
    path = tmp_path / "scenes.zip"
    write_archive(path, NOW, [])
    with zipfile.ZipFile(path) as bundle:
        assert set(json.loads(bundle.read(MANIFEST_NAME))) == {"format", "created_at", "scenes"}
    assert read_archive(path).author_files == ()
    assert read_author_data(path) == {}


@pytest.mark.parametrize(
    "path",
    [
        ".env",
        "data/gdd_notion_sync/notion_token.secret",
        "data/templates/custom/../../../.env",
        "data/templates/custom/..",
        "data/templates/custom//x.json",
        "data/gdd_images\\x",
        "/data/app.db",
        "data/templates/customs/x.json",
        'data/ab-tests/a"b',
        "data/ab-tests/a\nM 100644",
    ],
)
def test_archive_never_announces_a_path_outside_author_data(tmp_path: Path, path: str) -> None:
    """Une archive piégée ne fait rien écrire ailleurs."""
    assert not is_author_file(path)
    with pytest.raises(SceneArchiveUnreadableError):
        write_archive(tmp_path / "piege.zip", NOW, [], [(path, b"x")])
    assert list(tmp_path.glob("*.zip")) == []


def test_file_with_an_unexpected_name_is_left_out_and_said(
    library: SceneLibrary, caplog: pytest.LogCaptureFixture
) -> None:
    """Un fichier déposé à la main ne fait pas échouer toutes les nuits."""
    caplog.set_level(logging.WARNING)
    odd = library.author_data.root / "data" / "ab-tests" / "essai (copie).json"
    odd.parent.mkdir(parents=True)
    odd.write_bytes(b"{}")
    data = read_author_data(library.service.create().path)
    assert set(data) == {DATABASE_PATH, *FILES}
    assert "essai (copie).json" in caplog.text


def test_unreadable_database_fails_the_backup(library: SceneLibrary) -> None:
    """Une archive à la base abîmée passerait pour bonne, puis chasserait les autres."""
    broken = library.author_data.root / "abimee.db"
    broken.write_bytes(b"pas une base" * 400)
    library.author_data = AuthorData(library.author_data.root, broken)
    service = library.backup_service()
    with pytest.raises(SceneBackupError) as failure:
        service.create()
    assert failure.value.reason == AUTHOR_DATA_UNREADABLE
    assert service.overview().failure == AUTHOR_DATA_UNREADABLE
    assert list(library.backups.glob("*.zip")) == []


def test_missing_database_fails_the_backup_and_creates_none(library: SceneLibrary) -> None:
    """Un chemin faux ne donne ni archive sans comptes, ni base vide."""
    missing = library.author_data.root / "absente.db"
    library.author_data = AuthorData(library.author_data.root, missing)
    with pytest.raises(SceneBackupError):
        library.backup_service().create()
    assert not missing.exists()


def test_restore_replaces_the_data_and_keeps_what_was_there(library: SceneLibrary) -> None:
    """Rien n'est perdu : l'état d'avant part dans un dossier daté."""
    fill_database(library.database)
    files = read_author_data(library.service.create().path)
    data = library.author_data
    later = {"data/author_profiles/9c1e.json": b"apres", "data/author_profiles/neuf.json": b"{}"}
    write_author_files(data, later)
    library.database.execute("DELETE FROM ai_conversations")
    library.database.close()

    replaced = data.restore(files, NOW)

    assert replaced == data.root / "data" / "avant-restauration-20261226T093000Z"
    assert {path: content for path, content in data.read() if path != DATABASE_PATH} == FILES
    with closing(sqlite3.connect(data.database)) as restored:
        assert restored.execute("SELECT COUNT(*) FROM ai_conversations").fetchone() == (1,)
    with closing(sqlite3.connect(replaced / DATABASE_PATH)) as before:
        assert before.execute("SELECT COUNT(*) FROM ai_conversations").fetchone() == (0,)
    assert (replaced / "data/author_profiles/neuf.json").exists()
    assert (replaced / "data/author_profiles/9c1e.json").read_bytes() == b"apres"
    assert (data.root / "data/templates/custom/.gitkeep").exists()
    assert (data.root / ".env").exists()
    assert not list((data.root / "data").glob(".restauration-*"))


def test_restore_refuses_while_the_application_holds_the_database(library: SceneLibrary) -> None:
    """Sinon l'application continuerait d'écrire dans le fichier mis de côté."""
    files = read_author_data(library.service.create().path)
    before = dict(library.author_data.read())
    with pytest.raises(DatabaseInUseError):
        library.author_data.restore(files, NOW)
    assert dict(library.author_data.read()) == before
    assert not list((library.author_data.root / "data").glob("*restauration-*"))


def test_restore_over_a_damaged_database(library: SceneLibrary, tmp_path: Path) -> None:
    """C'est souvent pour elle qu'on restaure."""
    files = read_author_data(library.service.create().path)
    broken = tmp_path / "ailleurs" / "app.db"
    broken.parent.mkdir()
    broken.write_bytes(b"pas une base" * 400)
    broken.with_name("app.db-wal").write_bytes(b"reste")
    data = AuthorData(library.author_data.root, broken)
    replaced = data.restore(files, NOW)
    assert broken.read_bytes() == files[DATABASE_PATH]
    assert not broken.with_name("app.db-wal").exists()
    assert (replaced / DATABASE_PATH).read_bytes() == b"pas une base" * 400


def test_reduced_copy_can_be_reduced_again(library: SceneLibrary) -> None:
    """Une archive tirée du dépôt privé, remise sur un serveur, repart à la prochaine nuit."""
    fill_database(library.database)
    once = read_outside_tree(library.service.create().path)[DATABASE_PATH]
    assert _rows(without_accounts(DATABASE_PATH, once), "SELECT id FROM users ORDER BY id") == [
        ("lea-1",),
        ("marc-1",),
    ]
