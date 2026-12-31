"""Droits d'accès par dialogue sur les routes d'export."""
from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path
from typing import Iterator
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_config_service
from api.main import app
from api.routers.auth import get_current_user
from services.configuration_service import ConfigurationService
from services.repositories.sqlite.connection import DatabaseConnection

_DOCUMENT = {
    "schemaVersion": "1.2.0",
    "nodes": [
        {
            "id": "START",
            "line": "Secret de writer-a",
            "choices": [
                {"choiceId": "__idx_0", "text": "", "test": "Raison+Rhétorique:12"},
                {"choiceId": "__idx_1", "text": "Partir", "targetNode": "END"},
            ],
        }
    ],
}


def _as(user: dict[str, object]) -> None:
    app.dependency_overrides[get_current_user] = lambda: user


GUEST = {"id": "guest-1", "username": "invite", "role": "guest", "is_active": True}


def _writer(user_id: str) -> dict[str, object]:
    return {"id": user_id, "username": user_id, "role": "writer", "is_active": True}


@pytest.fixture
def unity_dir(tmp_path: Path, isolated_app_database: DatabaseConnection) -> Iterator[Path]:
    """writer-a possède ``prive``, writer-b possède ``a-moi``."""
    dialogues = tmp_path / "Dialogues"
    dialogues.mkdir()
    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.return_value = dialogues
    config.get_unity_layouts_path.return_value = tmp_path / "Layouts"
    app.dependency_overrides[get_config_service] = lambda: config
    for user_id in ("writer-a", "writer-b"):
        isolated_app_database.execute(
            "INSERT INTO users(id, username, role, is_active, created_at, updated_at) "
            "VALUES (?, ?, 'writer', 1, datetime('now'), datetime('now'))",
            (user_id, user_id),
        )
    client = TestClient(app)
    try:
        for owner, document_id in (("writer-a", "prive"), ("writer-b", "a-moi")):
            _as(_writer(owner))
            created = client.put(
                f"/api/v1/documents/{document_id}",
                json={"document": _DOCUMENT, "revision": 1},
            )
            assert created.status_code == 200
        yield dialogues
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize("filenames", [["prive.json"], ["a-moi.json", "prive.json"], ["prive"]])
def test_batch_download_refuses_the_whole_lot_when_one_dialogue_is_denied(
    unity_dir: Path, filenames: list[str], isolated_app_database: DatabaseConnection
) -> None:
    """Comme ``batch-export`` : un seul refus, aucune archive."""
    isolated_app_database.execute("UPDATE dialogues_index SET storage_path = 'ailleurs' WHERE document_id = 'prive'")
    _as(_writer("writer-b"))
    client = TestClient(app)

    response = client.post("/api/v1/dialogues/batch-download", json={"filenames": filenames})
    reference = client.post(
        "/api/v1/dialogues/batch-export",
        json={"document_ids": [name.removesuffix(".json") for name in filenames]},
    )

    assert reference.status_code == 403
    assert response.status_code == 403
    assert response.json()["error"]["code"] == reference.json()["error"]["code"]
    assert response.headers["content-type"].startswith("application/json")


@pytest.mark.parametrize("who", ["writer-a", "writer-b"])
def test_batch_download_serves_every_account(unity_dir: Path, who: str) -> None:
    _as(_writer(who))

    response = TestClient(app).post(
        "/api/v1/dialogues/batch-download", json={"filenames": ["prive.json"]}
    )

    assert response.status_code == 200
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        assert archive.namelist() == ["prive.json"]


def test_validate_schema_refuses_a_guest(unity_dir: Path) -> None:
    """Le rapport de validation cite le contenu : même droit que la lecture."""
    _as(GUEST)

    response = TestClient(app).post("/api/v1/dialogues/prive/validate-schema")

    assert response.status_code in (403, 404)
    assert "Secret de writer-a" not in response.text


@pytest.mark.parametrize("asked", ["a-moi.json", "a-moi.json.json", " a-moi.json "])
def test_the_dialogue_that_is_read_is_the_one_whose_rights_were_checked(
    unity_dir: Path, asked: str
) -> None:
    """Le droit se vérifiait sur ``a-moi`` et la lecture ouvrait ``a-moi.json``, celui d'un autre."""
    other = {"schemaVersion": "1.2.0", "nodes": [{"id": "START", "line": "Texte d'un autre"}]}
    (unity_dir / "a-moi.json.json").write_text(json.dumps(other), encoding="utf-8")
    _as(_writer("writer-b"))
    client = TestClient(app)

    preview = client.get(f"/api/v1/dialogues/{asked}/preview-export")
    lot = client.post("/api/v1/dialogues/batch-preview-export", json={"document_ids": [asked]})

    assert (preview.status_code, lot.status_code) == (200, 200)
    assert "Texte d'un autre" not in preview.json()["json_content"]
    assert [item["document_id"] for item in lot.json()["items"]] == ["a-moi"]
