"""API des sauvegardes de scènes (story 10.3, R4)."""

from __future__ import annotations

import errno
import io
from pathlib import Path
from typing import Any, Iterator
from unittest.mock import MagicMock
import zipfile

import pytest
from fastapi.testclient import TestClient

from api.main import app
from api.routers.auth import get_current_user, get_current_user_or_none
from services.author_data_backup import DATABASE_PATH, AuthorData, default_author_data_root
from services.configuration_service import ConfigurationService
from services.repositories.sqlite.connection import DatabaseConnection
from tests.fixtures.author_data_library import (
    FILES,
    PASSWORD,
    USERNAME,
    fill_database,
    write_author_files,
)
from tests.fixtures.scene_backup_library import GUEST, LEA, MARC, SceneLibrary, document

BASE = "/api/v1/scene-backups"
ADMIN: dict[str, object] = {**MARC, "role": "admin"}


def _as(user: dict[str, object]) -> None:
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[get_current_user_or_none] = lambda: user


@pytest.fixture
def library(
    tmp_path: Path, isolated_app_database: DatabaseConnection, monkeypatch: pytest.MonkeyPatch
) -> Iterator[SceneLibrary]:
    """Bibliothèque derrière le vrai service du container, à la vraie heure."""
    scenes = SceneLibrary(tmp_path, isolated_app_database)
    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.return_value = scenes.base_dir
    config.get_unity_layouts_path.return_value = scenes.assets / "Layouts"
    config.get_unity_journal_path.return_value = scenes.assets / "Journal"
    config.get_scene_backup_dir.return_value = scenes.backups
    config.get_scene_backup_git_url.return_value = None
    config.get_scene_backup_git_ssh_key.return_value = None
    config.get_scene_backup_heartbeat_url.return_value = None
    monkeypatch.setattr(app.state.container, "_config_service", config)
    _as(MARC)
    yield scenes
    app.dependency_overrides.clear()


def _create(client: TestClient) -> dict[str, Any]:
    response = client.post(BASE)
    assert response.status_code == 201, response.text
    return response.json()


def test_empty_then_first_archive(client: TestClient, library: SceneLibrary) -> None:
    """R4, retard : alerte sans archive, puis plus d'alerte."""
    empty = client.get(BASE).json()
    assert (empty["archives"], empty["late"], empty["late_days"]) == ([], True, None)
    assert empty["remote"] == {"status": "off", "at": None, "reason": None}

    library.write("forgeron", document("Bonjour."))
    created = _create(client)
    assert (created["scene_count"], created["readable"], created["kept_as"]) == (1, True, "daily")
    assert created["has_author_data"] is True

    listed = client.get(BASE).json()
    assert listed["archives"] == [created]
    assert (listed["late"], listed["late_days"], listed["running"]) == (False, 0, False)


