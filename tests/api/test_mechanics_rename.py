"""API du renommage d'une mécanique (story 20.19 lot B, R21) : aperçu puis écriture par révision."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Iterator
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_config_service
from api.main import app
from api.routers.auth import get_current_user
from services.configuration_service import ConfigurationService
from services.repositories.sqlite.connection import DatabaseConnection

PREVIEW = "/api/v1/mechanics/rename/preview"
APPLY = "/api/v1/mechanics/rename"


def _user(user_id: str, role: str = "writer") -> dict[str, object]:
    """Identité active pour la dépendance d'authentification."""
    return {"id": user_id, "username": user_id, "role": role, "is_active": True}


def _document(title: str, trait: str, flag: str | None = None) -> dict[str, Any]:
    """Scène d'une réplique dont la réponse exige ``trait`` (et pose ``flag`` s'il est donné)."""
    choice: dict[str, Any] = {
        "choiceId": "choice_START_0",
        "text": "Je paie.",
        "traitRequirements": [{"trait": trait, "minValue": 3}],
        "targetNode": "END",
    }
    node: dict[str, Any] = {"id": "START", "speaker": "Grish", "line": "La dette ?", "choices": [choice]}
    if flag:
        node["consequences"] = {"flag": flag}
    return {"schemaVersion": "1.1.0", "title": title, "nodes": [node]}


@pytest.fixture
def rename_client(
    tmp_path: Path,
    isolated_app_database: DatabaseConnection,
) -> Iterator[tuple[TestClient, Path]]:
    """Client API d'un writer, stockage temporaire, trois scènes dont une ouverte."""
    dialogue_dir = tmp_path / "Dialogues"
    layout_dir = tmp_path / "Layouts"
    dialogue_dir.mkdir()
    layout_dir.mkdir()
    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.return_value = dialogue_dir
    config.get_unity_layouts_path.return_value = layout_dir
    config.get_unity_journal_path.return_value = tmp_path / "Journal"
    for user_id in ("writer-a", "writer-b"):
        isolated_app_database.execute(
            """
            INSERT INTO users(id, username, role, is_active, created_at, updated_at)
            VALUES (?, ?, 'writer', 1, datetime('now'), datetime('now'))
            """,
            (user_id, user_id),
        )
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_current_user] = lambda: _user("writer-a")
    try:
        client = TestClient(app)
        for document_id, document in (
            ("scene-ouverte", _document("Ouverte", "Empatique")),
            ("scene-autre", _document("Autre", "empatique", flag="DETTE_REGLEE")),
            ("scene-sans", _document("Sans", "Loyale")),
        ):
            put = client.put(f"/api/v1/documents/{document_id}", json={"document": document, "revision": 1})
            assert put.status_code == 200, put.text
        yield client, dialogue_dir
    finally:
        app.dependency_overrides.clear()


def _body(**overrides: Any) -> dict[str, Any]:
    """Corps d'aperçu par défaut (trait, toutes les scènes, la scène ouverte exclue)."""
    body: dict[str, Any] = {
        "kind": "trait",
        "from": "Empatique",
        "to": "empathique",
        "scope": "all",
        "document_id": "scene-ouverte",
        "exclude_document_id": "scene-ouverte",
    }
    body.update(overrides)
    return body


def test_preview_lists_other_documents_with_canonical_target(rename_client: tuple[TestClient, Path]) -> None:
    """Toutes les scènes : cible canonique, occurrences des autres documents, rien d'écrit."""
    client, _ = rename_client
    response = client.post(PREVIEW, json=_body())

    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["target"] == "Empathique"
    assert payload["total"] == 1
    [document] = payload["documents"]
    assert document["document_id"] == "scene-autre"
    assert document["title"] == "Autre"
    assert document["writable"] is True
    assert document["revision"] == 1
    assert document["occurrences"][0]["field"] == "trait"
    assert document["occurrences"][0]["choice_key"] == "choice_START_0"
    assert document["occurrences"][0]["excerpt"] == "La dette ?"
    assert client.get("/api/v1/documents/scene-autre").json()["revision"] == 1


