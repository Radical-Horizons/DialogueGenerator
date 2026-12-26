"""Versions de la scène : GET/PATCH /api/v1/documents/{id}/versions (story 10.5, R6)."""

import json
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

URL = "/api/v1/documents/scene"


def _user(user_id: str, role: str = "writer") -> dict[str, object]:
    return {"id": user_id, "username": user_id, "role": role, "is_active": True}


def _document(*lines: str, **extra: Any) -> dict[str, Any]:
    nodes = [
        {"id": "START" if index == 0 else f"N{index}", "speaker": "PNJ", "line": line}
        for index, line in enumerate(lines)
    ]
    return {"schemaVersion": "1.2.0", "title": "Scène", "nodes": nodes, **extra}


Storage = tuple[TestClient, Path]


@pytest.fixture
def scene_client(tmp_path: Path, isolated_app_database: DatabaseConnection) -> Iterator[Storage]:
    """Scène de deux répliques, écrite par ``writer-a``, sans version."""
    dialogue_dir = tmp_path / "Dialogue"
    dialogue_dir.mkdir()
    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.return_value = dialogue_dir
    config.get_unity_layouts_path.return_value = tmp_path / "Layouts"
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
    client = TestClient(app)
    assert _put(client, _document("Un.", "Deux."), 1).json()["revision"] == 1
    try:
        yield client, tmp_path
    finally:
        app.dependency_overrides.clear()


def _put(client: TestClient, document: dict[str, Any], revision: int, **extra: Any) -> Any:
    response = client.put(URL, json={"document": document, "revision": revision, **extra})
    assert response.status_code == 200, response.text
    return response


def _versions(client: TestClient) -> list[dict[str, Any]]:
    response = client.get(f"{URL}/versions")
    assert response.status_code == 200
    return response.json()["versions"]


def test_new_scene_lists_no_version(scene_client: Storage) -> None:
    """Scène neuve : liste vide, mais la dernière modification est connue."""
    client, _ = scene_client
    payload = client.get(f"{URL}/versions").json()
    assert payload["versions"] == []
    assert payload["current"]["by"] == "writer-a"
    assert payload["current"]["at"].endswith("Z")


def test_deleted_line_is_found_again(scene_client: Storage) -> None:
    """La liste dit auteur, origine et répliques ; la version rend le contenu d'avant."""
    client, _ = scene_client
    before = client.get(URL).json()["document"]
    _put(client, {**_document("Un."), "scene": {"brief": "Après"}}, 1)

    (version,) = _versions(client)
    assert {key: version[key] for key in ("by", "origin", "name", "replyCount")} == {
        "by": "writer-a",
        "origin": "deletion",
        "name": None,
        "replyCount": 2,
    }
    content = client.get(f"{URL}/versions/{version['id']}").json()
    assert content["version"] == version
    assert content["document"] == before
    assert (content["scene"], content["layout"]) == (None, None)


@pytest.mark.parametrize("origin", ["lot", "rename", "restore", "merge", "conflict", "recovery"])
def test_put_carries_the_origin(scene_client: Storage, origin: str) -> None:
    """``versionOrigin`` donne son libellé à l'état remplacé."""
    client, _ = scene_client
    _put(client, _document("Un.", "Deux.", "Trois."), 1, versionOrigin=origin)
    assert [version["origin"] for version in _versions(client)] == [origin]


def test_unknown_origin_is_refused(scene_client: Storage) -> None:
    """« writing » et « deletion » se constatent : un client ne les demande pas."""
    client, _ = scene_client
    response = client.put(
        URL, json={"document": _document("Un."), "revision": 1, "versionOrigin": "deletion"}
    )
    assert response.status_code == 422


def test_naming_changes_neither_revision_nor_date(scene_client: Storage) -> None:
    """Garder et nommer une version ne touchent ni à la révision ni à la date de la scène."""
    client, _ = scene_client
    assert _put(client, _document("Un.", "Deux !"), 1).json()["revision"] == 2
    before = client.get(f"{URL}/versions").json()
    version_id = before["versions"][0]["id"]

    named = client.patch(f"{URL}/versions/{version_id}", json={"name": " Avant relecture "})

    assert named.status_code == 200
    assert named.json()["name"] == "Avant relecture"
    after = client.get(f"{URL}/versions").json()
    assert after["versions"] == [named.json()]
    assert after["current"] == before["current"]
    assert client.get(URL).json()["revision"] == 2


