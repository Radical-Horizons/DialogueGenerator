"""Régressions de concurrence de l'autorité de persistance document."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeoutError
import json
import os
from pathlib import Path
from threading import Event

import pytest

from services import atomic_io, document_persistence_service
from services.document_persistence_service import DocumentPersistenceService
from services.scene_files import (
    DialogueRevisionConflictError,
    read_recorded_created_at,
    scene_sheet_path,
)
from services.repositories.sqlite.connection import DatabaseConnection
from services.repositories.sqlite.dialogues_index_repository import (
    DialoguesIndexRepository,
)


def _writer() -> dict[str, object]:
    """Retourne un writer authentifié minimal."""
    return {
        "id": "writer-lock",
        "username": "writer-lock",
        "role": "writer",
        "is_active": True,
    }


def _service_with_writer(database: DatabaseConnection) -> DocumentPersistenceService:
    """Service sur la base de test, où ``_writer`` existe."""
    database.execute(
        """
        INSERT INTO users(
            id, username, role, is_active, created_at, updated_at
        ) VALUES (?, ?, 'writer', 1, datetime('now'), datetime('now'))
        """,
        ("writer-lock", "writer-lock"),
    )
    return DocumentPersistenceService(DialoguesIndexRepository(database))


def test_read_document_cannot_observe_new_blob_with_old_revision(
    isolated_app_database: DatabaseConnection,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Une lecture attend la fin du couple écriture document/meta."""
    isolated_app_database.execute(
        """
        INSERT INTO users(
            id, username, role, is_active, created_at, updated_at
        ) VALUES (?, ?, 'writer', 1, datetime('now'), datetime('now'))
        """,
        ("writer-lock", "writer-lock"),
    )
    service = DocumentPersistenceService(
        DialoguesIndexRepository(isolated_app_database)
    )
    service.write_document(
        tmp_path,
        "serialized",
        {"schemaVersion": "1.2.0", "title": "before", "nodes": []},
        1,
        _writer(),
    )

    document_replaced = Event()
    allow_meta_write = Event()
    original_replace = document_persistence_service.replace_file

    def delayed_replace(path: Path, content: bytes) -> None:
        """Suspend l'update entre le blob et son sidecar."""
        original_replace(path, content)
        if path.name == "serialized.json":
            document_replaced.set()
            assert allow_meta_write.wait(timeout=2)

    monkeypatch.setattr(document_persistence_service, "replace_file", delayed_replace)

    with ThreadPoolExecutor(max_workers=2) as executor:
        writer_future = executor.submit(
            service.write_document,
            tmp_path,
            "serialized",
            {"schemaVersion": "1.2.0", "title": "after", "nodes": []},
            1,
            _writer(),
        )
        assert document_replaced.wait(timeout=2)
        reader_future = executor.submit(
            service.read_document,
            tmp_path,
            "serialized",
            _writer(),
        )
        assert not reader_future.done()
        allow_meta_write.set()

        assert writer_future.result(timeout=2) == 2
        persisted = reader_future.result(timeout=2)

    assert persisted.document["title"] == "after"
    assert persisted.revision == 2


