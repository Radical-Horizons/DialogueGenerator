"""Signal au surveillant extérieur : c'est son silence qui alerte."""

from __future__ import annotations

from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, HTTPServer
import logging
from pathlib import Path
import threading

import pytest

from api.container import ServiceContainer
from services.repositories.sqlite.connection import DatabaseConnection
from services.scene_backup_heartbeat import SceneBackupHeartbeat
from services.scene_backup_remote import UNREACHABLE, SceneBackupRemote
from services.scene_backup_scheduler import run_due_backup
from tests.fixtures.scene_backup_library import SceneLibrary, document

SECRET_PATH = "/ping/3f0c-secret"


class Watcher:
    """Surveillant local : ce qu'il a reçu, et sa réponse."""

    def __init__(self) -> None:
        self.calls: list[str] = []
        self.status = 200
        watcher = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:  # noqa: N802 - nom imposé par http.server
                watcher.calls.append(self.path)
                self.send_response(watcher.status)
                self.end_headers()

            def log_message(self, format: str, *args: object) -> None:
                """Rien sur la sortie des tests."""

        self.server = HTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.server.server_port}{SECRET_PATH}"


@pytest.fixture
def watcher(monkeypatch: pytest.MonkeyPatch) -> Iterator[Watcher]:
    """Surveillant à l'écoute, hors de tout proxy."""
    monkeypatch.setenv("no_proxy", "127.0.0.1")
    running = Watcher()
    thread = threading.Thread(target=running.server.serve_forever, daemon=True)
    thread.start()
    yield running
    running.server.shutdown()
    running.server.server_close()
    thread.join(5)


@pytest.fixture
def library(tmp_path: Path, isolated_app_database: DatabaseConnection) -> SceneLibrary:
    """Une scène à sauvegarder."""
    scenes = SceneLibrary(tmp_path, isolated_app_database)
    scenes.write("forgeron", document("Bonjour."))
    return scenes


def test_one_call_per_night_and_silence_when_the_backup_fails(
    library: SceneLibrary, watcher: Watcher, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Appelé une fois par archive gardée, y compris après un redémarrage ; muet après un échec."""
    service = library.backup_service(heartbeat=SceneBackupHeartbeat(watcher.url))
    for _ in range(3):
        run_due_backup(service)
    assert watcher.calls == [SECRET_PATH]
    run_due_backup(library.backup_service(heartbeat=SceneBackupHeartbeat(watcher.url)))
    assert watcher.calls == [SECRET_PATH]

    library.clock.advance(days=1)
    with monkeypatch.context() as broken:
        broken.setattr(
            "services.scene_backup_service.write_archive",
            lambda *_: (_ for _ in ()).throw(OSError("panne")),
        )
        run_due_backup(service)
    assert service.overview().failure is not None
    assert watcher.calls == [SECRET_PATH]

    library.clock.advance(hours=1)
    run_due_backup(service)
    assert watcher.calls == [SECRET_PATH] * 2


def test_with_a_private_repository_only_a_sent_archive_counts(
    library: SceneLibrary, watcher: Watcher, tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    """Une copie qui ne part plus se voit comme une sauvegarde manquée, et va au journal d'erreurs."""
    remote = SceneBackupRemote(library.backups, str(tmp_path / "absent-prive.git"))
    service = library.backup_service(remote, SceneBackupHeartbeat(watcher.url))
    run_due_backup(service)
    service.wait_for_sending(120)
    run_due_backup(service)
    assert watcher.calls == []
    errors = [record.getMessage() for record in caplog.records if record.levelno >= logging.ERROR]
    assert errors == [f"Envoi des sauvegardes impossible : {UNREACHABLE}"]
    assert "absent-prive" not in caplog.text


@pytest.mark.parametrize("failure", ["refus", "eteint", "adresse"])
def test_unreachable_watcher_is_logged_without_its_address_then_retried(
    library: SceneLibrary, watcher: Watcher, caplog: pytest.LogCaptureFixture, failure: str
) -> None:
    """La sauvegarde reste bonne ; l'adresse, secrète, ne va ni au journal ni dans l'état."""
    caplog.set_level(logging.DEBUG)
    url = watcher.url
    if failure == "refus":
        watcher.status = 500
    elif failure == "eteint":
        url = url.replace(str(watcher.server.server_port), "9")
    else:
        url = f"pas-une-adresse{SECRET_PATH}"
    service = library.backup_service(heartbeat=SceneBackupHeartbeat(url))
    run_due_backup(service)
    assert service.overview().failure is None and len(service.overview().archives) == 1
    [error] = [record for record in caplog.records if record.levelno >= logging.ERROR]
    assert error.getMessage().startswith("Surveillant des sauvegardes injoignable : ")
    state = (library.backups / "state.json").read_text(encoding="utf-8")
    for text in (caplog.text, state):
        assert "3f0c-secret" not in text

    assert not service.signal_is_due()
    library.clock.advance(hours=1)
    assert service.signal_is_due()


def test_no_watcher_calls_nothing(library: SceneLibrary) -> None:
    """Réglage facultatif."""
    run_due_backup(library.service)
    assert not library.service.signal_is_due()


def test_application_reads_the_address_from_its_environment(
    library: SceneLibrary, watcher: Watcher, monkeypatch: pytest.MonkeyPatch
) -> None:
    """``SCENE_BACKUP_HEARTBEAT_URL`` suffit."""
    monkeypatch.setenv("SCENE_BACKUP_HEARTBEAT_URL", watcher.url)
    container = ServiceContainer(database_connection=library.database)
    monkeypatch.setattr(
        container.get_config_service(), "get_unity_dialogues_path", lambda: library.base_dir
    )
    service = container.get_scene_backup_service()
    service.create()
    run_due_backup(service)
    assert watcher.calls == [SECRET_PATH]
