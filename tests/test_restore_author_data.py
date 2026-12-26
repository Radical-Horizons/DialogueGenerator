"""Procédure de ``docs/deployment/SAUVEGARDES.md`` : perdre le serveur, puis tout retrouver."""

from __future__ import annotations

from datetime import timedelta
from pathlib import Path
import subprocess
import sys

import pytest

from api.services.auth_service import AuthService
from scripts import restore_author_data
from services.author_data_backup import DATABASE_PATH, AuthorData
from services.document_persistence_service import DocumentPersistenceService
from services.repositories.sqlite.bootstrap import initialize_database
from services.repositories.sqlite.connection import DatabaseConnection
from services.repositories.sqlite.dialogues_index_repository import DialoguesIndexRepository
from services.repositories.sqlite.user_repository import UserRepository
from services.scene_backup_remote import SceneBackupRemote
from services.scene_backup_service import SceneBackupService
from services.scene_version_service import SceneVersionService
from tests.fixtures.author_data_library import (
    FILES,
    PASSWORD,
    USERNAME,
    fill_database,
    write_author_files,
)
from tests.fixtures.scene_backup_library import LEA, SceneLibrary, document

NEW_PASSWORD = "nouveau-mot-de-passe"


@pytest.fixture
def library(tmp_path: Path, isolated_app_database: DatabaseConnection) -> SceneLibrary:
    """Le serveur d'avant la perte : une scène de Léa, sa conversation, sa collection, ses fichiers."""
    scenes = SceneLibrary(tmp_path / "avant", isolated_app_database)
    scenes.write("forgeron", document("Bonjour."), LEA)
    write_author_files(scenes.author_data)
    fill_database(scenes.database)
    scenes.database.execute("INSERT INTO collection_dialogues VALUES ('col-1', 'forgeron')")
    return scenes


@pytest.fixture
def new_server(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> AuthorData:
    """Serveur réinstallé, jamais démarré : aucune base, aucune donnée d'auteur."""
    root = tmp_path / "apres"
    database = root / DATABASE_PATH
    monkeypatch.setenv("APP_DATABASE", str(database))
    monkeypatch.setattr("services.author_data_backup._AUTHOR_DATA_ROOT", root)
    return AuthorData(root, database)


def _started(data: AuthorData) -> DatabaseConnection:
    database = initialize_database(data.database)
    assert database is not None
    return database


def test_from_the_server_archive_everything_comes_back_as_it_was(
    library: SceneLibrary, new_server: AuthorData, capsys: pytest.CaptureFixture[str]
) -> None:
    """Archive complète : mêmes comptes, mêmes mots de passe, rien à rouvrir."""
    archive = library.service.create()
    assert restore_author_data.main(["donnees", str(archive.path)]) == 0
    assert "rouvrir" not in capsys.readouterr().out

    assert dict(new_server.read()).keys() == {DATABASE_PATH, *FILES}
    database = _started(new_server)
    try:
        assert AuthService(UserRepository(database)).authenticate_user(USERNAME, PASSWORD)
    finally:
        database.close()


def test_from_the_private_repository_accounts_are_reopened_then_scenes_recovered(
    library: SceneLibrary,
    new_server: AuthorData,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """Il ne reste que le dépôt : le compte rouvert retrouve scène, collection et conversation."""
    depot = tmp_path / "depot.git"
    subprocess.run(["git", "init", "--quiet", "--bare", "--initial-branch=main", str(depot)], check=True)
    service = library.backup_service(SceneBackupRemote(library.backups, str(depot)))
    service.create()
    service.send()
    assert service.overview().remote.status == "sent"
    archive = tmp_path / "archive.zip"
    subprocess.run(
        ["git", "-C", str(depot), "archive", "--format=zip", "-o", str(archive), "main"], check=True
    )

    assert restore_author_data.main(["donnees", str(archive)]) == 0
    said = capsys.readouterr().out
    assert "lea-1  writer  1 scène(s), 1 conversation(s)" in said and USERNAME not in said
    monkeypatch.setattr(restore_author_data, "getpass", lambda _: NEW_PASSWORD)
    assert restore_author_data.main(["compte", "lea-1", "Léa"]) == 0
    assert restore_author_data.main(["compte", "marc-1", "léa"]) == 1
    assert restore_author_data.main(["compte", "lea-1", "autre"]) == 1

    database = _started(new_server)
    try:
        auth = AuthService(UserRepository(database))
        lea = auth.authenticate_user("léa", NEW_PASSWORD)
        assert lea is not None and lea["id"] == "lea-1"
        assert auth.authenticate_user("marc-1", "") is None

        scenes = tmp_path / "apres" / "Assets" / "Dialogue"
        scenes.mkdir(parents=True)
        backups = tmp_path / "apres-sauvegardes"
        backups.mkdir()
        archive.rename(backups / "tiree-du-depot.zip")
        after = SceneBackupService(
            DocumentPersistenceService(
                DialoguesIndexRepository(database),
                scene_versions=SceneVersionService(resolve_username=lambda _: None),
            ).recovery,
            lambda: scenes,
            new_server,
            backups,
            clock=lambda: library.clock() + timedelta(days=2),
        )
        recovery = after.recover("tiree-du-depot", "forgeron", {**lea, "is_active": True})
        assert (recovery.scene.outcome, recovery.scene.owner_kept) == ("recreated", True)
        assert database.execute_fetchall(
            "SELECT owner_id FROM dialogues_index WHERE document_id = 'forgeron'"
        ) == [("lea-1",)]
        assert database.execute_fetchall("SELECT * FROM collection_dialogues") == [
            ("col-1", "forgeron")
        ]
        assert database.execute_scalar("SELECT content FROM ai_conversation_messages") == (
            "Réponse payée"
        )
        # Le lendemain, le serveur restauré se sauvegarde à son tour.
        assert after.create().manifest is not None
    finally:
        database.close()


def test_archive_of_scenes_alone_changes_nothing(
    library: SceneLibrary, new_server: AuthorData, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Ni archive d'avant, ni fichier abîmé, ni chemin faux ne vident le serveur."""
    archive = library.service.create()
    with library.service.outside_copy(archive.id, author_data=False) as copy:
        (tmp_path / "scenes.zip").write_bytes(copy.read())
    (tmp_path / "abimee.zip").write_bytes(b"PK")
    for name in ("scenes.zip", "abimee.zip", "absente.zip"):
        assert restore_author_data.main(["donnees", str(tmp_path / name)]) == 1, name
    assert "ne contient que des scènes" in capsys.readouterr().out
    assert not new_server.root.exists()


def test_a_weak_or_mistyped_password_reopens_nothing(
    library: SceneLibrary, capsys: pytest.CaptureFixture[str]
) -> None:
    """La politique de mot de passe de l'application s'applique ici aussi."""
    answers = iter(["un-mot-de-passe", "un-autre-mot", "court", "court"])
    for _ in range(2):
        assert restore_author_data.reopen(library.author_data, "lea-1", "lea", lambda _: next(answers)) == 1
    said = capsys.readouterr().out
    assert "diffèrent" in said and "au moins" in said


def test_script_runs_from_a_shell() -> None:
    """Lancé tel que la procédure l'écrit, hors du dossier de l'application."""
    script = Path(restore_author_data.__file__)
    shown = subprocess.run(
        [sys.executable, str(script), "donnees", "--help"], cwd="/", capture_output=True, text=True
    )
    assert shown.returncode == 0, shown.stderr
