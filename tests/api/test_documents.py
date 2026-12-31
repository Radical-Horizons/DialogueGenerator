"""Tests pour les endpoints GET/PUT /api/v1/documents (Story 16.2)."""
import io
import json
import zipfile
import pytest
from pathlib import Path
from unittest.mock import MagicMock

from fastapi.testclient import TestClient

from api.main import app
from api.dependencies import get_config_service, get_flag_catalog_service
from services.flag_catalog_service import FlagCatalogService
from services.unity_document_format import UNITY_SCHEMA_VERSION
from services.unity_persisted_document_io import DAMAGED_SCENE_MESSAGE


@pytest.fixture
def mock_config_service():
    """Mock du ConfigurationService."""
    from services.configuration_service import ConfigurationService
    mock = MagicMock(spec=ConfigurationService)
    return mock


@pytest.fixture
def client(mock_config_service):
    """Client de test avec config mockée."""
    app.dependency_overrides[get_config_service] = lambda: mock_config_service
    yield TestClient(app)
    app.dependency_overrides.clear()


def _canonical_doc():
    """Document canonique (schemaVersion, nodes)."""
    return {
        "schemaVersion": UNITY_SCHEMA_VERSION,
        "nodes": [
            {"id": "START", "speaker": "NPC", "line": "Hello", "nextNode": "END"},
        ],
    }


class TestGetDocument:
    """Tests GET /api/v1/documents/{id} (AC1)."""

    def test_get_document_returns_document_schema_version_revision(
        self, client, mock_config_service, tmp_path
    ):
        """GET retourne document, schemaVersion, revision (AC1)."""
        doc_id = "my-dialogue"
        doc = _canonical_doc()
        (tmp_path / f"{doc_id}.json").write_text(json.dumps(doc), encoding="utf-8")
        (tmp_path / f"{doc_id}.meta").write_text(
            json.dumps({"revision": 3, "updated_at": "2026-01-30T12:00:00Z"}),
            encoding="utf-8",
        )
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path

        response = client.get(f"/api/v1/documents/{doc_id}")

        assert response.status_code == 200
        data = response.json()
        assert "document" in data
        assert data["document"] == doc
        assert data["schemaVersion"] == UNITY_SCHEMA_VERSION
        assert data["revision"] == 3

    def test_get_document_serves_persisted_blob_only(
        self, client, mock_config_service, tmp_path
    ):
        """Backend ne reconstruit pas le document ; sert le blob persisté (AC1)."""
        doc_id = "blob-only"
        doc = {"schemaVersion": UNITY_SCHEMA_VERSION, "nodes": [{"id": "A", "line": "Only node"}]}
        (tmp_path / f"{doc_id}.json").write_text(json.dumps(doc), encoding="utf-8")
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path

        response = client.get(f"/api/v1/documents/{doc_id}")

        assert response.status_code == 200
        assert response.json()["document"] == doc

    def test_get_document_no_meta_defaults_revision_one(
        self, client, mock_config_service, tmp_path
    ):
        """Sans .meta, revision vaut 1."""
        doc_id = "no-meta"
        doc = _canonical_doc()
        (tmp_path / f"{doc_id}.json").write_text(json.dumps(doc), encoding="utf-8")
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path

        response = client.get(f"/api/v1/documents/{doc_id}")

        assert response.status_code == 200
        assert response.json()["revision"] == 1

    def test_get_document_not_found_404(self, client, mock_config_service, tmp_path):
        """GET document inexistant → 404."""
        tmp_path.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path

        response = client.get("/api/v1/documents/nonexistent-id")

        assert response.status_code == 404
        assert response.json()["error"]["message"] == "Scène introuvable."

    def test_get_document_accepts_the_file_name(self, client, mock_config_service, tmp_path):
        """L'extension de fichier d'une ancienne adresse ne change pas la scène ouverte."""
        (tmp_path / "A #1.json").write_text(json.dumps(_canonical_doc()), encoding="utf-8")
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path

        by_id = client.get("/api/v1/documents/A%20%231")
        by_file = client.get("/api/v1/documents/A%20%231.json")

        assert by_id.status_code == 200
        assert by_file.json() == by_id.json()

    @pytest.mark.parametrize("content", ["not valid json", "{ invalid json }", '"une réplique"', "null"])
    def test_get_document_unreadable_file_is_a_422_that_says_so(
        self, client, mock_config_service, tmp_path, content
    ):
        """Fichier abîmé ou qui n'est pas un dialogue : refus lisible, pas une erreur interne."""
        (tmp_path / "abimee.json").write_text(content, encoding="utf-8")
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path

        response = client.get("/api/v1/documents/abimee")

        assert response.status_code == 422
        error = response.json()["error"]
        assert error["code"] == "VALIDATION_ERROR"
        assert (error["message"], error["details"]) == (DAMAGED_SCENE_MESSAGE, {})

    def test_get_document_without_unity_path_is_refused(self, client, mock_config_service):
        """Dossier des scènes inaccessible : une panne du serveur, avec son code."""
        mock_config_service.get_unity_dialogues_path.return_value = None

        response = client.get("/api/v1/documents/scene")

        assert response.status_code == 503
        assert response.json()["error"]["code"] == "SCENES_FOLDER_UNAVAILABLE"

    @pytest.mark.parametrize("document_id", ["%2e%2e", "..%5C..%5Cetc%5Cpasswd"])
    def test_get_document_path_traversal_rejected(self, client, mock_config_service, document_id):
        """Id contenant '..' → 422 (validation). Encodé, pour que l'adresse ne soit pas normalisée."""
        mock_config_service.get_unity_dialogues_path.return_value = Path("/any")
        response = client.get(f"/api/v1/documents/{document_id}")
        assert response.status_code == 422

    def test_get_document_empty_id_returns_422(self, client, mock_config_service):
        """GET avec document_id vide après strip (ex. espaces) → 422 (AC1, validation)."""
        mock_config_service.get_unity_dialogues_path.return_value = Path("/any")
        # document_id = "   " → identifiant vide → ValidationException
        response = client.get("/api/v1/documents/%20%20%20")
        assert response.status_code == 422

    def test_get_old_document_is_served_in_canonical_form_and_left_on_disk(
        self, client, mock_config_service, tmp_path
    ):
        """Version antérieure et réponse sans choiceId : servies à la forme d'aujourd'hui, fichier intact."""
        old = {
            "schemaVersion": "1.1.0",
            "title": "Ancienne scène",
            "nodes": [
                {
                    "id": "START",
                    "line": "Hello",
                    "champInconnu": {"garde": True},
                    "choices": [{"text": "OK", "targetNode": "END"}],
                },
            ],
        }
        path = tmp_path / "ancienne.json"
        path.write_text(json.dumps(old), encoding="utf-8")
        before = path.read_bytes()
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path

        response = client.get("/api/v1/documents/ancienne")

        assert response.status_code == 200
        assert response.json()["schemaVersion"] == UNITY_SCHEMA_VERSION
        assert response.json()["document"] == {
            **old,
            "schemaVersion": UNITY_SCHEMA_VERSION,
            "nodes": [
                {
                    **old["nodes"][0],
                    "choices": [{"text": "OK", "targetNode": "END", "choiceId": "choice_START_0"}],
                }
            ],
        }
        assert path.read_bytes() == before

    def test_get_document_raw_array_normalized_and_returned_200(
        self, client, mock_config_service, tmp_path
    ):
        """GET avec fichier tableau Unity brut (sans schemaVersion) → 200, document normalisé (évite 500)."""
        doc_id = "legacy-array"
        raw_array = [
            {
                "id": "START",
                "speaker": "NPC",
                "line": "Hello",
                "choices": [{"text": "OK", "targetNode": "END"}],
            }
        ]
        (tmp_path / f"{doc_id}.json").write_text(json.dumps(raw_array), encoding="utf-8")
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path

        response = client.get(f"/api/v1/documents/{doc_id}")

        assert response.status_code == 200
        data = response.json()
        assert data["document"]["schemaVersion"] == UNITY_SCHEMA_VERSION
        assert data["document"]["nodes"] == [
            {
                **raw_array[0],
                "choices": [{"text": "OK", "targetNode": "END", "choiceId": "choice_START_0"}],
            }
        ]
        assert data["schemaVersion"] == UNITY_SCHEMA_VERSION


