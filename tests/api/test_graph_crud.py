"""Tests API complets pour les opérations de graphe (P0/P1).

Suite de tests pour valider les endpoints graph:
- POST /api/v1/unity-dialogues/graph/load - Charge un graphe depuis Unity JSON
- POST /api/v1/unity-dialogues/graph/save - Sauvegarde un graphe en Unity JSON
- POST /api/v1/unity-dialogues/graph/save-and-write - Sauvegarde et écrit le fichier sur disque
- POST /api/v1/unity-dialogues/graph/validate - Valide un graphe
- POST /api/v1/unity-dialogues/graph/calculate-layout - Calcule un layout

Note isolation : TestGraphSaveAndWrite utilise app.dependency_overrides (get_config_service)
dans une fixture autouse avec cleanup (finally pop). Éviter pytest -n auto avec d'autres
modules modifiant dependency_overrides.
"""
import pytest
import json
from pathlib import Path
from fastapi.testclient import TestClient
from unittest.mock import MagicMock, patch

from api.main import app
from api.dependencies import get_config_service
from api.routers import graph_io
from api.schemas.graph import (
    LoadGraphRequest,
    LoadGraphResponse,
    SaveGraphRequest,
    SaveGraphResponse,
    ValidateGraphRequest,
    ValidateGraphResponse,
    CalculateLayoutRequest,
    CalculateLayoutResponse
)

# IDs conformes schéma Unity v1.2.0 (32 hex) — utilisés par sample_graph_nodes_edges
_SAMPLE_NODE_A = "node-a1b2c3d4e5f6789012345678abcdef01"
_SAMPLE_NODE_B = "node-b2c3d4e5f678901234567890abcdef12"


@pytest.fixture
def client():
    """Client de test."""
    yield TestClient(app)


@pytest.fixture
def sample_unity_json():
    """Dialogue Unity JSON de test."""
    return [
        {
            "id": "START",
            "speaker": "PNJ",
            "line": "Bonjour !",
            "choices": [
                {
                    "text": "Réponse 1",
                    "targetNode": "NODE_1"
                }
            ]
        },
        {
            "id": "NODE_1",
            "speaker": "PNJ",
            "line": "Suite du dialogue",
            "nextNode": "END"
        }
    ]


@pytest.fixture
def sample_graph_nodes_edges():
    """Nœuds et edges ReactFlow de test (schéma Unity v1.2.0)."""
    return (
        [
            {
                "id": _SAMPLE_NODE_A,
                "type": "dialogueNode",
                "data": {
                    "id": _SAMPLE_NODE_A,
                    "stableId": _SAMPLE_NODE_A,
                    "displayName": "Bonjour",
                    "speaker": "PNJ",
                    "line": "Bonjour !",
                    "choices": [{"choiceId": "choice_1", "text": "Réponse 1"}],
                },
                "position": {"x": 0, "y": 0},
            },
            {
                "id": _SAMPLE_NODE_B,
                "type": "dialogueNode",
                "data": {
                    "id": _SAMPLE_NODE_B,
                    "stableId": _SAMPLE_NODE_B,
                    "displayName": "Suite",
                    "speaker": "PNJ",
                    "line": "Suite du dialogue",
                },
                "position": {"x": 200, "y": 0},
            },
        ],
        [
            {
                "id": "e1",
                "source": _SAMPLE_NODE_A,
                "target": _SAMPLE_NODE_B,
                "sourceHandle": "choice-0",
                "data": {"edgeType": "choice", "choiceIndex": 0},
            }
        ],
    )


