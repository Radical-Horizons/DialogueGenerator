"""Fin voulue d'une réponse (story 20.8 lot B) : gardée à l'enregistrement, absente de toute copie d'export.

Les quatre voies qui livrent un fichier au jeu passent par ``normalize_unity_export_document`` sans
``keep_author_input`` : aperçu d'un dialogue enregistré, téléchargement par lot (ZIP), export d'un
graphe neuf (``save-and-write``). Le PUT de l'auteur, lui, la garde.
"""
from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path
from typing import Any, Iterator
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_config_service
from api.main import app
from services.configuration_service import ConfigurationService

DOC_ID = "fin-voulue"

DOCUMENT: dict[str, Any] = {
    "schemaVersion": "1.1.0",
    "nodes": [
        {
            "id": "START",
            "speaker": "PNJ",
            "line": "Bonjour",
            "choices": [
                {"choiceId": "c0", "text": "Partir", "targetNode": "END", "intendedEnd": True},
                {"choiceId": "c1", "text": "Rester", "targetNode": "END"},
            ],
        }
    ],
}


@pytest.fixture
def dialogue_dir(tmp_path: Path) -> Path:
    """Dossier des dialogues Unity, temporaire."""
    path = tmp_path / "Dialogue"
    path.mkdir()
    return path


@pytest.fixture
def client(dialogue_dir: Path) -> Iterator[TestClient]:
    """Client dont le dossier Unity est ``dialogue_dir``."""
    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.return_value = dialogue_dir
    config.get_unity_layouts_path.return_value = dialogue_dir.parent / "Layouts"
    app.dependency_overrides[get_config_service] = lambda: config
    yield TestClient(app)
    app.dependency_overrides.pop(get_config_service, None)


def _saved(client: TestClient) -> None:
    """Enregistre ``DOCUMENT`` comme le fait l'autosave (brouillon)."""
    response = client.put(
        f"/api/v1/documents/{DOC_ID}",
        json={"document": DOCUMENT, "revision": 1, "validationMode": "draft"},
    )
    assert response.status_code == 200, response.text


def _choices(document: dict[str, Any]) -> list[dict[str, Any]]:
    """Réponses du nœud ``START``."""
    return next(n for n in document["nodes"] if n["id"] == "START")["choices"]


def test_save_keeps_intended_end(client: TestClient, dialogue_dir: Path) -> None:
    """Le fichier de l'auteur garde la marque et ``targetNode: END``."""
    _saved(client)

    stored = json.loads((dialogue_dir / f"{DOC_ID}.json").read_text(encoding="utf-8"))
    assert _choices(stored)[0] == {
        "choiceId": "c0",
        "text": "Partir",
        "targetNode": "END",
        "intendedEnd": True,
    }


def test_preview_export_drops_intended_end(client: TestClient) -> None:
    """L'aperçu d'export (fichier servi par le bouton Unity) n'a plus la marque."""
    _saved(client)

    response = client.get(f"/api/v1/dialogues/{DOC_ID}/preview-export")

    assert response.status_code == 200, response.text
    body = response.json()
    assert "intendedEnd" not in body["json_content"]
    assert _choices(json.loads(body["json_content"]))[0]["targetNode"] == "END"


def test_batch_download_drops_intended_end(client: TestClient) -> None:
    """Le ZIP du lot ne contient aucun fichier avec la marque."""
    _saved(client)

    response = client.post("/api/v1/dialogues/batch-download", json={"filenames": [f"{DOC_ID}.json"]})

    assert response.status_code == 200, response.text
    with zipfile.ZipFile(io.BytesIO(response.content)) as archive:
        contents = [archive.read(name).decode("utf-8") for name in archive.namelist()]
    assert contents
    assert all("intendedEnd" not in content for content in contents)


def test_save_and_write_drops_intended_end(client: TestClient, dialogue_dir: Path) -> None:
    """Export d'un graphe neuf : ni la réponse ni le fichier écrit ne gardent la marque."""
    response = client.post(
        "/api/v1/unity-dialogues/graph/save-and-write",
        json={
            "nodes": [
                {
                    "id": "START",
                    "type": "dialogueNode",
                    "position": {"x": 0, "y": 0},
                    "data": {
                        "id": "START",
                        "speaker": "PNJ",
                        "line": "Bonjour",
                        "choices": [
                            {"choiceId": "c0", "text": "Partir", "targetNode": "END", "intendedEnd": True}
                        ],
                    },
                }
            ],
            "edges": [],
            "metadata": {"title": "Fin", "node_count": 1, "edge_count": 0},
            "document_id": "fin-graphe",
        },
    )

    assert response.status_code == 200, response.text
    assert "intendedEnd" not in response.json()["json_content"]
    assert "intendedEnd" not in (dialogue_dir / "fin-graphe.json").read_text(encoding="utf-8")