class TestPutDocument:
    """Tests PUT /api/v1/documents/{id} (AC2)."""

    def test_put_document_success_returns_revision_and_validation_report(
        self, client, mock_config_service, tmp_path
    ):
        """PUT document valide + revision à jour → 200, revision, validationReport."""
        doc_id = "my-doc"
        doc = _canonical_doc()
        (tmp_path / f"{doc_id}.json").write_text(json.dumps(doc), encoding="utf-8")
        (tmp_path / f"{doc_id}.meta").write_text(
            json.dumps({"revision": 2, "updated_at": "2026-01-30T12:00:00Z"}),
            encoding="utf-8",
        )
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path

        updated = {"schemaVersion": UNITY_SCHEMA_VERSION, "nodes": [{"id": "START", "line": "Updated", "nextNode": "END"}]}
        response = client.put(
            f"/api/v1/documents/{doc_id}",
            json={"document": updated, "revision": 2},
        )

        assert response.status_code == 200
        data = response.json()
        assert data["revision"] == 3
        assert "validationReport" in data
        # Document persisté
        with open(tmp_path / f"{doc_id}.json", encoding="utf-8") as f:
            persisted = json.load(f)
        assert persisted == updated
        meta = json.loads((tmp_path / f"{doc_id}.meta").read_text(encoding="utf-8"))
        assert meta["revision"] == 3

    def test_put_document_conflict_409_returns_last_state(
        self, client, mock_config_service, tmp_path
    ):
        """PUT avec revision obsolète → 409 + dernier état (document, schemaVersion, revision)."""
        doc_id = "conflict-doc"
        current_doc = _canonical_doc()
        (tmp_path / f"{doc_id}.json").write_text(json.dumps(current_doc), encoding="utf-8")
        (tmp_path / f"{doc_id}.meta").write_text(
            json.dumps({"revision": 5, "updated_at": "2026-01-30T12:00:00Z"}),
            encoding="utf-8",
        )
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path

        response = client.put(
            f"/api/v1/documents/{doc_id}",
            json={"document": {"schemaVersion": UNITY_SCHEMA_VERSION, "nodes": []}, "revision": 3},
        )

        assert response.status_code == 409
        data = response.json()
        assert data["document"] == current_doc
        assert data["schemaVersion"] == UNITY_SCHEMA_VERSION
        assert data["revision"] == 5
        # Document inchangé sur disque
        with open(tmp_path / f"{doc_id}.json", encoding="utf-8") as f:
            assert json.load(f) == current_doc

    def test_put_document_concurrent_two_put_same_revision_first_200_second_409(
        self, client, mock_config_service, tmp_path
    ):
        """Story 16.6 AC3: deux PUT même revision → premier 200, second 409 + dernier état (document, revision)."""
        doc_id = "concurrent-doc"
        doc_v1 = _canonical_doc()
        (tmp_path / f"{doc_id}.json").write_text(json.dumps(doc_v1), encoding="utf-8")
        (tmp_path / f"{doc_id}.meta").write_text(
            json.dumps({"revision": 2, "updated_at": "2026-01-30T12:00:00Z"}),
            encoding="utf-8",
        )
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path

        doc_a = {"schemaVersion": UNITY_SCHEMA_VERSION, "nodes": [{"id": "START", "line": "Client A", "nextNode": "END"}]}
        doc_b = {"schemaVersion": UNITY_SCHEMA_VERSION, "nodes": [{"id": "START", "line": "Client B", "nextNode": "END"}]}

        r1 = client.put(f"/api/v1/documents/{doc_id}", json={"document": doc_a, "revision": 2})
        assert r1.status_code == 200
        assert r1.json()["revision"] == 3

        r2 = client.put(f"/api/v1/documents/{doc_id}", json={"document": doc_b, "revision": 2})
        assert r2.status_code == 409
        data2 = r2.json()
        assert data2["revision"] == 3
        assert "document" in data2
        assert data2["document"]["nodes"][0]["line"] == "Client A"
        assert data2["schemaVersion"] == UNITY_SCHEMA_VERSION

    def test_put_document_after_409_client_can_reload_and_retry(
        self, client, mock_config_service, tmp_path
    ):
        """Story 16.6 AC3: client en 409 peut GET document + GET layout puis PUT avec revision reçue → 200."""
        doc_id = "retry-doc"
        current = {"schemaVersion": UNITY_SCHEMA_VERSION, "nodes": [{"id": "START", "line": "Current", "nextNode": "END"}]}
        layout = {"nodes": {"START": {"x": 10, "y": 20}}}
        (tmp_path / f"{doc_id}.json").write_text(json.dumps(current), encoding="utf-8")
        (tmp_path / f"{doc_id}.meta").write_text(
            json.dumps({"revision": 4, "updated_at": "2026-01-30T12:00:00Z"}),
            encoding="utf-8",
        )
        layout_dir = tmp_path / "Layouts"
        layout_dir.mkdir(parents=True, exist_ok=True)
        (layout_dir / f"{doc_id}.layout.json").write_text(json.dumps(layout), encoding="utf-8")
        (layout_dir / f"{doc_id}.layout.meta").write_text(
            json.dumps({"revision": 2, "updated_at": "2026-01-30T12:00:00Z"}),
            encoding="utf-8",
        )
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        mock_config_service.get_unity_layouts_path.return_value = layout_dir

        stale_put = client.put(
            f"/api/v1/documents/{doc_id}",
            json={"document": {"schemaVersion": UNITY_SCHEMA_VERSION, "nodes": [{"id": "START", "line": "Stale", "nextNode": "END"}]}, "revision": 2},
        )
        assert stale_put.status_code == 409
        conflict_body = stale_put.json()
        received_revision = conflict_body["revision"]
        received_doc = conflict_body["document"]

        get_doc = client.get(f"/api/v1/documents/{doc_id}")
        assert get_doc.status_code == 200
        assert get_doc.json()["revision"] == received_revision
        get_layout = client.get(f"/api/v1/documents/{doc_id}/layout")
        assert get_layout.status_code == 200

        updated = {**received_doc, "nodes": [{**received_doc["nodes"][0], "line": "Retry OK"}]}
        retry = client.put(
            f"/api/v1/documents/{doc_id}",
            json={"document": updated, "revision": received_revision},
        )
        assert retry.status_code == 200
        assert retry.json()["revision"] == 5

    def test_put_document_new_creates_with_revision_one(
        self, client, mock_config_service, tmp_path
    ):
        """PUT sur document inexistant crée avec revision 1."""
        tmp_path.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        doc = _canonical_doc()

        response = client.put(
            "/api/v1/documents/new-doc",
            json={"document": doc, "revision": 1},
        )

        assert response.status_code == 200
        assert response.json()["revision"] == 1
        assert (tmp_path / "new-doc.json").exists()
        assert (tmp_path / "new-doc.meta").exists()
        assert json.loads((tmp_path / "new-doc.json").read_text(encoding="utf-8")) == doc

    def test_put_document_absent_with_revision_above_1_returns_404(
        self, client, mock_config_service, tmp_path
    ):
        """Document absent mais révision > 1 : il a été supprimé. 404, jamais une invitation à le recréer."""
        tmp_path.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        doc = _canonical_doc()

        response = client.put(
            "/api/v1/documents/brand-new-id",
            json={"document": doc, "revision": 2},
        )

        assert response.status_code == 404
        assert not (tmp_path / "brand-new-id.json").exists()

    def test_put_document_deleted_then_stale_save_returns_404_without_resurrecting(
        self, client, mock_config_service, tmp_path
    ):
        """Autosave du graphe après suppression du dialogue : 404, le fichier n'est pas recréé."""
        tmp_path.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        doc = _canonical_doc()
        assert client.put("/api/v1/documents/gone", json={"document": doc, "revision": 1}).status_code == 200
        assert client.put("/api/v1/documents/gone", json={"document": doc, "revision": 1}).status_code == 200
        assert client.delete("/api/v1/documents/gone").status_code == 204

        response = client.put("/api/v1/documents/gone", json={"document": doc, "revision": 2})

        assert response.status_code == 404
        assert not (tmp_path / "gone.json").exists()

    def test_put_document_must_exist_deleted_at_revision_1_returns_404(
        self, client, mock_config_service, tmp_path
    ):
        """Supprimé encore en révision 1 : avec mustExist, l'autosave ne le recrée pas."""
        tmp_path.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        doc = _canonical_doc()
        assert client.put("/api/v1/documents/gone1", json={"document": doc, "revision": 1}).status_code == 200
        assert client.delete("/api/v1/documents/gone1").status_code == 204

        response = client.put(
            "/api/v1/documents/gone1",
            json={"document": doc, "revision": 1, "mustExist": True},
        )

        assert response.status_code == 404
        assert not (tmp_path / "gone1.json").exists()

    def test_put_document_without_must_exist_still_creates_at_revision_1(
        self, client, mock_config_service, tmp_path
    ):
        """Première sauvegarde d'un dialogue chargé depuis un JSON Unity brut : création permise."""
        tmp_path.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path

        response = client.put("/api/v1/documents/fresh", json={"document": _canonical_doc(), "revision": 1})

        assert response.status_code == 200
        assert (tmp_path / "fresh.json").exists()

    def test_put_document_nodes_edges_payload_rejected_400(
        self, client, mock_config_service, tmp_path
    ):
        """PUT avec body nodes/edges (ancien contrat) → 400, erreur structurée (AC3)."""
        tmp_path.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        graph_payload = {
            "nodes": [{"id": "n1", "data": {}}],
            "edges": [{"source": "n1", "target": "n2"}],
        }

        response = client.put(
            "/api/v1/documents/any-id",
            json={"document": graph_payload, "revision": 1},
        )

        assert response.status_code == 400
        data = response.json()
        # Réponse structurée : top-level ou sous "error"
        assert "detail" in data or "code" in data or "message" in data or "error" in data
        if "error" in data:
            assert "code" in data["error"] or "message" in data["error"]