@pytest.mark.api
@pytest.mark.p0
class TestGraphLoad:
    """Tests pour POST /api/v1/unity-dialogues/graph/load - Charge un graphe [P0]."""

    def test_load_graph_success(self, client: TestClient, sample_unity_json):
        """GIVEN un Unity JSON valide
        WHEN je charge le graphe
        THEN je reçois des nœuds et edges ReactFlow"""
        # GIVEN
        request_data = {
            "json_content": json.dumps(sample_unity_json, ensure_ascii=False)
        }
        
        # WHEN
        response = client.post("/api/v1/unity-dialogues/graph/load", json=request_data)
        
        # THEN
        assert response.status_code == 200
        data = response.json()
        assert "nodes" in data
        assert "edges" in data
        assert "metadata" in data
        
        assert len(data["nodes"]) == 2
        # START a un choix (1 edge) + NODE_1 a nextNode (1 edge) = 2 edges
        assert len(data["edges"]) == 2
        assert data["metadata"]["node_count"] == 2
        assert data["metadata"]["edge_count"] == 2
    
    def test_load_graph_invalid_json(self, client: TestClient):
        """GIVEN un JSON invalide
        WHEN je charge le graphe
        THEN je reçois une erreur de validation"""
        # GIVEN
        request_data = {
            "json_content": "{ invalid json }"
        }
        
        # WHEN
        response = client.post("/api/v1/unity-dialogues/graph/load", json=request_data)
        
        # THEN
        assert response.status_code == 422
        error_data = response.json()
        message = error_data.get("error", {}).get("message", "") if isinstance(error_data.get("error"), dict) else str(error_data.get("message", ""))
        assert "error" in message.lower() or "invalide" in message.lower() or "json" in message.lower()
    
    def test_load_graph_empty_json(self, client: TestClient):
        """GIVEN un JSON vide (tableau vide)
        WHEN je charge le graphe
        THEN je reçois un graphe vide"""
        # GIVEN
        request_data = {
            "json_content": "[]"
        }
        
        # WHEN
        response = client.post("/api/v1/unity-dialogues/graph/load", json=request_data)
        
        # THEN
        assert response.status_code == 200
        data = response.json()
        assert len(data["nodes"]) == 0
        assert len(data["edges"]) == 0


@pytest.mark.api
@pytest.mark.p0
class TestGraphSave:
    """Tests pour POST /api/v1/unity-dialogues/graph/save - Sauvegarde un graphe [P0]."""

    def test_save_graph_success(
        self, client: TestClient, sample_graph_nodes_edges
    ):
        """GIVEN un graphe avec nœuds et edges
        WHEN je sauvegarde le graphe
        THEN je reçois un Unity JSON valide"""
        # GIVEN
        nodes, edges = sample_graph_nodes_edges
        request_data = {
            "nodes": nodes,
            "edges": edges,
            "metadata": {
                "title": "Test Dialogue",
                "node_count": len(nodes),
                "edge_count": len(edges)
            }
        }
        
        # WHEN
        response = client.post("/api/v1/unity-dialogues/graph/save", json=request_data)
        
        # THEN
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert "filename" in data
        assert "json_content" in data
        
        # Vérifier que le JSON est au format document (schemaVersion + nodes)
        json_content = json.loads(data["json_content"])
        assert isinstance(json_content, dict)
        assert json_content.get("schemaVersion") == "1.1.0"
        assert "nodes" in json_content
        assert len(json_content["nodes"]) == 2
    
    def test_save_graph_invalid_structure(self, client: TestClient):
        """GIVEN un graphe avec structure invalide
        WHEN je sauvegarde le graphe
        THEN je reçois une erreur de validation"""
        # GIVEN
        request_data = {
            "nodes": [{"invalid": "structure"}],
            "edges": [],
            "metadata": {"title": "Test", "node_count": 1, "edge_count": 0}
        }
        
        # WHEN
        response = client.post("/api/v1/unity-dialogues/graph/save", json=request_data)
        
        # THEN
        # Peut être 200 avec warning ou 400 selon la validation
        assert response.status_code in [200, 400]

    def test_save_graph_reflects_edited_node_content(
        self, client: TestClient, sample_graph_nodes_edges
    ):
        """GIVEN un graphe avec un nœud édité (contenu modifié)
        WHEN je sauvegarde le graphe
        THEN le JSON Unity retourné contient le contenu édité.

        Story 1.5 — Édition manuelle des nœuds (persistance via save)."""
        nodes, edges = sample_graph_nodes_edges
        # Copie avec édition du line du nœud B
        edited_line = "Suite du dialogue (éditée manuellement)"
        nodes_edited = []
        for n in nodes:
            n_copy = dict(n)
            if n_copy.get("id") == _SAMPLE_NODE_B:
                n_copy["data"] = dict(n_copy.get("data", {}))
                n_copy["data"]["line"] = edited_line
            nodes_edited.append(n_copy)
        request_data = {
            "nodes": nodes_edited,
            "edges": edges,
            "metadata": {
                "title": "Test Dialogue",
                "node_count": len(nodes_edited),
                "edge_count": len(edges),
            },
        }
        response = client.post("/api/v1/unity-dialogues/graph/save", json=request_data)
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        doc = json.loads(data["json_content"])
        unity = doc["nodes"] if isinstance(doc, dict) and "nodes" in doc else doc
        node1 = next((n for n in unity if n.get("id") == _SAMPLE_NODE_B), None)
        assert node1 is not None
        assert node1.get("line") == edited_line

    def test_save_graph_reflects_deleted_node(
        self, client: TestClient, sample_graph_nodes_edges
    ):
        """GIVEN un graphe avec un nœud supprimé (moins de nœuds/edges)
        WHEN je sauvegarde le graphe
        THEN le JSON Unity retourné ne contient que les nœuds restants.

        Story 1.8 — Suppression de nœuds (persistance via save)."""
        nodes, edges = sample_graph_nodes_edges
        # Suppression du nœud B : garder seulement A, retirer l'edge vers B
        nodes_without_one = [n for n in nodes if n.get("id") != _SAMPLE_NODE_B]
        edges_without_one = [e for e in edges if e.get("target") != _SAMPLE_NODE_B]
        assert len(nodes_without_one) == 1
        assert len(edges_without_one) == 0
        request_data = {
            "nodes": nodes_without_one,
            "edges": edges_without_one,
            "metadata": {
                "title": "Test Dialogue",
                "node_count": len(nodes_without_one),
                "edge_count": len(edges_without_one),
            },
        }
        response = client.post("/api/v1/unity-dialogues/graph/save", json=request_data)
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        doc = json.loads(data["json_content"])
        unity = doc["nodes"] if isinstance(doc, dict) and "nodes" in doc else doc
        assert len(unity) == 1
        assert unity[0]["id"] == _SAMPLE_NODE_A


