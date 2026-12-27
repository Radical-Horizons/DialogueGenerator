"""Tests API complets pour les opérations de graphe (P1).

Suite de tests pour valider les endpoints graph:
- POST /api/v1/unity-dialogues/graph/validate - Valide un graphe
"""
import pytest
from fastapi.testclient import TestClient

from api.main import app

# IDs conformes schéma Unity v1.2.0 (32 hex) — utilisés par sample_graph_nodes_edges
_SAMPLE_NODE_A = "node-a1b2c3d4e5f6789012345678abcdef01"
_SAMPLE_NODE_B = "node-b2c3d4e5f678901234567890abcdef12"


@pytest.fixture
def client():
    """Client de test."""
    yield TestClient(app)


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