class TestPutDocumentDraftVsExport:
    """Tests PUT modes draft vs export (AC4)."""

    def _doc_with_missing_choice_id(self):
        """Document avec un choice sans choiceId (auto-healé à la persistance)."""
        return {
            "schemaVersion": UNITY_SCHEMA_VERSION,
            "nodes": [
                {
                    "id": "START",
                    "line": "Hello",
                    "choices": [
                        {"text": "OK", "targetNode": "END"},
                    ],
                },
            ],
        }

    def _doc_with_schema_invalid_node_id(self):
        """Document avec id nœud hors schéma (non auto-healable)."""
        return {
            "schemaVersion": "1.2.0",
            "nodes": [{"id": "LEGACY_INVALID_SANS_PREFIXE", "line": "Hello", "nextNode": "END"}],
        }

    def test_put_draft_mode_auto_heals_missing_choice_id(
        self, client, mock_config_service, tmp_path
    ):
        """Mode draft : choiceId manquant auto-ajouté à la persistance (normalisation export)."""
        tmp_path.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        doc = self._doc_with_missing_choice_id()

        response = client.put(
            "/api/v1/documents/draft-doc",
            json={"document": doc, "revision": 1, "validationMode": "draft"},
        )

        assert response.status_code == 200
        persisted = json.loads((tmp_path / "draft-doc.json").read_text(encoding="utf-8"))
        assert persisted["nodes"][0]["choices"][0]["choiceId"] == "choice_START_0"

    def test_put_export_mode_auto_heals_missing_choice_id(
        self, client, mock_config_service, tmp_path
    ):
        """Mode export : choiceId manquant auto-ajouté, validation OK."""
        tmp_path.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        doc = self._doc_with_missing_choice_id()

        response = client.put(
            "/api/v1/documents/export-doc",
            json={"document": doc, "revision": 1, "validationMode": "export"},
        )

        assert response.status_code == 200
        assert (tmp_path / "export-doc.json").exists()

    def test_put_export_mode_rejects_on_validation_failure_400(
        self, client, mock_config_service, tmp_path
    ):
        """Mode export : validation échoue → 400 + validationReport, pas de persistance."""
        tmp_path.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        doc = self._doc_with_schema_invalid_node_id()

        response = client.put(
            "/api/v1/documents/export-doc",
            json={"document": doc, "revision": 1, "validationMode": "export"},
        )

        assert response.status_code == 400
        data = response.json()
        assert "validationReport" in data
        assert len(data["validationReport"]) > 0
        assert not (tmp_path / "export-doc.json").exists()

    def test_put_export_mode_header_overrides_body(
        self, client, mock_config_service, tmp_path
    ):
        """Header X-Validation-Mode: export override body validationMode."""
        tmp_path.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        doc = self._doc_with_schema_invalid_node_id()

        response = client.put(
            "/api/v1/documents/header-doc",
            json={"document": doc, "revision": 1, "validationMode": "draft"},
            headers={"X-Validation-Mode": "export"},
        )

        assert response.status_code == 400
        assert "validationReport" in response.json()
        assert not (tmp_path / "header-doc.json").exists()

    def test_put_normalizes_llm_consequences_flag(
        self, client, mock_config_service, tmp_path
    ):
        """Régression graphe : flag LLM minuscules normalisé à la sauvegarde document."""
        tmp_path.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        doc = {
            "schemaVersion": "1.2.0",
            "nodes": [
                {
                    "id": "START",
                    "line": "Rencontre",
                    "consequences": {"flag": "FLAG_rencontre_valkazer_init"},
                }
            ],
        }

        response = client.put(
            "/api/v1/documents/flag-doc",
            json={"document": doc, "revision": 1},
        )

        assert response.status_code == 200
        persisted = json.loads((tmp_path / "flag-doc.json").read_text(encoding="utf-8"))
        assert persisted["nodes"][0]["consequences"]["flag"] == "FLAG_RENCONTRE_VALKAZER_INIT"

    @pytest.mark.parametrize(
        ("mode", "status_code"), [("draft", 200), ("export", 422)], ids=["au fil de la saisie", "export"]
    )
    def test_an_unreadable_flag_catalog_never_loses_a_draft(
        self, client, mock_config_service, tmp_path, mode, status_code
    ):
        """Story 11.3 : catalogue abîmé sur le serveur, la saisie s'enregistre et rien de technique ne s'affiche."""
        catalog = tmp_path / "FlagCatalog.csv"
        catalog.write_text("Id,Type\nA,bool\n", encoding="utf-8")
        app.dependency_overrides[get_flag_catalog_service] = lambda: FlagCatalogService(catalog)
        scenes = tmp_path / "Dialogue"
        scenes.mkdir()
        mock_config_service.get_unity_dialogues_path.return_value = scenes

        response = client.put(
            "/api/v1/documents/quai",
            json={"document": _canonical_doc() | {"dialogueFlags": []}, "revision": 1, "validationMode": mode},
        )

        assert response.status_code == status_code, response.text
        assert (scenes / "quai.json").exists() is (mode == "draft")
        assert "catalogue du serveur est illisible" in response.text
        assert "Colonnes" not in response.text