def test_a_copy_never_set_up_is_missing_in_production(
    client: TestClient, library: SceneLibrary, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Ailleurs qu'en production, une copie hors du serveur n'est pas attendue."""
    monkeypatch.setattr("api.routers.scene_backups.is_production_environment", lambda: True)

    assert client.get(BASE).json()["remote"]["status"] == "missing"


def test_deleted_scene_is_listed_absent_then_recovered(
    client: TestClient, library: SceneLibrary
) -> None:
    """R4, scène supprimée puis scène existante, par un écrivain non propriétaire."""
    library.write_complete_scene()
    archive_id = _create(client)["id"]
    assert client.delete("/api/v1/documents/forgeron").status_code in (200, 204)

    _as(LEA)
    [scene] = client.get(f"{BASE}/{archive_id}/scenes").json()["scenes"]
    assert scene == {
        "document_id": "forgeron",
        "title": "Le forgeron",
        "reply_count": 1,
        "version_count": 1,
        "readable": True,
        "updated_at": "2026-12-20T17:45:12Z",
        "on_server": False,
    }
    recovered = client.post(f"{BASE}/{archive_id}/scenes/forgeron/recover")
    assert recovered.status_code == 200, recovered.text
    assert (recovered.json()["outcome"], recovered.json()["owner_kept"]) == ("recreated", True)
    assert client.get(f"{BASE}/{archive_id}/scenes").json()["scenes"][0]["on_server"] is True

    again = client.post(f"{BASE}/{archive_id}/scenes/forgeron/recover").json()
    assert again["outcome"] == "version_added"
    assert again["version_name"].startswith("Sauvegarde du ")

    _as(MARC)
    versions = client.get("/api/v1/documents/forgeron/versions").json()["versions"]
    assert ("backup", again["version_name"]) in [
        (version["origin"], version["name"]) for version in versions
    ]
    listed = client.get("/api/v1/unity-dialogues").json()["dialogues"]
    assert [entry["filename"] for entry in listed] == ["forgeron.json"]


def _downloaded(client: TestClient, archive_id: str) -> bytes:
    response = client.get(f"{BASE}/{archive_id}/download")
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/zip"
    assert f"{archive_id}.zip" in response.headers["content-disposition"]
    return response.content


def test_download_never_gives_an_account(client: TestClient, library: SceneLibrary) -> None:
    """L'administrateur seul télécharge, scènes et données d'auteur, sans les comptes."""
    library.write("forgeron", document("Bonjour."))
    hashed = fill_database(library.database)
    write_author_files(AuthorData(default_author_data_root(), library.database.database_path))
    archive_id = _create(client)["id"]

    assert client.get(f"{BASE}/{archive_id}/download").status_code == 403

    _as(ADMIN)
    content = _downloaded(client, archive_id)
    with zipfile.ZipFile(io.BytesIO(content)) as bundle:
        assert {DATABASE_PATH, *FILES, *library.files()} <= set(bundle.namelist())
        for secret in (hashed, USERNAME):
            assert not [name for name in bundle.namelist() if secret.encode() in bundle.read(name)]
    # Remise dans le dossier des sauvegardes, elle se lit comme une autre ; rien d'autre n'y traîne.
    (library.backups / "telechargee.zip").write_bytes(content)
    assert {archive["readable"] for archive in client.get(BASE).json()["archives"]} == {True}
    assert sorted(path.name for path in library.backups.iterdir()) == [
        f"{archive_id}.zip", "state.json", "telechargee.zip",
    ]


def test_writer_session_cannot_download(client: TestClient, library: SceneLibrary) -> None:
    """Vrai jeton d'écrivain : la liste s'ouvre, l'archive de tous les auteurs non."""
    library.write("forgeron", document("Bonjour."))
    fill_database(library.database)
    archive_id = _create(client)["id"]
    app.dependency_overrides.clear()
    login = client.post("/api/v1/auth/login", json={"username": USERNAME, "password": PASSWORD})
    session = {"Authorization": f"Bearer {login.json()['access_token']}"}

    assert client.get(BASE, headers=session).status_code == 200
    assert client.get(f"{BASE}/{archive_id}/download", headers=session).status_code == 403


def test_guest_is_refused_everywhere(client: TestClient, library: SceneLibrary) -> None:
    """R4, accès : invité, 403 ; il ne crée ni ne récupère rien."""
    library.write("forgeron", document("Bonjour."))
    archive_id = _create(client)["id"]
    before = sorted(path.name for path in library.backups.iterdir())
    _as(GUEST)
    for method, path in (
        ("GET", ""),
        ("POST", ""),
        ("GET", f"/{archive_id}/scenes"),
        ("GET", f"/{archive_id}/download"),
        ("POST", f"/{archive_id}/scenes/forgeron/recover"),
    ):
        assert client.request(method, BASE + path).status_code == 403, path
    assert sorted(path.name for path in library.backups.iterdir()) == before


def test_unknown_archive_is_not_found(client: TestClient, library: SceneLibrary) -> None:
    """R4, accès : identifiant d'archive invalide, 404 ; scène inconnue, 404."""
    library.write("forgeron", document("Bonjour."))
    archive_id = _create(client)["id"]
    (library.backups.parent / "dehors.zip").write_bytes(b"PK")
    _as(ADMIN)
    for bad in ("inconnue", "..%5Cdehors", "..%2Fdehors", "state.json"):
        assert client.get(f"{BASE}/{bad}/scenes").status_code == 404, bad
        assert client.get(f"{BASE}/{bad}/download").status_code == 404, bad
        assert client.post(f"{BASE}/{bad}/scenes/forgeron/recover").status_code == 404, bad
    assert client.post(f"{BASE}/{archive_id}/scenes/inconnue/recover").status_code == 404


def test_damaged_archive_answers_422_and_changes_nothing(
    client: TestClient, library: SceneLibrary
) -> None:
    """R4, archive abîmée : 422 partout ; en retirer les comptes est impossible, donc rien ne sort."""
    library.write_complete_scene()
    archive_id = _create(client)["id"]
    path = library.backups / f"{archive_id}.zip"
    content = bytearray(path.read_bytes())
    content[40] ^= 0xFF
    path.write_bytes(content)
    before = library.tree()

    assert client.get(BASE).json()["archives"][0]["readable"] is False
    scenes = client.get(f"{BASE}/{archive_id}/scenes")
    recover = client.post(f"{BASE}/{archive_id}/scenes/forgeron/recover")
    _as(ADMIN)
    download = client.get(f"{BASE}/{archive_id}/download")
    for response in (scenes, recover, download):
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "SCENE_BACKUP_UNREADABLE"
    assert path.read_bytes() == bytes(content)
    assert library.tree() == before


def test_full_disk_is_said_plainly(
    client: TestClient, library: SceneLibrary, monkeypatch: pytest.MonkeyPatch
) -> None:
    """R4, à la demande : 507 et un message sans chemin."""

    def full(*_: Any, **__: Any) -> None:
        raise OSError(errno.ENOSPC, "No space left on device", str(library.backups))

    monkeypatch.setattr("services.scene_backup_archive.zipfile.ZipFile.writestr", full)
    response = client.post(BASE)
    assert response.status_code == 507
    assert response.json()["error"]["message"] == "Sauvegarde impossible : disque du serveur plein."
    assert client.get(BASE).json()["failure"] == "disque du serveur plein"
