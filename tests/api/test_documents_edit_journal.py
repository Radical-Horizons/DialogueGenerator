"""Journal d'édition d'un dialogue : GET/PUT /api/v1/documents/{id}/journal (story 20.17, A12)."""

import json
from pathlib import Path
from typing import Iterator
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_config_service
from api.main import app
from api.routers.auth import get_current_user
from api.schemas.documents import EDIT_JOURNAL_MAX_BYTES
from services.configuration_service import ConfigurationService
from services.repositories.sqlite.connection import DatabaseConnection


def _user(user_id: str, role: str = "writer") -> dict[str, object]:
    """Construit une identité active pour la dépendance d'authentification."""
    return {"id": user_id, "username": user_id, "role": role, "is_active": True}


def _journal(text: str = "Bonjour.") -> dict[str, object]:
    """Journal minimal : une version retouchée sur START."""
    return {
        "entries": {
            "START": {
                "versions": [
                    {
                        "id": "v1",
                        "at": "2026-12-18T10:00:00Z",
                        "by": "auteur",
                        "kind": "retouchee",
                        "text": text,
                    }
                ],
            }
        }
    }


Storage = tuple[TestClient, Path, Path]


@pytest.fixture
def journal_client(
    tmp_path: Path,
    isolated_app_database: DatabaseConnection,
) -> Iterator[Storage]:
    """Stockage temporaire (Dialogue, Layouts, Journal) et un writer propriétaire courant."""
    dialogue_dir = tmp_path / "Dialogue"
    dialogue_dir.mkdir()
    journal_dir = tmp_path / "Journal"
    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.return_value = dialogue_dir
    config.get_unity_layouts_path.return_value = tmp_path / "Layouts"
    config.get_unity_journal_path.return_value = journal_dir
    for user_id, role in (("writer-a", "writer"), ("writer-b", "writer")):
        isolated_app_database.execute(
            """
            INSERT INTO users(id, username, role, is_active, created_at, updated_at)
            VALUES (?, ?, ?, 1, datetime('now'), datetime('now'))
            """,
            (user_id, user_id, role),
        )
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_current_user] = lambda: _user("writer-a")
    client = TestClient(app)
    created = client.put(
        "/api/v1/documents/scene",
        json={
            "document": {
                "schemaVersion": "1.2.0",
                "nodes": [{"id": "START", "speaker": "PNJ", "line": "Bonjour."}],
            },
            "revision": 1,
        },
    )
    assert created.status_code == 200
    try:
        yield client, dialogue_dir, journal_dir
    finally:
        app.dependency_overrides.clear()


def test_get_absent_journal_is_empty_at_revision_one(journal_client: Storage) -> None:
    """Sans fichier, le journal vaut ``{entries: {}}`` à la révision 1."""
    client, _, journal_dir = journal_client

    response = client.get("/api/v1/documents/scene/journal")

    assert response.status_code == 200
    assert response.json() == {"journal": {"entries": {}}, "revision": 1}
    assert not journal_dir.exists()


def test_unreadable_journal_starts_empty_and_can_be_rewritten(journal_client: Storage) -> None:
    """Un fichier de journal corrompu ne bloque ni la lecture ni l'écriture suivante."""
    client, _, journal_dir = journal_client
    assert (
        client.put(
            "/api/v1/documents/scene/journal", json={"journal": _journal(), "revision": 1}
        ).status_code
        == 200
    )
    (journal_dir / "scene.journal.json").write_text("{pas du json", encoding="utf-8")

    read = client.get("/api/v1/documents/scene/journal")
    assert read.status_code == 200
    assert read.json() == {"journal": {"entries": {}}, "revision": 2}

    written = client.put(
        "/api/v1/documents/scene/journal",
        json={"journal": _journal("Bonsoir."), "revision": 2},
    )
    assert written.status_code == 200
    assert written.json() == {"revision": 3}
    assert client.get("/api/v1/documents/scene/journal").json()["journal"] == _journal("Bonsoir.")


def test_get_journal_of_missing_document_is_404(journal_client: Storage) -> None:
    """404 seulement quand le document lui-même n'existe pas."""
    client, _, _ = journal_client

    assert client.get("/api/v1/documents/absent/journal").status_code == 404
    assert (
        client.put(
            "/api/v1/documents/absent/journal",
            json={"journal": _journal(), "revision": 1},
        ).status_code
        == 404
    )


def test_put_increments_revision_and_leaves_document_untouched(
    journal_client: Storage,
) -> None:
    """Écrire le journal monte sa révision, jamais celle ni la date du document."""
    client, dialogue_dir, journal_dir = journal_client
    meta_before = (dialogue_dir / "scene.meta").read_bytes()
    document_before = (dialogue_dir / "scene.json").read_bytes()
    listed_before = client.get("/api/v1/unity-dialogues").json()["dialogues"]

    first = client.put(
        "/api/v1/documents/scene/journal", json={"journal": _journal(), "revision": 1}
    )
    second = client.put(
        "/api/v1/documents/scene/journal",
        json={"journal": _journal("Bonsoir."), "revision": 2},
    )

    assert first.status_code == 200
    assert first.json() == {"revision": 2}
    assert second.json() == {"revision": 3}
    loaded = client.get("/api/v1/documents/scene/journal").json()
    assert loaded["revision"] == 3
    assert loaded["journal"] == _journal("Bonsoir.")
    assert (journal_dir / "scene.journal.json").exists()
    assert (dialogue_dir / "scene.meta").read_bytes() == meta_before
    assert (dialogue_dir / "scene.json").read_bytes() == document_before
    assert client.get("/api/v1/documents/scene").json()["revision"] == 1
    listed_after = client.get("/api/v1/unity-dialogues").json()["dialogues"]
    assert [entry.get("modified_time") for entry in listed_after] == [
        entry.get("modified_time") for entry in listed_before
    ]