class TestGetLayout:
    """Tests GET /api/v1/documents/{id}/layout (Story 16.3, AC1)."""

    def test_get_layout_returns_layout_and_revision_200(
        self, client, mock_config_service, tmp_path
    ):
        """GET layout existant → 200, layout + revision."""
        doc_id = "my-dialogue"
        doc = _canonical_doc()
        layout = {"viewport": {"x": 0, "y": 0, "zoom": 1}, "nodes": []}
        (tmp_path / f"{doc_id}.json").write_text(json.dumps(doc), encoding="utf-8")
        layout_dir = tmp_path / "Layouts"
        layout_dir.mkdir(parents=True, exist_ok=True)
        (layout_dir / f"{doc_id}.layout.json").write_text(
            json.dumps(layout), encoding="utf-8"
        )
        (layout_dir / f"{doc_id}.layout.meta").write_text(
            json.dumps({"revision": 2, "updated_at": "2026-01-30T12:00:00Z"}),
            encoding="utf-8",
        )
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        mock_config_service.get_unity_layouts_path.return_value = layout_dir

        response = client.get(f"/api/v1/documents/{doc_id}/layout")

        assert response.status_code == 200
        data = response.json()
        assert data["layout"] == layout
        assert data["revision"] == 2

    def test_get_layout_document_absent_404(
        self, client, mock_config_service, tmp_path, caplog
    ):
        """GET layout pour document inexistant → 404, signalé au journal."""
        tmp_path.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path

        response = client.get("/api/v1/documents/nonexistent-id/layout")

        assert response.status_code == 404
        assert any(record.levelname == "WARNING" for record in caplog.records)

    def test_get_layout_layout_absent_404(
        self, client, mock_config_service, tmp_path, caplog
    ):
        """GET layout pour document existant mais layout inexistant → 404, sans avertissement.

        Régression : trois avertissements par ouverture d'une scène jamais disposée.
        """
        doc_id = "doc-no-layout"
        doc = _canonical_doc()
        (tmp_path / f"{doc_id}.json").write_text(json.dumps(doc), encoding="utf-8")
        layout_dir = tmp_path / "Layouts"
        layout_dir.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        mock_config_service.get_unity_layouts_path.return_value = layout_dir

        response = client.get(f"/api/v1/documents/{doc_id}/layout")

        assert response.status_code == 404
        assert response.json()["error"]["message"] == "Disposition de la scène introuvable."
        assert [record.message for record in caplog.records if record.levelname == "WARNING"] == []

    def test_get_layout_no_meta_defaults_revision_one(
        self, client, mock_config_service, tmp_path
    ):
        """Layout sans .layout.meta → revision 1."""
        doc_id = "layout-no-meta"
        doc = _canonical_doc()
        layout = {}
        (tmp_path / f"{doc_id}.json").write_text(json.dumps(doc), encoding="utf-8")
        layout_dir = tmp_path / "Layouts"
        layout_dir.mkdir(parents=True, exist_ok=True)
        (layout_dir / f"{doc_id}.layout.json").write_text(
            json.dumps(layout), encoding="utf-8"
        )
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        mock_config_service.get_unity_layouts_path.return_value = layout_dir

        response = client.get(f"/api/v1/documents/{doc_id}/layout")

        assert response.status_code == 200
        assert response.json()["revision"] == 1
        assert response.json()["layout"] == layout