@pytest.mark.api
@pytest.mark.p0
class TestGraphSaveAndWrite:
    """Tests pour POST /api/v1/unity-dialogues/graph/save-and-write - Conversion + écriture fichier [P0]."""

    @pytest.fixture(autouse=True)
    def _override_config(self, tmp_path):
        """Override get_config_service pour save-and-write (nécessite un chemin Unity)."""
        self._save_and_write_tmp_path = tmp_path
        mock_config = MagicMock()
        mock_config.get_unity_dialogues_path.return_value = str(tmp_path)
        app.dependency_overrides[get_config_service] = lambda: mock_config
        try:
            yield
        finally:
            app.dependency_overrides.pop(get_config_service, None)

    def test_save_and_write_success(
        self, client: TestClient, sample_graph_nodes_edges
    ):
        """GIVEN un graphe valide
        WHEN je sauvegarde et écris (save-and-write)
        THEN le fichier est créé et la réponse contient filename et json_content."""
        nodes, edges = sample_graph_nodes_edges
        request_data = {
            "nodes": nodes,
            "edges": edges,
            "metadata": {
                "title": "Test Dialogue",
                "node_count": len(nodes),
                "edge_count": len(edges),
            },
        }
        response = client.post(
            "/api/v1/unity-dialogues/graph/save-and-write", json=request_data
        )
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["filename"] == "Test_Dialogue.json"
        assert "json_content" in data
        parsed = json.loads(data["json_content"])
        assert isinstance(parsed, dict), "Réponse et fichier doivent être au format document (schemaVersion + nodes)"
        assert parsed.get("schemaVersion") == "1.1.0"
        assert "nodes" in parsed
        assert len(parsed["nodes"]) == 2
        written = Path(self._save_and_write_tmp_path) / "Test_Dialogue.json"
        assert written.exists()
        content = json.loads(written.read_text(encoding="utf-8"))
        assert content.get("schemaVersion") == "1.1.0"
        assert len(content["nodes"]) == 2

    def test_save_and_write_losing_the_creation_race_returns_conflict(
        self,
        client: TestClient,
        sample_graph_nodes_edges,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        """Un dialogue du même nom créé pendant la conversion : 409, et il reste intact."""
        nodes, edges = sample_graph_nodes_edges
        rival = Path(self._save_and_write_tmp_path) / "Test_Dialogue.json"
        rival_text = '{"schemaVersion": "1.1.0", "nodes": []}'
        convert = graph_io.graph_to_unity_json_content

        def convert_while_a_rival_creates(*args, **kwargs):
            rival.write_text(rival_text, encoding="utf-8")
            return convert(*args, **kwargs)

        monkeypatch.setattr(
            graph_io, "graph_to_unity_json_content", convert_while_a_rival_creates
        )
        response = client.post(
            "/api/v1/unity-dialogues/graph/save-and-write",
            json={
                "nodes": nodes,
                "edges": edges,
                "metadata": {
                    "title": "Test Dialogue",
                    "node_count": len(nodes),
                    "edge_count": len(edges),
                },
            },
        )

        assert response.status_code == 409, response.text
        assert "canonical_revision_required" in response.text
        assert rival.read_text(encoding="utf-8") == rival_text

    def test_save_and_write_path_not_configured(
        self, client: TestClient, sample_graph_nodes_edges
    ):
        """GIVEN le chemin Unity n'est pas configuré
        WHEN je sauvegarde et écris
        THEN 422 ValidationException."""
        app.dependency_overrides[get_config_service] = lambda: MagicMock(get_unity_dialogues_path=MagicMock(return_value=None))
        nodes, edges = sample_graph_nodes_edges
        request_data = {
            "nodes": nodes,
            "edges": edges,
            "metadata": {"title": "T", "node_count": 2, "edge_count": 1},
        }
        response = client.post(
            "/api/v1/unity-dialogues/graph/save-and-write", json=request_data
        )
        assert response.status_code == 422

    @pytest.mark.parametrize(
        "document_id",
        ["CON", "nul.json", "name.", "bad<name"],
    )
    def test_save_and_write_rejects_windows_invalid_document_ids(
        self,
        client: TestClient,
        sample_graph_nodes_edges,
        document_id: str,
    ) -> None:
        """Les identifiants incompatibles Windows sont refusés avant écriture."""
        nodes, edges = sample_graph_nodes_edges
        response = client.post(
            "/api/v1/unity-dialogues/graph/save-and-write",
            json={
                "nodes": nodes,
                "edges": edges,
                "metadata": {
                    "title": "Safe title",
                    "node_count": len(nodes),
                    "edge_count": len(edges),
                },
                "document_id": document_id,
            },
        )

        assert response.status_code == 422
        assert list(Path(self._save_and_write_tmp_path).glob("*.json")) == []

    def test_save_and_write_with_seq_returns_ack(
        self, client: TestClient, sample_graph_nodes_edges
    ):
        """ADR-006: GIVEN seq and document_id in request
        WHEN save-and-write succeeds
        THEN response contains ack_seq and last_seq."""
        nodes, edges = sample_graph_nodes_edges
        request_data = {
            "nodes": nodes,
            "edges": edges,
            "metadata": {
                "title": "Seq Test",
                "node_count": len(nodes),
                "edge_count": len(edges),
            },
            "seq": 5,
            "document_id": "Seq_Test.json",
        }
        response = client.post(
            "/api/v1/unity-dialogues/graph/save-and-write", json=request_data
        )
        assert response.status_code == 200
        data = response.json()
        assert data["ack_seq"] == 5
        assert data["last_seq"] == 5
        assert data["success"] is True
        sidecar = Path(self._save_and_write_tmp_path) / "Seq_Test.seq"
        assert sidecar.exists()
        assert sidecar.read_text(encoding="utf-8").strip() == "5"

    def test_save_and_write_seq_le_last_seq_returns_conflict(
        self, client: TestClient, sample_graph_nodes_edges
    ):
        """ADR-006: GIVEN seq <= last_seq (already persisted)
        WHEN save-and-write is called
        THEN 409 explicite avec last_seq, fichier non écrasé."""
        nodes, edges = sample_graph_nodes_edges
        request_data = {
            "nodes": nodes,
            "edges": edges,
            "metadata": {
                "title": "Skip Write",
                "node_count": len(nodes),
                "edge_count": len(edges),
            },
            "seq": 3,
            "document_id": "Skip_Write.json",
        }
        # First call: write file and last_seq=3
        r1 = client.post(
            "/api/v1/unity-dialogues/graph/save-and-write", json=request_data
        )
        assert r1.status_code == 200
        assert r1.json()["ack_seq"] == 3
        path = Path(self._save_and_write_tmp_path) / "Skip_Write.json"
        assert path.exists()
        first_content = path.read_text(encoding="utf-8")
        # Second call with seq=2 (<= 3): skip write, return ack_seq=3
        request_data["seq"] = 2
        r2 = client.post(
            "/api/v1/unity-dialogues/graph/save-and-write", json=request_data
        )
        assert r2.status_code == 409
        error = r2.json()["error"]
        assert error["code"] == "SEQUENCE_CONFLICT"
        assert error["details"]["ack_seq"] == 3
        assert error["details"]["last_seq"] == 3
        assert path.read_text(encoding="utf-8") == first_content


@pytest.mark.api
@pytest.mark.p1
class TestGraphValidate:
    """Tests pour POST /api/v1/unity-dialogues/graph/validate - Valide un graphe [P1]."""

    def test_validate_graph_valid(
        self, client: TestClient, sample_graph_nodes_edges
    ):
        """GIVEN un graphe valide sans cycles ni orphelins
        WHEN je valide le graphe
        THEN la validation retourne valid=True"""
        # GIVEN
        nodes, edges = sample_graph_nodes_edges
        request_data = {
            "nodes": nodes,
            "edges": edges
        }
        
        # WHEN
        response = client.post("/api/v1/unity-dialogues/graph/validate", json=request_data)
        
        # THEN
        assert response.status_code == 200
        data = response.json()
        assert "valid" in data
        assert "errors" in data
        assert "warnings" in data
        # Le graphe de test devrait être valide
        assert data["valid"] is True
    
    def test_validate_graph_orphan_node(self, client: TestClient):
        """GIVEN un graphe avec un nœud orphelin
        WHEN je valide le graphe
        THEN la validation retourne un warning"""
        # GIVEN
        nodes = [
            {
                "id": "START",
                "type": "dialogue",
                "data": {
                    "id": "START",
                    "label": "Start",
                    "line": "Start line",
                },
                "position": {"x": 0, "y": 0},
            },
            {
                "id": "ORPHAN",
                "type": "dialogue",
                "data": {
                    "id": "ORPHAN",
                    "label": "Orphan",
                    "line": "Orphan line",
                },
                "position": {"x": 100, "y": 100},
            },
        ]
        edges = []  # ORPHAN n'a pas de connexion
        
        request_data = {
            "nodes": nodes,
            "edges": edges
        }
        
        # WHEN
        response = client.post("/api/v1/unity-dialogues/graph/validate", json=request_data)
        
        # THEN
        assert response.status_code == 200
        data = response.json()
        orphan_warnings = [w for w in data.get("warnings", []) if w.get("type") == "orphan_node"]
        assert any(w.get("node_id") == "ORPHAN" for w in orphan_warnings)
        assert not any(w.get("node_id") == "START" for w in orphan_warnings)
    
    def test_validate_graph_cycle(
        self, client: TestClient
    ):
        """GIVEN un graphe avec un cycle (A → B → C → A)
        WHEN je valide le graphe
        THEN la validation retourne un warning cycle"""
        # GIVEN
        nodes = [
            {
                "id": "A",
                "type": "dialogue",
                "data": {"id": "A", "label": "A", "line": "A"},
                "position": {"x": 0, "y": 0},
            },
            {
                "id": "B",
                "type": "dialogue",
                "data": {"id": "B", "label": "B", "line": "B"},
                "position": {"x": 100, "y": 0},
            },
            {
                "id": "C",
                "type": "dialogue",
                "data": {"id": "C", "label": "C", "line": "C"},
                "position": {"x": 200, "y": 0},
            },
        ]
        edges = [
            {"id": "e1", "source": "A", "target": "B"},
            {"id": "e2", "source": "B", "target": "C"},
            {"id": "e3", "source": "C", "target": "A"}  # Cycle
        ]
        
        request_data = {
            "nodes": nodes,
            "edges": edges
        }
        
        # WHEN
        response = client.post("/api/v1/unity-dialogues/graph/validate", json=request_data)
        
        # THEN
        assert response.status_code == 200
        data = response.json()
        # Devrait détecter le cycle
        assert len(data["warnings"]) > 0

    def test_validate_graph_start_found_when_id_in_data_only(self, client: TestClient):
        """GIVEN un graphe où le nœud d'entrée a id uniquement dans data (pas à la racine)
        WHEN je valide le graphe
        THEN pas d'erreur missing_start (entrée résolue via data.id)."""
        nodes = [
            {
                "type": "dialogueNode",
                "data": {"id": "START", "line": "Bonjour", "speaker": "PNJ"},
                "position": {"x": 0, "y": 0},
            }
        ]
        request_data = {"nodes": nodes, "edges": []}
        response = client.post("/api/v1/unity-dialogues/graph/validate", json=request_data)
        assert response.status_code == 200
        data = response.json()
        errors = data.get("errors", [])
        missing_start = [e for e in errors if e.get("type") == "missing_start"]
        assert not missing_start, f"Ne doit pas avoir d'erreur missing_start quand id est dans data: {errors}"

    def test_validate_graph_fr36_structural_error_types(self, client: TestClient):
        """POST validate retourne les types FR36 (missing_display_name, missing_stable_id, missing_dialogue_text)."""
        nodes = [
            {
                "id": "D1",
                "type": "dialogue",
                "data": {"id": "D1", "line": "texte seul"},
            },
            {
                "id": "D2",
                "type": "dialogue",
                "data": {"id": "D2", "label": "Nom", "speaker": "PNJ"},
            },
        ]
        edges = []
        response = client.post(
            "/api/v1/unity-dialogues/graph/validate",
            json={"nodes": nodes, "edges": edges},
        )
        assert response.status_code == 200
        data = response.json()
        types = {e["type"] for e in data["errors"]}
        assert "missing_display_name" in types
        assert "missing_dialogue_text" in types

        bad_id = {
            "id": "ROOT",
            "type": "dialogue",
            "data": {"id": "WRONG", "label": "L", "line": "x"},
        }
        r2 = client.post(
            "/api/v1/unity-dialogues/graph/validate",
            json={"nodes": [bad_id], "edges": []},
        )
        assert r2.status_code == 200
        t2 = {e["type"] for e in r2.json()["errors"]}
        assert "missing_stable_id" in t2

    def test_validate_graph_fr37_empty_dialogue_message(self, client: TestClient):
        """POST validate : message FR37 pour dialogue sans line ni choix texte (AC 4.2)."""
        nodes = [
            {
                "id": "D1",
                "type": "dialogue",
                "data": {
                    "id": "D1",
                    "label": "Scène",
                    "speaker": "PNJ",
                    "choices": [],
                },
                "position": {"x": 0, "y": 0},
            },
        ]
        response = client.post(
            "/api/v1/unity-dialogues/graph/validate",
            json={"nodes": nodes, "edges": []},
        )
        assert response.status_code == 200
        errors = response.json()["errors"]
        err = next(e for e in errors if e.get("type") == "missing_dialogue_text")
        msg = err.get("message", "")
        assert "contenu vide" in msg
        assert "ni dialogue ni choix" in msg

    def test_validate_graph_fr37_missing_test_message(self, client: TestClient):
        """POST validate : message FR37 pour testNode sans attribut test."""
        nodes = [
            {
                "id": "START",
                "type": "dialogue",
                "data": {
                    "id": "START",
                    "label": "Début",
                    "line": "Hello",
                },
                "position": {"x": 0, "y": 0},
            },
            {
                "id": "T1",
                "type": "testNode",
                "data": {"id": "T1"},
                "position": {"x": 100, "y": 0},
            },
        ]
        edges = [{"id": "e1", "source": "START", "target": "T1"}]
        response = client.post(
            "/api/v1/unity-dialogues/graph/validate",
            json={"nodes": nodes, "edges": edges},
        )
        assert response.status_code == 200
        errors = response.json()["errors"]
        err = next(e for e in errors if e.get("type") == "missing_test")
        assert err.get("node_id") == "T1"
        msg = err.get("message", "")
        assert "Nœud test [T1]" in msg
        assert "test d'attribut manquant" in msg


@pytest.mark.api
@pytest.mark.p1
class TestGraphCalculateLayout:
    """Tests pour POST /api/v1/unity-dialogues/graph/calculate-layout - Calcule layout [P1]."""

    def test_calculate_layout_success(
        self, client: TestClient, sample_graph_nodes_edges
    ):
        """GIVEN un graphe sans positions
        WHEN je calcule le layout
        THEN je reçois des nœuds avec positions calculées"""
        # GIVEN
        nodes, edges = sample_graph_nodes_edges
        # Retirer les positions pour forcer le calcul
        nodes_no_pos = [
            {**node, "position": None} if "position" in node else node
            for node in nodes
        ]
        
        request_data = {
            "nodes": nodes_no_pos,
            "edges": edges,
            "algorithm": "cascade",
            "direction": "LR"
        }
        
        # WHEN
        response = client.post("/api/v1/unity-dialogues/graph/calculate-layout", json=request_data)
        
        # THEN
        assert response.status_code == 200
        data = response.json()
        assert "nodes" in data
        assert len(data["nodes"]) == 2
        
        # Vérifier que les positions sont définies
        for node in data["nodes"]:
            assert "position" in node
            assert "x" in node["position"]
            assert "y" in node["position"]
