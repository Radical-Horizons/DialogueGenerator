"""Un seul rendu d'export : ce que l'app valide et montre est ce qu'elle livre.

Chaque route qui montre ou livre un dialogue au jeu passe ici par les mêmes documents : elles
rendent le même texte, sans champ d'éditeur, et aucune ne livre un dialogue refusé par le schéma.
"""
from __future__ import annotations

import io
import json
import time
import zipfile
from pathlib import Path
from typing import Any, Callable, Iterator
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from httpx import Response

from api.dependencies import get_config_service, get_export_log_service
from api.main import app
from services.configuration_service import ConfigurationService
from services.export_log_service import ExportLogService
from services.unity_document_format import UNITY_SCHEMA_VERSION
from services.unity_export_normalizer import (
    EDITOR_ONLY_CHOICE_FIELDS,
    EDITOR_ONLY_DOCUMENT_FIELDS,
    EDITOR_ONLY_NODE_FIELDS,
)

DOC_ID = "taverne"

AUTHORED: dict[str, Any] = {
    "schemaVersion": UNITY_SCHEMA_VERSION,
    "title": "La taverne",
    "scene": {"place": "Taverne"},
    "nodes": [
        {
            "id": "START",
            "speaker": "PNJ",
            "line": "Bonjour",
            **{field: "éditeur" for field in EDITOR_ONLY_NODE_FIELDS},
            "choices": [
                {"choiceId": "c0", "text": "Partir", "targetNode": "END", "intendedEnd": True},
                {"choiceId": "c1", "text": "Convaincre", "test": "Intelligence+Rhétorique:8"},
            ],
        }
    ],
}

REFUSED: dict[str, Any] = {
    "schemaVersion": UNITY_SCHEMA_VERSION,
    "nodes": [{"id": "HORS_SCHEMA", "speaker": "PNJ", "line": "Bonjour", "nextNode": "END"}],
}


@pytest.fixture
def dialogue_dir(tmp_path: Path) -> Path:
    """Dossier des dialogues Unity, temporaire."""
    path = tmp_path / "Dialogue"
    path.mkdir()
    return path


@pytest.fixture
def client(dialogue_dir: Path, tmp_path: Path) -> Iterator[TestClient]:
    """Client dont le dossier Unity et le journal des exports sont temporaires."""
    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.return_value = dialogue_dir
    config.get_unity_layouts_path.return_value = tmp_path / "Layouts"
    logs = tmp_path / "logs"
    logs.mkdir()
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_export_log_service] = lambda: ExportLogService(logs_dir=logs)
    yield TestClient(app)
    app.dependency_overrides.pop(get_config_service, None)
    app.dependency_overrides.pop(get_export_log_service, None)