class TestPutLayout:
    """Tests PUT /api/v1/documents/{id}/layout (Story 16.3, AC1)."""

    def test_put_layout_success_returns_revision_200(
        self, client, mock_config_service, tmp_path
    ):
        """PUT layout valide + revision à jour → 200, revision."""
        doc_id = "my-dialogue"
        doc = _canonical_doc()
        layout = {"viewport": {"x": 0, "y": 0, "zoom": 1}}
        (tmp_path / f"{doc_id}.json").write_text(json.dumps(doc), encoding="utf-8")
        layout_dir = tmp_path / "Layouts"
        layout_dir.mkdir(parents=True, exist_ok=True)
        (layout_dir / f"{doc_id}.layout.json").write_text(
            json.dumps(layout), encoding="utf-8"
        )
        (layout_dir / f"{doc_id}.layout.meta").write_text(
            json.dumps({"revision": 2, "updated_at": "2026-01-30T12:00:00Z"}),
            encoding="utf-8",
        )
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        mock_config_service.get_unity_layouts_path.return_value = layout_dir

        updated_layout = {"viewport": {"x": 10, "y": 10, "zoom": 1.2}}
        response = client.put(
            f"/api/v1/documents/{doc_id}/layout",
            json={"layout": updated_layout, "revision": 2},
        )

        assert response.status_code == 200
        data = response.json()
        assert data["revision"] == 3
        persisted = json.loads(
            (layout_dir / f"{doc_id}.layout.json").read_text(encoding="utf-8")
        )
        assert persisted == updated_layout
        meta = json.loads(
            (layout_dir / f"{doc_id}.layout.meta").read_text(encoding="utf-8")
        )
        assert meta["revision"] == 3

    def test_put_layout_conflict_409_returns_last_state(
        self, client, mock_config_service, tmp_path
    ):
        """PUT layout avec revision obsolète → 409 + dernier état (layout, revision)."""
        doc_id = "conflict-layout"
        doc = _canonical_doc()
        current_layout = {"viewport": {"x": 0, "y": 0, "zoom": 1}}
        (tmp_path / f"{doc_id}.json").write_text(json.dumps(doc), encoding="utf-8")
        layout_dir = tmp_path / "Layouts"
        layout_dir.mkdir(parents=True, exist_ok=True)
        (layout_dir / f"{doc_id}.layout.json").write_text(
            json.dumps(current_layout), encoding="utf-8"
        )
        (layout_dir / f"{doc_id}.layout.meta").write_text(
            json.dumps({"revision": 5, "updated_at": "2026-01-30T12:00:00Z"}),
            encoding="utf-8",
        )
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        mock_config_service.get_unity_layouts_path.return_value = layout_dir

        response = client.put(
            f"/api/v1/documents/{doc_id}/layout",
            json={"layout": {"viewport": {"x": 99, "y": 99}}, "revision": 3},
        )

        assert response.status_code == 409
        data = response.json()
        assert data["layout"] == current_layout
        assert data["revision"] == 5
        persisted = json.loads(
            (layout_dir / f"{doc_id}.layout.json").read_text(encoding="utf-8")
        )
        assert persisted == current_layout

    def test_put_layout_document_absent_404(
        self, client, mock_config_service, tmp_path
    ):
        """PUT layout pour document inexistant → 404."""
        tmp_path.mkdir(parents=True, exist_ok=True)
        layout_dir = tmp_path / "Layouts"
        layout_dir.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        mock_config_service.get_unity_layouts_path.return_value = layout_dir

        response = client.put(
            "/api/v1/documents/nonexistent-id/layout",
            json={"layout": {}, "revision": 1},
        )

        assert response.status_code == 404

    def test_put_layout_new_creates_with_revision_one(
        self, client, mock_config_service, tmp_path
    ):
        """PUT layout sur document existant sans layout crée avec revision 1."""
        doc_id = "doc-no-layout"
        doc = _canonical_doc()
        (tmp_path / f"{doc_id}.json").write_text(json.dumps(doc), encoding="utf-8")
        layout_dir = tmp_path / "Layouts"
        layout_dir.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        mock_config_service.get_unity_layouts_path.return_value = layout_dir
        layout = {"viewport": {"x": 0, "y": 0, "zoom": 1}}

        response = client.put(
            f"/api/v1/documents/{doc_id}/layout",
            json={"layout": layout, "revision": 1},
        )

        assert response.status_code == 200
        assert response.json()["revision"] == 1
        assert (layout_dir / f"{doc_id}.layout.json").exists()
        assert (layout_dir / f"{doc_id}.layout.meta").exists()
        persisted = json.loads(
            (layout_dir / f"{doc_id}.layout.json").read_text(encoding="utf-8")
        )
        assert persisted == layout

    def test_put_layout_new_with_wrong_revision_returns_409(
        self, client, mock_config_service, tmp_path
    ):
        """PUT layout pour document existant sans layout, revision != 1 → 409 + {layout: {}, revision: 1}."""
        doc_id = "doc-no-layout-yet"
        doc = _canonical_doc()
        (tmp_path / f"{doc_id}.json").write_text(json.dumps(doc), encoding="utf-8")
        layout_dir = tmp_path / "Layouts"
        layout_dir.mkdir(parents=True, exist_ok=True)
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        mock_config_service.get_unity_layouts_path.return_value = layout_dir

        response = client.put(
            f"/api/v1/documents/{doc_id}/layout",
            json={"layout": {"viewport": {"x": 0, "y": 0}}, "revision": 2},
        )

        assert response.status_code == 409
        data = response.json()
        assert data["layout"] == {}
        assert data["revision"] == 1
        assert not (layout_dir / f"{doc_id}.layout.json").exists()