def test_apply_writes_by_revision_and_never_the_open_document(rename_client: tuple[TestClient, Path]) -> None:
    """Appliquer écrit les autres scènes à la révision de l'aperçu ; la scène ouverte reste au front."""
    client, _ = rename_client
    response = client.post(APPLY, json={**_body(), "revisions": {"scene-autre": 1, "scene-ouverte": 1}})

    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["renamed_documents"] == 1
    assert payload["renamed_count"] == 1
    assert payload["results"] == [
        {"document_id": "scene-autre", "title": "Autre", "status": "renamed", "count": 1, "revision": 2}
    ]
    other = client.get("/api/v1/documents/scene-autre").json()
    assert other["document"]["nodes"][0]["choices"][0]["traitRequirements"][0]["trait"] == "Empathique"
    opened = client.get("/api/v1/documents/scene-ouverte").json()
    assert opened["document"]["nodes"][0]["choices"][0]["traitRequirements"][0]["trait"] == "Empatique"
    assert opened["revision"] == 1


def test_apply_reports_a_conflict_when_the_revision_moved(rename_client: tuple[TestClient, Path]) -> None:
    """Révision changée depuis l'aperçu : « conflict », document non écrit."""
    client, _ = rename_client
    response = client.post(APPLY, json={**_body(), "revisions": {"scene-autre": 0}})

    assert response.status_code == 200
    assert response.json()["results"][0]["status"] == "conflict"
    other = client.get("/api/v1/documents/scene-autre").json()
    assert other["document"]["nodes"][0]["choices"][0]["traitRequirements"][0]["trait"] == "empatique"


def test_the_scenes_of_a_colleague_are_renamed_too(rename_client: tuple[TestClient, Path]) -> None:
    """Le renommage couvre toute la bibliothèque : writer-b touche les scènes de writer-a."""
    client, _ = rename_client
    app.dependency_overrides[get_current_user] = lambda: _user("writer-b")
    applied = client.post(APPLY, json={**_body(), "revisions": {"scene-autre": 1}})
    assert applied.status_code == 200
    assert applied.json()["results"][0]["status"] == "renamed"


def test_flag_pose_is_renamed_in_other_documents(rename_client: tuple[TestClient, Path]) -> None:
    """Flag POSE d'une autre scène : listé puis renommé vers un flag du catalogue."""
    client, _ = rename_client
    preview = client.post(PREVIEW, json=_body(kind="flag", **{"from": "dette_reglee"}, to="cadran_emporte"))
    assert preview.status_code == 200, preview.text
    assert preview.json()["target"] == "CADRAN_EMPORTE"
    assert [item["field"] for item in preview.json()["documents"][0]["occurrences"]] == ["pose"]

    applied = client.post(
        APPLY, json={**_body(kind="flag", **{"from": "dette_reglee"}, to="CADRAN_EMPORTE"), "revisions": {"scene-autre": 1}}
    )
    assert applied.json()["results"][0]["status"] == "renamed"
    other = client.get("/api/v1/documents/scene-autre").json()
    assert other["document"]["nodes"][0]["consequences"] == {"flag": "CADRAN_EMPORTE"}


def test_target_out_of_catalog_is_422_with_suggestion(rename_client: tuple[TestClient, Path]) -> None:
    """Cible hors catalogue : 422 `MECHANIC_TARGET_NOT_IN_CATALOG` et la suggestion."""
    client, _ = rename_client
    response = client.post(PREVIEW, json=_body(to="Empathiqe"))

    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "MECHANIC_TARGET_NOT_IN_CATALOG"
    assert error["details"]["suggestion"] == "Empathique"


def test_source_equal_to_target_is_422(rename_client: tuple[TestClient, Path]) -> None:
    """« De » déjà égal à la cible : rien à renommer, 422."""
    client, _ = rename_client
    response = client.post(PREVIEW, json=_body(**{"from": "Empathique"}))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "MECHANIC_RENAME_SOURCE_INVALID"


def test_guest_is_refused(rename_client: tuple[TestClient, Path]) -> None:
    """Invité : 403, sur l'aperçu comme sur l'écriture."""
    client, _ = rename_client
    app.dependency_overrides[get_current_user] = lambda: _user("guest-1", role="guest")
    assert client.post(PREVIEW, json=_body()).status_code == 403
    assert client.post(APPLY, json={**_body(), "revisions": {"scene-autre": 1}}).status_code == 403