def test_stale_revision_is_409_with_server_state(journal_client: Storage) -> None:
    """Révision périmée : 409 avec le journal et la révision du serveur, rien d'écrit."""
    client, _, _ = journal_client
    assert (
        client.put(
            "/api/v1/documents/scene/journal",
            json={"journal": _journal("Serveur."), "revision": 1},
        ).status_code
        == 200
    )

    stale = client.put(
        "/api/v1/documents/scene/journal",
        json={"journal": _journal("Client."), "revision": 1},
    )

    assert stale.status_code == 409
    assert stale.json() == {"journal": _journal("Serveur."), "revision": 2}
    assert client.get("/api/v1/documents/scene/journal").json()["journal"] == _journal(
        "Serveur."
    )


def test_guest_reads_but_cannot_write(journal_client: Storage) -> None:
    """Invité (lecture seule) : GET 200, PUT 403 ``dialogue_access_denied``."""
    client, _, journal_dir = journal_client
    app.dependency_overrides[get_current_user] = lambda: _user("guest-1", "guest")

    read = client.get("/api/v1/documents/scene/journal")
    write = client.put(
        "/api/v1/documents/scene/journal", json={"journal": _journal(), "revision": 1}
    )

    assert read.status_code == 200
    assert write.status_code == 403
    assert write.json()["error"]["code"] == "dialogue_access_denied"
    assert not (journal_dir / "scene.journal.json").exists()


def test_guest_never_reads_generation_costs(journal_client: Storage) -> None:
    """Un invité lit le journal sans aucun coût ; l'auteur les garde, le fichier aussi."""
    client, _, _ = journal_client
    entry = {
        "provenance": {"line": "Oui.", "costUsd": 0.03, "durationMs": 1200},
        "variants": {"shown": 0, "options": [{"line": "Oui.", "costUsd": 0.03}, {"line": "Non."}]},
    }
    journal = {"entries": {"START": entry, "vide": {"versions": []}}}
    url = "/api/v1/documents/scene/journal"
    assert client.put(url, json={"journal": journal, "revision": 1}).status_code == 200

    app.dependency_overrides[get_current_user] = lambda: _user("guest-1", "guest")
    public = client.get(url)
    app.dependency_overrides[get_current_user] = lambda: _user("writer-a")

    assert public.status_code == 200
    assert "costUsd" not in public.text
    assert public.json()["journal"]["entries"]["START"]["provenance"]["durationMs"] == 1200
    assert client.get(url).json()["journal"] == journal


def test_other_writer_neither_reads_nor_writes(journal_client: Storage) -> None:
    """Un writer sans partage n'a accès ni en lecture ni en écriture."""
    client, _, journal_dir = journal_client
    app.dependency_overrides[get_current_user] = lambda: _user("writer-b")

    assert client.get("/api/v1/documents/scene/journal").status_code == 403
    assert (
        client.put(
            "/api/v1/documents/scene/journal",
            json={"journal": _journal(), "revision": 1},
        ).status_code
        == 403
    )
    assert not (journal_dir / "scene.journal.json").exists()


@pytest.mark.parametrize(
    "journal",
    [
        {"entries": []},
        {"entries": {"START": "texte"}},
        "pas un objet",
    ],
)
def test_malformed_journal_is_422(journal_client: Storage, journal: object) -> None:
    """``entries`` doit être un objet d'objets."""
    client, _, _ = journal_client

    response = client.put(
        "/api/v1/documents/scene/journal", json={"journal": journal, "revision": 1}
    )

    assert response.status_code == 422


def test_journal_over_two_megabytes_is_413(journal_client: Storage) -> None:
    """Au-delà de 2 Mo sérialisés : 413, rien d'écrit."""
    client, _, journal_dir = journal_client
    big = _journal("x" * (EDIT_JOURNAL_MAX_BYTES + 10))

    response = client.put(
        "/api/v1/documents/scene/journal", json={"journal": big, "revision": 1}
    )

    assert response.status_code == 413
    assert not (journal_dir / "scene.journal.json").exists()


@pytest.mark.parametrize(
    "delete_path",
    ["/api/v1/documents/scene", "/api/v1/unity-dialogues/scene.json"],
)
def test_deleting_the_document_deletes_its_journal(
    journal_client: Storage, delete_path: str
) -> None:
    """Le journal part avec le document, par les deux voies de suppression."""
    client, _, journal_dir = journal_client
    client.put(
        "/api/v1/documents/scene/journal", json={"journal": _journal(), "revision": 1}
    )
    assert (journal_dir / "scene.journal.json").exists()

    response = client.delete(delete_path)

    assert response.status_code in (200, 204)
    assert not (journal_dir / "scene.journal.json").exists()
    assert not (journal_dir / "scene.journal.meta").exists()


def test_journal_never_reaches_the_export(journal_client: Storage) -> None:
    """L'aperçu d'export ne contient rien du journal (fichier frère, jamais lu)."""
    client, _, _ = journal_client
    before = client.get("/api/v1/dialogues/scene/preview-export")
    client.put(
        "/api/v1/documents/scene/journal",
        json={"journal": _journal("TEXTE-DU-JOURNAL"), "revision": 1},
    )

    after = client.get("/api/v1/dialogues/scene/preview-export")

    assert after.status_code == before.status_code
    assert after.content == before.content
    assert "TEXTE-DU-JOURNAL" not in after.text
    assert json.dumps(_journal("TEXTE-DU-JOURNAL")) not in after.text