def test_guest_reads_but_does_not_name(scene_client: Storage) -> None:
    """Invité : liste et contenu, PATCH refusé."""
    client, _ = scene_client
    _put(client, _document("Un."), 1)
    version_id = _versions(client)[0]["id"]
    app.dependency_overrides[get_current_user] = lambda: _user("guest-1", "guest")

    assert _versions(client)[0]["id"] == version_id
    assert client.get(f"{URL}/versions/{version_id}").status_code == 200
    refused = client.patch(f"{URL}/versions/{version_id}", json={"name": "Non"})
    assert refused.status_code == 403
    assert _versions(client)[0]["name"] is None


def test_other_writer_has_no_access(scene_client: Storage) -> None:
    """Un compte qui ne lit pas la scène ne lit pas ses versions."""
    client, _ = scene_client
    _put(client, _document("Un."), 1)
    version_id = _versions(client)[0]["id"]
    app.dependency_overrides[get_current_user] = lambda: _user("writer-b")

    assert client.get(f"{URL}/versions").status_code == 403
    assert client.get(f"{URL}/versions/{version_id}").status_code == 403
    assert client.patch(f"{URL}/versions/{version_id}", json={"name": "Non"}).status_code == 403


def test_damaged_version_answers_with_its_own_code(scene_client: Storage) -> None:
    """Fichier abîmé : 422 à code dédié, la scène ne bouge pas."""
    client, root = scene_client
    _put(client, _document("Un."), 1)
    version_id = _versions(client)[0]["id"]
    (root / "Versions" / "scene.versions" / f"{version_id}.json").write_text("{", encoding="utf-8")

    response = client.get(f"{URL}/versions/{version_id}")

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "SCENE_VERSION_UNREADABLE"
    assert client.get(URL).json()["revision"] == 2


def test_unknown_version_or_scene_is_404(scene_client: Storage) -> None:
    """Identifiant inconnu, ou qui n'en est pas un."""
    client, _ = scene_client
    assert client.get("/api/v1/documents/absente/versions").status_code == 404
    for version_id in ("20200101T000000000000", "index", "..%5Cscene"):
        assert client.get(f"{URL}/versions/{version_id}").status_code == 404
        assert client.patch(f"{URL}/versions/{version_id}", json={"name": "x"}).status_code == 404


def test_deleting_the_scene_deletes_its_versions(scene_client: Storage) -> None:
    """Aucune version ne survit à sa scène."""
    client, root = scene_client
    _put(client, _document("Un."), 1)
    assert (root / "Versions" / "scene.versions").is_dir()
    assert client.delete(URL).status_code in (200, 204)
    assert not (root / "Versions" / "scene.versions").exists()


def test_versions_never_reach_the_export(scene_client: Storage) -> None:
    """L'export est identique avec et sans versions, et le dossier Unity n'en contient pas."""
    client, root = scene_client
    export_url = "/api/v1/dialogues/scene/preview-export"
    document = _document("Un.")
    _put(client, document, 1, versionOrigin="lot")
    with_versions = client.get(export_url)
    assert with_versions.status_code == 200
    assert _versions(client)

    for path in (root / "Versions" / "scene.versions").iterdir():
        path.unlink()
    assert client.get(export_url).json() == with_versions.json()
    assert "Deux." not in json.dumps(with_versions.json(), ensure_ascii=False)
    assert not list((root / "Dialogue").rglob("*versions*"))


def test_restored_version_exports_exactly_as_before(scene_client: Storage) -> None:
    """Réécrire le contenu d'une version rend l'export d'origine."""
    client, _ = scene_client
    export_url = "/api/v1/dialogues/scene/preview-export"
    original = client.get(export_url).json()
    _put(client, _document("Un, réécrit."), 1)
    content = client.get(f"{URL}/versions/{_versions(client)[0]['id']}").json()

    _put(client, {**content["document"], "scene": content["scene"]}, 2, versionOrigin="restore")

    assert client.get(export_url).json() == original
    assert [version["origin"] for version in _versions(client)] == ["restore", "deletion"]