def _store(dialogue_dir: Path, document: dict[str, Any], document_id: str = DOC_ID) -> Path:
    """Pose le fichier tel que l'auteur l'a, champs d'éditeur compris."""
    path = dialogue_dir / f"{document_id}.json"
    path.write_text(json.dumps(document, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


def _preview(client: TestClient) -> str:
    return client.get(f"/api/v1/dialogues/{DOC_ID}/preview-export").json()["json_content"]


def _batch_preview(client: TestClient) -> str:
    response = client.post(
        "/api/v1/dialogues/batch-preview-export", json={"document_ids": [DOC_ID]}
    )
    return response.json()["items"][0]["json_preview"]


def _download(client: TestClient) -> str:
    return client.get(f"/api/v1/dialogues/{DOC_ID}/download").content.decode("utf-8")


def _archive_response(client: TestClient, *document_ids: str) -> Response:
    return client.post(
        "/api/v1/dialogues/batch-download",
        json={"filenames": [f"{document_id}.json" for document_id in document_ids]},
    )


def _archive(client: TestClient) -> str:
    with zipfile.ZipFile(io.BytesIO(_archive_response(client, DOC_ID).content)) as archive:
        return archive.read(f"{DOC_ID}.json").decode("utf-8")


ROUTES: dict[str, Callable[[TestClient], str]] = {
    "aperçu": _preview,
    "aperçu de lot": _batch_preview,
    "téléchargement": _download,
    "archive": _archive,
}


def test_every_route_gives_the_same_file(client: TestClient, dialogue_dir: Path) -> None:
    """Le texte montré est, au caractère près, le texte livré ; le fichier de l'auteur reste intact."""
    stored = _store(dialogue_dir, AUTHORED)
    before = stored.read_bytes()

    rendered = {name: render(client) for name, render in ROUTES.items()}

    assert len(set(rendered.values())) == 1, rendered
    assert stored.read_bytes() == before


@pytest.mark.parametrize("route", ROUTES)
def test_no_route_leaks_an_editor_field(
    client: TestClient, dialogue_dir: Path, route: str
) -> None:
    """Le jeu reçoit la scène, pas ce que l'éditeur range à côté."""
    _store(dialogue_dir, AUTHORED)

    exported = json.loads(ROUTES[route](client))

    node = exported["nodes"][0]
    leaving, tested = node["choices"]
    assert not EDITOR_ONLY_DOCUMENT_FIELDS & exported.keys()
    assert not EDITOR_ONLY_NODE_FIELDS & node.keys()
    assert not EDITOR_ONLY_CHOICE_FIELDS & leaving.keys()
    assert (exported["title"], node["line"]) == ("La taverne", "Bonjour")
    assert leaving["targetNode"] == "END"
    assert tested["test"] == "Intelligence+Rhétorique:8"


def test_saving_keeps_what_the_export_drops(client: TestClient, dialogue_dir: Path) -> None:
    """L'autosave garde les champs d'éditeur que la copie d'export n'a pas."""
    document = {key: value for key, value in AUTHORED.items() if key != "scene"}
    response = client.put(
        f"/api/v1/documents/{DOC_ID}",
        json={"document": document, "revision": 1, "validationMode": "draft"},
    )

    assert response.status_code == 200, response.text
    stored = json.loads((dialogue_dir / f"{DOC_ID}.json").read_text(encoding="utf-8"))
    assert EDITOR_ONLY_NODE_FIELDS <= stored["nodes"][0].keys()
    assert stored["nodes"][0]["choices"][0]["intendedEnd"] is True


def test_fields_the_app_does_not_read_survive_saving_and_export(client: TestClient) -> None:
    """``skillCheck`` et ``*_fr94`` : au schéma Unity, lus par personne ici, jamais perdus."""
    target = {"kind": "community", "id": "garde"}
    conditions = {
        "combinator": "AND",
        "items": [
            {
                "kind": "reputation_fr94",
                "heroineId": "H",
                "target": target,
                "axis": "Crainte",
                "readMode": "raw_npc",
                "operator": ">=",
                "threshold": 3,
            }
        ],
    }
    choice = {
        "choiceId": "c1",
        "text": "Persuader.",
        "targetNode": "END",
        "skillCheck": {"attributeId": "Volonté", "skillId": "Persuasion", "dc": 8},
        "visibilityConditions": conditions,
        "choiceEffects": [
            {"kind": "reputation_delta_fr94", "heroineId": "H", "target": target, "axis": "Crainte", "delta": 2}
        ],
    }
    document = {
        "schemaVersion": UNITY_SCHEMA_VERSION,
        "nodes": [{"id": "START", "speaker": "Garde", "line": "Halte.", "choices": [choice]}],
    }
    saved = client.put(f"/api/v1/documents/{DOC_ID}", json={"revision": 1, "document": document})
    assert saved.status_code == 200, saved.text
    assert client.get(f"/api/v1/documents/{DOC_ID}").json()["document"]["nodes"][0]["choices"] == [choice]
    assert json.loads(_download(client))["nodes"][0]["choices"] == [choice]


def test_a_refused_dialogue_is_shown_with_its_errors(
    client: TestClient, dialogue_dir: Path
) -> None:
    """Aperçu, aperçu de lot et validation rendent le même verdict, erreurs comprises."""
    _store(dialogue_dir, REFUSED)

    validated = client.post(f"/api/v1/dialogues/{DOC_ID}/validate-schema").json()
    previewed = client.get(f"/api/v1/dialogues/{DOC_ID}/preview-export").json()
    batch = client.post(
        "/api/v1/dialogues/batch-preview-export", json={"document_ids": [DOC_ID]}
    ).json()

    assert validated["is_valid"] is False
    assert validated["errors"]
    assert previewed["validation"] == validated
    assert batch["items"][0]["validation"] == validated


def test_a_refused_dialogue_is_never_downloaded(client: TestClient, dialogue_dir: Path) -> None:
    """422 avec toutes les erreurs, et aucun octet du dialogue."""
    _store(dialogue_dir, REFUSED)
    expected = client.post(f"/api/v1/dialogues/{DOC_ID}/validate-schema").json()["errors"]

    response = client.get(f"/api/v1/dialogues/{DOC_ID}/download")

    assert response.status_code == 422
    assert "content-disposition" not in response.headers
    error = response.json()["error"]
    assert error["details"]["validation_errors"] == expected


def test_an_archive_with_a_refused_dialogue_is_refused_whole(
    client: TestClient, dialogue_dir: Path
) -> None:
    """Pas d'archive incomplète : chaque erreur porte la scène et la réplique à corriger."""
    _store(dialogue_dir, AUTHORED)
    _store(dialogue_dir, REFUSED, "refuse")

    response = _archive_response(client, DOC_ID, "refuse")

    assert response.status_code == 422
    error = response.json()["error"]
    assert error["message"] == "Archive refusée : 1 scène à corriger."
    structured = error["details"]["structured_errors"]
    assert structured and {found["document_id"] for found in structured} == {"refuse"}
    assert [found["message"] for found in structured] == error["details"]["validation_errors"]


def test_batch_export_has_the_same_verdict(client: TestClient, dialogue_dir: Path) -> None:
    """Le lot annonce prêts exactement les dialogues que le téléchargement livre."""
    _store(dialogue_dir, AUTHORED)
    _store(dialogue_dir, REFUSED, "refuse")
    expected = client.post("/api/v1/dialogues/refuse/validate-schema").json()["errors"]

    body = client.post(
        "/api/v1/dialogues/batch-export", json={"document_ids": [DOC_ID, "refuse"]}
    ).json()

    assert body["exported"] == [f"{DOC_ID}.json"]
    (failed,) = body["failed"]
    assert (failed["id"], failed["errors"]) == ("refuse", expected)
    assert [found["message"] for found in failed["structured_errors"]] == expected
    assert set(failed["structured_errors"][0]) == {"document_id", "node_id", "code", "message", "path"}


@pytest.mark.parametrize("document_id", ["Attends... quoi", "a..b"])
def test_a_name_with_dots_is_delivered_like_any_other(
    client: TestClient, dialogue_dir: Path, document_id: str
) -> None:
    """Le contrôle le disait prêt, le téléchargement refusait son nom, et tout le lot avec lui."""
    _store(dialogue_dir, AUTHORED)
    _store(dialogue_dir, AUTHORED, document_id)

    alone = client.get(f"/api/v1/dialogues/{document_id}/download")
    ready = client.post(
        "/api/v1/dialogues/batch-export", json={"document_ids": [DOC_ID, document_id]}
    ).json()["exported"]
    archive = client.post("/api/v1/dialogues/batch-download", json={"filenames": ready})

    assert alone.status_code == 200, alone.text
    assert alone.headers["content-disposition"] == f'attachment; filename="{document_id}.json"'
    assert ready == [f"{DOC_ID}.json", f"{document_id}.json"]
    assert archive.status_code == 200, archive.text
    with zipfile.ZipFile(io.BytesIO(archive.content)) as delivered:
        assert delivered.namelist() == ready


def test_a_root_flag_reserved_to_the_game_refuses_the_export(
    client: TestClient, dialogue_dir: Path
) -> None:
    """Les règles du GDD qui bloquent (RepPalier déclaré en flag) valent pour la livraison."""
    flags = [{"flagId": "RepPalierHostilite", "type": "enum", "initialValue": "neutre"}]
    _store(dialogue_dir, {**AUTHORED, "dialogueFlags": flags})

    verdict = client.post(f"/api/v1/dialogues/{DOC_ID}/validate-schema").json()

    codes = [error["code"] for error in verdict["structured_errors"]]
    assert "reputation_palier_runtime_only" in codes
    assert client.get(f"/api/v1/dialogues/{DOC_ID}/download").status_code == 422


@pytest.mark.slow
def test_an_export_takes_less_than_200_ms(client: TestClient, dialogue_dir: Path) -> None:
    """NFR-P3, une fois le schéma chargé par un premier appel."""
    _store(dialogue_dir, AUTHORED)
    _download(client)

    start = time.perf_counter()
    response = client.get(f"/api/v1/dialogues/{DOC_ID}/download")
    elapsed_ms = (time.perf_counter() - start) * 1000

    assert response.status_code == 200
    assert elapsed_ms < 200, f"export en {elapsed_ms:.1f} ms (NFR-P3)"