class TestPutDocumentKeepsAuthoredChoices:
    """Enregistrer ne retire pas les réponses à test encore sans texte."""

    @staticmethod
    def _empty_tested_choice(index: int, **fields: object) -> dict[str, object]:
        """Réponse à test ajoutée à la main, texte pas encore écrit (id ``__idx_N``)."""
        return {
            "choiceId": f"__idx_{index}",
            "text": "",
            "condition": "",
            "influenceDelta": None,
            "respectDelta": None,
            "test": "Intelligence+Rhétorique:12",
            **fields,
        }

    def _document(self) -> dict[str, object]:
        """Nœud à quatre réponses à test sans texte, dont une reliée à une issue écrite."""
        return {
            "schemaVersion": UNITY_SCHEMA_VERSION,
            "nodes": [
                {
                    "id": "START",
                    "line": "Hello",
                    "choices": [
                        self._empty_tested_choice(
                            0,
                            testSuccessNode="node-suite",
                            traitRequirements=[{"trait": "Loyal", "minValue": 5}],
                        ),
                        self._empty_tested_choice(1),
                        self._empty_tested_choice(2),
                        self._empty_tested_choice(3),
                    ],
                },
                {"id": "node-suite", "line": "La suite", "nextNode": "END"},
            ],
        }

    @pytest.mark.parametrize("mode", ["draft", "export"])
    def test_put_keeps_empty_tested_choices_as_authored(
        self, client, mock_config_service, tmp_path, mode: str
    ) -> None:
        """Brouillon (graphe) comme export (onglet Éditer) : rien de créé ne disparaît."""
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        document = self._document()

        response = client.put(
            f"/api/v1/documents/authored-{mode}",
            json={"document": document, "revision": 1, "validationMode": mode},
        )

        assert response.status_code == 200
        persisted = json.loads(
            (tmp_path / f"authored-{mode}.json").read_text(encoding="utf-8")
        )
        # Seuls les champs sans valeur s'en vont ; aucune cible inventée, un test se suit par ses issues.
        blank = {"condition", "influenceDelta", "respectDelta"}
        assert persisted["nodes"][0]["choices"] == [
            {key: value for key, value in choice.items() if key not in blank}
            for choice in document["nodes"][0]["choices"]
        ]

    @pytest.mark.parametrize("condition", ["startState==1", "flag_rencontre"])
    def test_put_keeps_the_condition_as_typed(
        self, client, mock_config_service, tmp_path, condition: str
    ) -> None:
        """Le fichier enregistré garde la saisie ; une comparaison n'y devient pas un flag."""
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        document = {
            "schemaVersion": UNITY_SCHEMA_VERSION,
            "nodes": [
                {
                    "id": "START",
                    "line": "Hello",
                    "choices": [
                        {
                            "choiceId": "go",
                            "text": "Partir",
                            "targetNode": "END",
                            "condition": condition,
                        }
                    ],
                }
            ],
        }

        response = client.put(
            "/api/v1/documents/condition-as-typed",
            json={"document": document, "revision": 1},
        )

        assert response.status_code == 200
        persisted = json.loads(
            (tmp_path / "condition-as-typed.json").read_text(encoding="utf-8")
        )
        assert persisted["nodes"][0]["choices"][0]["condition"] == condition

    def test_put_does_not_add_a_target_to_a_tested_choice(
        self, client, mock_config_service, tmp_path
    ) -> None:
        """Le graphe n'écrit pas de ``targetNode`` sur une réponse testée : le fichier non plus."""
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        choice = {
            "choiceId": "convaincre",
            "text": "Convaincre",
            "test": "Intelligence+Rhétorique:12",
            "testSuccessNode": "END",
        }

        response = client.put(
            "/api/v1/documents/tested-choice",
            json={
                "document": {
                    "schemaVersion": UNITY_SCHEMA_VERSION,
                    "nodes": [{"id": "START", "line": "Hello", "choices": [choice]}],
                },
                "revision": 1,
            },
        )

        assert response.status_code == 200
        persisted = json.loads((tmp_path / "tested-choice.json").read_text(encoding="utf-8"))
        assert persisted["nodes"][0]["choices"] == [choice]

    @pytest.mark.parametrize("condition", ["startState == 1", "startState==1"])
    def test_draft_saves_a_comparison_that_only_the_export_refuses(
        self, client, mock_config_service, tmp_path, condition: str
    ) -> None:
        """Autosave (graphe et Éditer) : enregistrée et signalée ; l'export la refuse."""
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        document = {
            "schemaVersion": UNITY_SCHEMA_VERSION,
            "nodes": [
                {
                    "id": "START",
                    "line": "Hello",
                    "choices": [
                        {
                            "choiceId": "go",
                            "text": "Partir",
                            "targetNode": "END",
                            "condition": condition,
                        }
                    ],
                }
            ],
        }

        response = client.put(
            "/api/v1/documents/condition-draft",
            json={"document": document, "revision": 1, "validationMode": "draft"},
        )
        exported = client.post(
            "/api/v1/dialogues/batch-export",
            json={"document_ids": ["condition-draft"]},
        )

        assert response.status_code == 200
        assert [e["path"] for e in response.json()["validationReport"]] == [
            "nodes.0.choices.0.condition"
        ]
        persisted = json.loads(
            (tmp_path / "condition-draft.json").read_text(encoding="utf-8")
        )
        assert persisted["nodes"][0]["choices"][0]["condition"] == condition
        assert [item["id"] for item in exported.json()["failed"]] == ["condition-draft"]

    def test_exported_copy_still_drops_the_choices_nobody_wrote(
        self, client, mock_config_service, tmp_path
    ) -> None:
        """Ce qui est nettoyé pour Unity l'est sur la copie exportée, pas sur le fichier.

        La réponse sans texte dont une issue est écrite part : la retirer couperait cette issue.
        """
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        client.put(
            "/api/v1/documents/authored-export-copy",
            json={"document": self._document(), "revision": 1},
        )
        stored = (tmp_path / "authored-export-copy.json").read_bytes()

        response = client.get("/api/v1/dialogues/authored-export-copy/preview-export")

        assert response.status_code == 200
        exported = json.loads(response.json()["json_content"])
        assert [
            (c["choiceId"], c["testSuccessNode"]) for c in exported["nodes"][0]["choices"]
        ] == [("__idx_0", "node-suite")]
        assert (tmp_path / "authored-export-copy.json").read_bytes() == stored

    def test_downloads_do_not_ship_the_choices_nobody_wrote(
        self, client, mock_config_service, tmp_path
    ) -> None:
        """« Télécharger » (fichier ou zip) livre une copie nettoyée, le fichier reste entier."""
        mock_config_service.get_unity_dialogues_path.return_value = tmp_path
        document = self._document()
        document["nodes"][0]["choices"].append(
            {"choiceId": "__idx_4", "text": "Partir", "targetNode": "node-suite"}
        )
        client.put(
            "/api/v1/documents/authored-download",
            json={"document": document, "revision": 1},
        )
        stored = (tmp_path / "authored-download.json").read_bytes()

        single = client.get("/api/v1/dialogues/authored-download/download")
        bundle = client.post(
            "/api/v1/dialogues/batch-download",
            json={"filenames": ["authored-download.json"]},
        )

        assert single.status_code == 200
        assert bundle.status_code == 200
        with zipfile.ZipFile(io.BytesIO(bundle.content)) as archive:
            zipped = json.loads(archive.read("authored-download.json"))
        for downloaded in (single.json(), zipped):
            assert [c["choiceId"] for c in downloaded["nodes"][0]["choices"]] == ["__idx_0", "__idx_4"]
        assert (tmp_path / "authored-download.json").read_bytes() == stored