def test_renaming_a_mechanic_keeps_a_version_of_each_other_scene(scene_client: Storage) -> None:
    """« Toutes les scènes » : l'état d'avant de chaque scène écrite est gardé."""
    client, _ = scene_client
    traited = _document("Un.", "Deux.")
    traited["nodes"][0]["choices"] = [
        {"choiceId": "c0", "text": "Oui", "targetNode": "N1", "traitRequirements": [{"trait": "Empatique", "minValue": 1}]}
    ]
    _put(client, traited, 1)
    before = len(_versions(client))
    body = {"kind": "trait", "from": "Empatique", "to": "Empathique", "scope": "all"}
    preview = client.post("/api/v1/mechanics/rename/preview", json=body)
    assert preview.status_code == 200, preview.text
    revisions = {d["document_id"]: d["revision"] for d in preview.json()["documents"]}
    applied = client.post("/api/v1/mechanics/rename", json={**body, "revisions": revisions})
    assert applied.status_code == 200, applied.text

    versions = _versions(client)
    assert len(versions) == before + 1
    assert versions[0]["origin"] == "rename"
    content = client.get(f"{URL}/versions/{versions[0]['id']}").json()
    assert "Empatique" in json.dumps(content["document"], ensure_ascii=False)


def test_the_answer_names_the_save_that_wrote_the_revision(scene_client: Storage) -> None:
    """Réponse perdue : au 409, le client reconnaît son propre envoi à son ``saveId``."""
    client, _ = scene_client
    _put(client, _document("Un."), 1, saveId="envoi-1")
    assert client.get(URL).json()["saveId"] == "envoi-1"

    conflict = client.put(URL, json={"document": _document("Un !"), "revision": 1})
    assert conflict.status_code == 409
    assert (conflict.json()["saveId"], conflict.json()["revision"]) == ("envoi-1", 2)

    _put(client, _document("Un, ailleurs."), 2)
    assert client.get(URL).json()["saveId"] is None


def test_a_guessed_revision_written_by_someone_else_is_a_conflict(scene_client: Storage) -> None:
    """Page quittée pendant un envoi refusé : la révision devinée est la bonne, pas son auteur."""
    client, _ = scene_client
    _put(client, _document("Un, ailleurs."), 1, saveId="ailleurs")
    leaving = {"document": _document("Un, ici."), "revision": 2, "saveId": "ici-2"}

    refused = client.put(URL, json={**leaving, "afterSaveId": "ici-1"})
    assert refused.status_code == 409
    assert refused.json()["document"]["nodes"][0]["line"] == "Un, ailleurs."

    accepted = client.put(URL, json={**leaving, "afterSaveId": "ailleurs"})
    assert (accepted.status_code, accepted.json()["revision"]) == (200, 3)


def test_a_recovered_scene_says_where_it_comes_from(scene_client: Storage) -> None:
    """Le GET et le 409 rendent de quoi savoir si un onglet est plus avancé que la sauvegarde."""
    client, assets = scene_client
    meta = {"revision": 9_000, "recovered_revision": 9_000, "recovered_from_revision": 2}
    (assets / "Dialogue" / "scene.meta").write_text(json.dumps(meta), encoding="utf-8")

    def origin(body: dict[str, Any]) -> tuple[object, object]:
        return body["recoveredRevision"], body["recoveredFromRevision"]

    refused = client.put(URL, json={"document": _document("Un, ici."), "revision": 5})
    assert (refused.status_code, *origin(refused.json())) == (409, 9_000, 2)

    _put(client, _document("Un, ici."), 9_000, versionOrigin="recovery", recoveredFromRevision=5)
    assert origin(client.get(URL).json()) == (9_000, 5)
    # Un onglet moins avancé, dont la demande arrive après, ne fait pas reculer ce repère.
    _put(client, _document("Un, ici !"), 9_001, recoveredFromRevision=3)
    assert origin(client.get(URL).json()) == (9_000, 5)