def test_a_second_writer_waits_for_the_whole_read_check_write(
    isolated_app_database: DatabaseConnection,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Deux écritures à la même révision : la seconde attend, relit la révision et perd."""
    service = _service_with_writer(isolated_app_database)

    def write(title: str) -> int:
        """Écrit la scène à la révision 1."""
        document = {"schemaVersion": "1.2.0", "title": title, "nodes": []}
        return service.write_document(tmp_path, "scene", document, 1, _writer())

    write("avant")
    first_is_writing = Event()
    allow_first = Event()
    original_replace = document_persistence_service.replace_file

    def held_replace(path: Path, content: bytes) -> None:
        """Retient la première écriture avant qu'elle ne touche au disque."""
        first_is_writing.set()
        assert allow_first.wait(timeout=5)
        original_replace(path, content)

    monkeypatch.setattr(document_persistence_service, "replace_file", held_replace)

    with ThreadPoolExecutor(max_workers=2) as executor:
        first = executor.submit(write, "première")
        assert first_is_writing.wait(timeout=5)
        second = executor.submit(write, "seconde")
        try:
            with pytest.raises(FutureTimeoutError):
                second.exception(timeout=0.2)
        finally:
            allow_first.set()

        assert first.result(timeout=5) == 2
        with pytest.raises(DialogueRevisionConflictError) as conflict:
            second.result(timeout=5)

    assert conflict.value.revision == 2
    assert conflict.value.payload["title"] == "première"


def test_write_is_retried_while_a_reader_holds_the_file(
    isolated_app_database: DatabaseConnection,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Sous Windows, un listing qui lit la scène bloque son remplacement un instant."""
    service = _service_with_writer(isolated_app_database)
    service.write_document(tmp_path, "scene", {"title": "avant", "nodes": []}, 1, _writer())
    real_replace = os.replace
    refusals = iter([True, True])

    def _held_twice(source: Path, destination: Path) -> None:
        if next(refusals, False):
            raise PermissionError("fichier tenu par un lecteur")
        real_replace(source, destination)

    monkeypatch.setattr(os, "replace", _held_twice)
    monkeypatch.setattr(atomic_io.time, "sleep", lambda _seconds: None)

    revision = service.write_document(
        tmp_path, "scene", {"title": "après", "nodes": []}, 1, _writer()
    )

    assert revision == 2
    assert json.loads((tmp_path / "scene.json").read_text(encoding="utf-8"))["title"] == "après"


def _hold_twice(monkeypatch: pytest.MonkeyPatch, *names: str) -> None:
    """Fait refuser les deux premières suppressions de chaque fichier nommé."""
    real_unlink = Path.unlink
    refusals = {name: 2 for name in names}

    def _held_unlink(path: Path, missing_ok: bool = False) -> None:
        if refusals.get(path.name, 0):
            refusals[path.name] -= 1
            raise PermissionError("fichier tenu par un lecteur")
        real_unlink(path, missing_ok=missing_ok)

    monkeypatch.setattr(Path, "unlink", _held_unlink)
    monkeypatch.setattr(atomic_io.time, "sleep", lambda _seconds: None)


def test_deletion_is_retried_while_a_reader_holds_the_files(
    isolated_app_database: DatabaseConnection,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Sous Windows, un listing qui lit la scène ou sa fiche bloque leur suppression un instant."""
    service = _service_with_writer(isolated_app_database)
    dialogues = tmp_path / "Dialogue"
    document = {"nodes": [], "scene": {"brief": "La forge"}}
    service.write_document(dialogues, "scene", document, 1, _writer())
    sheet = scene_sheet_path(dialogues, "scene")
    assert sheet.exists()
    _hold_twice(monkeypatch, "scene.json", sheet.name)

    service.delete_document(dialogues, None, "scene", _writer())

    assert list(dialogues.iterdir()) == []
    assert not sheet.exists()


def test_emptied_scene_sheet_is_removed_while_a_reader_holds_it(
    isolated_app_database: DatabaseConnection,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Vider la fiche de scène pendant un listing ne refuse pas l'enregistrement."""
    service = _service_with_writer(isolated_app_database)
    dialogues = tmp_path / "Dialogue"
    document = {"nodes": [], "scene": {"brief": "La forge"}}
    service.write_document(dialogues, "scene", document, 1, _writer())
    sheet = scene_sheet_path(dialogues, "scene")
    assert sheet.exists()
    _hold_twice(monkeypatch, sheet.name)

    revision = service.write_document(
        dialogues, "scene", {"nodes": [], "scene": None}, 1, _writer()
    )

    assert revision == 2
    assert not sheet.exists()


def test_unindexed_document_keeps_its_creation_date_across_writes(
    isolated_app_database: DatabaseConnection,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Un document hors index garde sa date de création malgré la réécriture du fichier.

    L'écriture atomique remplace le fichier et remet sa date système à zéro : avec
    l'enregistrement automatique, chaque frappe aurait « recréé » le dialogue.
    """
    (tmp_path / "historique.json").write_text(
        '{"schemaVersion": "1.2.0", "title": "Historique", "nodes": []}',
        encoding="utf-8",
    )
    original_date = "2026-06-24T23:28:00+00:00"
    monkeypatch.setattr(
        document_persistence_service, "file_creation_time_iso", lambda _stat: original_date
    )
    admin = {"id": "admin-1", "username": "admin", "role": "admin", "is_active": True}
    service = DocumentPersistenceService(
        DialoguesIndexRepository(isolated_app_database)
    )

    service.write_document(
        tmp_path,
        "historique",
        {"schemaVersion": "1.2.0", "title": "Historique v2", "nodes": []},
        1,
        admin,
    )
    monkeypatch.setattr(
        document_persistence_service,
        "file_creation_time_iso",
        lambda _stat: "2026-11-11T16:02:00+00:00",
    )
    service.write_document(
        tmp_path,
        "historique",
        {"schemaVersion": "1.2.0", "title": "Historique v3", "nodes": []},
        2,
        admin,
    )

    assert read_recorded_created_at(tmp_path, "historique") == original_date