@pytest.mark.parametrize(
    "document_id", ["..%5C..%5Coutside", "C%3A%5Coutside", "..%5Coutside.json", "CON", "outside."]
)
def test_put_document_refuses_an_unsafe_name(
    client: TestClient, mock_config_service: MagicMock, tmp_path: Path, document_id: str
) -> None:
    """Le nom écrit reste un fichier du dossier Unity : sinon 422 et rien sur le disque."""
    unity_dir = tmp_path / "Assets" / "Dialogue"
    unity_dir.mkdir(parents=True)
    mock_config_service.get_unity_dialogues_path.return_value = unity_dir

    response = client.put(
        f"/api/v1/documents/{document_id}", json={"document": _canonical_doc(), "revision": 1}
    )

    assert response.status_code == 422
    assert not list(tmp_path.rglob("*outside*"))
    assert not list(unity_dir.iterdir())


def test_delete_document_removes_every_sidecar(
    client: TestClient, mock_config_service: MagicMock, tmp_path: Path
) -> None:
    """Révision, séquence et disposition partent avec le document ; une seconde fois, 404."""
    dialogue_dir = tmp_path / "Dialogue"
    layout_dir = tmp_path / "Layouts"
    dialogue_dir.mkdir()
    layout_dir.mkdir()
    mock_config_service.get_unity_dialogues_path.return_value = dialogue_dir
    mock_config_service.get_unity_layouts_path.return_value = layout_dir
    (dialogue_dir / "gone.json").write_text(json.dumps(_canonical_doc()), encoding="utf-8")
    (dialogue_dir / "gone.meta").write_text(json.dumps({"revision": 1}), encoding="utf-8")
    (dialogue_dir / "gone.seq").write_text("1", encoding="utf-8")
    (layout_dir / "gone.layout.json").write_text(json.dumps({"nodes": {}}), encoding="utf-8")
    (layout_dir / "gone.layout.meta").write_text(json.dumps({"revision": 1}), encoding="utf-8")

    assert client.delete("/api/v1/documents/gone").status_code == 204

    assert not list(dialogue_dir.iterdir())
    assert not list(layout_dir.iterdir())
    assert client.delete("/api/v1/documents/gone").status_code == 404


def test_delete_document_without_unity_path_is_refused(
    client: TestClient, mock_config_service: MagicMock
) -> None:
    """Dossier des scènes inaccessible : une panne du serveur, avec son code."""
    mock_config_service.get_unity_dialogues_path.return_value = None

    response = client.delete("/api/v1/documents/gone")

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "SCENES_FOLDER_UNAVAILABLE"
