"""Tests Story 5.1 — export Unity single dialogue (FR49)."""
from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from httpx import Response

from api.dependencies import get_config_service
from api.main import app
from services.graph_conversion_service import GraphConversionService
from services.unity_export_validation_service import (
    unity_export_schema_validator,
    validate_unity_export_document,
)
from services.unity_graph_export_serialization import graph_to_unity_json_content

client = TestClient(app)

_VALID_NODE_ID = "node-a1b2c3d4e5f6789012345678abcdef01"

_VALID_GRAPH = {
    "nodes": [
        {
            "id": _VALID_NODE_ID,
            "type": "dialogueNode",
            "position": {"x": 0, "y": 0},
            "data": {
                "stableId": _VALID_NODE_ID,
                "displayName": "Ouverture",
                "line": "Bonjour aventurier !",
                "speaker": "PNJ",
                "choices": [{"choiceId": "choice_reply", "text": "Répondre"}],
            },
        },
        {
            "id": "END",
            "type": "endNode",
            "position": {"x": 0, "y": 200},
            "data": {"line": ""},
        },
    ],
    "edges": [
        {
            "id": "e1",
            "source": _VALID_NODE_ID,
            "target": "END",
            "data": {"edgeType": "choice", "choiceIndex": 0},
        }
    ],
    "metadata": {"title": "Export Test", "node_count": 2, "edge_count": 1},
}

_INVALID_NODE_ID = "LEGACY_INVALID_SANS_PREFIXE"

_INVALID_GRAPH = {
    "nodes": [
        {
            "id": _INVALID_NODE_ID,
            "type": "dialogueNode",
            "position": {"x": 0, "y": 0},
            "data": {
                "id": _INVALID_NODE_ID,
                "line": "Id nœud hors schéma v1.2.0",
                "speaker": "PNJ",
                "choices": [{"text": "Accepter"}],
            },
        },
        {"id": "END", "type": "endNode", "position": {"x": 0, "y": 200}, "data": {"line": ""}},
    ],
    "edges": [
        {
            "id": "e1",
            "source": _INVALID_NODE_ID,
            "target": "END",
            "data": {"edgeType": "choice", "choiceIndex": 0},
        }
    ],
    "metadata": {"title": "Invalid", "node_count": 2, "edge_count": 1},
}


@pytest.fixture
def unity_tmp_path(tmp_path):
    """Override config Unity path pour les tests d'écriture."""
    mock_config = MagicMock()
    mock_config.get_unity_dialogues_path.return_value = str(tmp_path)
    app.dependency_overrides[get_config_service] = lambda: mock_config
    try:
        yield tmp_path
    finally:
        app.dependency_overrides.pop(get_config_service, None)


@pytest.mark.api
class TestUnityExportPathUnavailable:
    """AC #4 — chemin Unity non configuré bloque l'export."""

    def test_save_and_write_rejects_when_unity_path_null(self):
        mock_config = MagicMock()
        mock_config.get_unity_dialogues_path.return_value = None
        app.dependency_overrides[get_config_service] = lambda: mock_config
        try:
            response = client.post(
                "/api/v1/unity-dialogues/graph/save-and-write",
                json=_VALID_GRAPH,
            )
            assert response.status_code == 422
            body = response.json()
            assert body["error"]["details"]["field"] == "unity_dialogues_path"
        finally:
            app.dependency_overrides.pop(get_config_service, None)


@pytest.mark.api
class TestUnityExportBlockedOnInvalidSchema:
    """AC #2 — export bloqué si validation schéma échoue."""

    def test_save_and_write_rejects_invalid_graph_no_file(self, unity_tmp_path: Path):
        """Graphe invalide → 422, aucun fichier écrit."""
        response = client.post(
            "/api/v1/unity-dialogues/graph/save-and-write",
            json=_INVALID_GRAPH,
        )
        assert response.status_code == 422
        assert not any(unity_tmp_path.glob("*.json"))


@pytest.mark.api
class TestUnityExportSuccess:
    """AC #1, #3 — export réussi écrit le JSON Unity."""

    def test_save_and_write_writes_valid_graph(self, unity_tmp_path: Path):
        response = client.post(
            "/api/v1/unity-dialogues/graph/save-and-write",
            json=_VALID_GRAPH,
        )
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["filename"] == "Export_Test.json"
        written = unity_tmp_path / "Export_Test.json"
        assert written.exists()
        content = json.loads(written.read_text(encoding="utf-8"))
        assert content.get("schemaVersion") == "1.1.0"
        assert len(content["nodes"]) == 2

    def test_new_wired_dialogue_two_nodes_passes_schema_and_export(
        self, unity_tmp_path: Path
    ) -> None:
        """Parcours neuf : graphe câblé (2 répliques + END) → validation 0 erreur → écriture."""
        node_a = "node-a1b2c3d4e5f6789012345678abcdef01"
        node_b = "node-b2c3d4e5f678901234567890abcdef12"
        graph = {
            "nodes": [
                {
                    "id": node_a,
                    "type": "dialogueNode",
                    "position": {"x": 0, "y": 0},
                    "data": {
                        "stableId": node_a,
                        "displayName": "Ouverture",
                        "line": "Bienvenue, voyageur.",
                        "speaker": "Aubergiste",
                        "choices": [{"choiceId": "go_on", "text": "Continuer"}],
                    },
                },
                {
                    "id": node_b,
                    "type": "dialogueNode",
                    "position": {"x": 0, "y": 150},
                    "data": {
                        "stableId": node_b,
                        "displayName": "Suite",
                        "line": "La nuit tombe.",
                        "speaker": "Aubergiste",
                        "choices": [{"choiceId": "leave", "text": "Partir"}],
                    },
                },
                {
                    "id": "END",
                    "type": "endNode",
                    "position": {"x": 0, "y": 300},
                    "data": {"line": ""},
                },
            ],
            "edges": [
                {
                    "id": "e1",
                    "source": node_a,
                    "target": node_b,
                    "data": {"edgeType": "choice", "choiceIndex": 0},
                },
                {
                    "id": "e2",
                    "source": node_b,
                    "target": "END",
                    "data": {"edgeType": "choice", "choiceIndex": 0},
                },
            ],
            "metadata": {
                "title": "Retro Golden Path",
                "node_count": 3,
                "edge_count": 2,
            },
        }
        unity_doc = json.loads(
            GraphConversionService.graph_to_unity_json(graph["nodes"], graph["edges"])
        )
        validation = validate_unity_export_document(unity_doc)
        assert validation.is_valid, validation.errors

        response = client.post(
            "/api/v1/unity-dialogues/graph/save-and-write",
            json=graph,
        )
        assert response.status_code == 200
        written = unity_tmp_path / "Retro_Golden_Path.json"
        assert written.exists()
        on_disk = json.loads(written.read_text(encoding="utf-8"))
        assert validate_unity_export_document(on_disk).is_valid
        choice = on_disk["nodes"][0]["choices"][0]
        assert choice["targetNode"] == node_b

    @pytest.mark.parametrize("filename", ["CON", "lpt1.json", "name.", "bad|name"])
    def test_export_rejects_windows_invalid_filenames(
        self,
        unity_tmp_path: Path,
        filename: str,
    ) -> None:
        """La façade export refuse les noms non créables sous Windows."""
        unity_document = GraphConversionService.graph_to_unity_json(
            _VALID_GRAPH["nodes"],
            _VALID_GRAPH["edges"],
        )

        response = client.post(
            "/api/v1/dialogues/unity/export",
            json={
                "json_content": unity_document,
                "filename": filename,
                "title": "Valid title",
            },
        )

        assert response.status_code == 422
        assert not any(unity_tmp_path.glob("*.json"))


@pytest.mark.api
class TestExportPreservesGddFields:
    """AC #5 — champs GDD survivent à graph_to_unity_json."""

    def test_export_preserves_visibility_conditions(self):
        nodes = [
            {
                "id": _VALID_NODE_ID,
                "type": "dialogueNode",
                "position": {"x": 0, "y": 0},
                "data": {
                    "stableId": _VALID_NODE_ID,
                    "displayName": "N1",
                    "line": "Hello",
                    "speaker": "NPC",
                    "visibilityConditions": {
                        "combine": "all",
                        "items": [
                            {
                                "kind": "flag_bool",
                                "flagId": "flag_test",
                                "operator": "eq",
                                "value": True,
                            }
                        ],
                    },
                    "choices": [{"choiceId": "c1", "text": "Go"}],
                },
            },
            {"id": "END", "type": "endNode", "position": {"x": 0, "y": 200}, "data": {"line": ""}},
        ]
        edges = [
            {
                "id": "e1",
                "source": _VALID_NODE_ID,
                "target": "END",
                "data": {"edgeType": "choice", "choiceIndex": 0},
            }
        ]
        unity_json = GraphConversionService.graph_to_unity_json(nodes, edges)
        doc = json.loads(unity_json)
        node = doc["nodes"][0]
        assert node.get("visibilityConditions") == nodes[0]["data"]["visibilityConditions"]

    def test_export_preserves_reputation_fr94_and_skill_check_on_choice(self):
        rep_block = {
            "combine": "all",
            "items": [
                {
                    "kind": "reputation_fr94",
                    "axisId": "axis_rep",
                    "operator": "gte",
                    "value": 3,
                }
            ],
        }
        skill_check = {
            "attributeId": "volonte",
            "skillId": "persuasion",
            "difficulty": 8,
        }
        nodes = [
            {
                "id": _VALID_NODE_ID,
                "type": "dialogueNode",
                "position": {"x": 0, "y": 0},
                "data": {
                    "stableId": _VALID_NODE_ID,
                    "displayName": "N1",
                    "line": "Hello",
                    "speaker": "NPC",
                    "choices": [
                        {
                            "choiceId": "c1",
                            "text": "Persuader",
                            "skillCheck": skill_check,
                            "visibilityConditions": rep_block,
                        }
                    ],
                },
            },
            {"id": "END", "type": "endNode", "position": {"x": 0, "y": 200}, "data": {"line": ""}},
        ]
        edges = [
            {
                "id": "e1",
                "source": _VALID_NODE_ID,
                "target": "END",
                "data": {"edgeType": "choice", "choiceIndex": 0},
            }
        ]
        unity_json = GraphConversionService.graph_to_unity_json(nodes, edges)
        choice = json.loads(unity_json)["nodes"][0]["choices"][0]
        assert choice.get("skillCheck") == skill_check
        assert choice.get("visibilityConditions") == rep_block

    def test_export_preserves_choice_effects(self) -> None:
        """Review 5.1 — choiceEffects survivent à la conversion."""
        effects = [
            {
                "kind": "flag_bool",
                "flagId": "FLAG_TEST",
                "operator": "set",
                "value": True,
            }
        ]
        nodes = [
            {
                "id": _VALID_NODE_ID,
                "type": "dialogueNode",
                "position": {"x": 0, "y": 0},
                "data": {
                    "stableId": _VALID_NODE_ID,
                    "displayName": "N1",
                    "line": "Hello",
                    "speaker": "NPC",
                    "choices": [
                        {
                            "choiceId": "c1",
                            "text": "Act",
                            "choiceEffects": effects,
                        }
                    ],
                },
            },
            {"id": "END", "type": "endNode", "position": {"x": 0, "y": 200}, "data": {"line": ""}},
        ]
        edges = [
            {
                "id": "e1",
                "source": _VALID_NODE_ID,
                "target": "END",
                "data": {"edgeType": "choice", "choiceIndex": 0},
            }
        ]
        choice = json.loads(GraphConversionService.graph_to_unity_json(nodes, edges))["nodes"][0][
            "choices"
        ][0]
        assert choice.get("choiceEffects") == effects

    def test_export_preserves_node_type(self) -> None:
        """Review 5.1 — nodeType spécial exporté."""
        nodes = [
            {
                "id": _VALID_NODE_ID,
                "type": "dialogueNode",
                "position": {"x": 0, "y": 0},
                "data": {
                    "stableId": _VALID_NODE_ID,
                    "displayName": "Cut",
                    "line": "…",
                    "speaker": "NPC",
                    "nodeType": "cutscene",
                },
            },
            {"id": "END", "type": "endNode", "position": {"x": 0, "y": 200}, "data": {"line": ""}},
        ]
        edges = [
            {
                "id": "e1",
                "source": _VALID_NODE_ID,
                "target": "END",
                "data": {"edgeType": "next", "choiceIndex": None},
            }
        ]
        exported = json.loads(GraphConversionService.graph_to_unity_json(nodes, edges))["nodes"][0]
        assert exported.get("nodeType") == "cutscene"

    def test_graph_export_excludes_test_nodes(self) -> None:
        """Review 5.1 — testNode absent du JSON Unity."""
        nodes = [
            {
                "id": _VALID_NODE_ID,
                "type": "dialogueNode",
                "position": {"x": 0, "y": 0},
                "data": {
                    "stableId": _VALID_NODE_ID,
                    "displayName": "N1",
                    "line": "Hello",
                    "speaker": "NPC",
                    "choices": [{"choiceId": "c1", "text": "Go"}],
                },
            },
            {
                "id": "test-node-1",
                "type": "testNode",
                "position": {"x": 0, "y": 100},
                "data": {"id": "test-node-1", "line": "Test"},
            },
            {"id": "END", "type": "endNode", "position": {"x": 0, "y": 200}, "data": {"line": ""}},
        ]
        edges = [
            {
                "id": "e1",
                "source": _VALID_NODE_ID,
                "target": "END",
                "data": {"edgeType": "choice", "choiceIndex": 0},
            }
        ]
        doc = json.loads(GraphConversionService.graph_to_unity_json(nodes, edges))
        ids = {n["id"] for n in doc["nodes"]}
        assert "test-node-1" not in ids
        assert _VALID_NODE_ID in ids


@pytest.mark.api
@pytest.mark.slow
class TestUnityExportPerformance:
    """NFR-P3 — latence export (Epic 5 retro A1).

    Le budget 200 ms s'applique au chemin convert + validate + write sur petite fixture.
    Un appel HTTP TestClient en cold-start inclut l'initialisation lazy du conteneur
    (LLM usage, schéma Unity, etc.) et n'est pas représentatif du NFR.
    """

    def test_save_and_write_under_200ms_small_graph(self, unity_tmp_path: Path) -> None:
        persistence = app.state.container.get_document_persistence_service()
        author = {"id": "admin", "username": "admin", "role": "admin", "is_active": True}
        nodes, edges = _VALID_GRAPH["nodes"], _VALID_GRAPH["edges"]
        unity_export_schema_validator(graph_to_unity_json_content(nodes, edges)[0])

        start = time.perf_counter()
        document, _ = graph_to_unity_json_content(nodes, edges)
        is_valid, _ = unity_export_schema_validator(document)
        persistence.write_document(
            unity_tmp_path, "Export_Test", document, 1, author, create_only=True
        )
        core_ms = (time.perf_counter() - start) * 1000
        assert is_valid
        assert (unity_tmp_path / "Export_Test.json").exists()
        assert core_ms < 200, f"export core took {core_ms:.1f} ms (NFR-P3)"

        api_graph = {
            **_VALID_GRAPH,
            "seq": 1,
            "document_id": "Export_Test_API.json",
        }
        warmup = client.post(
            "/api/v1/unity-dialogues/graph/save-and-write",
            json=api_graph,
        )
        assert warmup.status_code == 200

        start = time.perf_counter()
        response = client.post(
            "/api/v1/unity-dialogues/graph/save-and-write",
            json=api_graph,
        )
        api_ms = (time.perf_counter() - start) * 1000
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "SEQUENCE_CONFLICT"
        assert api_ms < 2000, (
            f"export API après warm-up a pris {api_ms:.1f} ms (garde-fou régression)"
        )


@pytest.mark.api
class TestValidatorAlignmentExportValidateSchema:
    """AC #1 Task 4 — validate-schema et save-and-write rendent le même verdict."""

    @pytest.mark.parametrize(
        ("graph", "accepted"), [(_VALID_GRAPH, True), (_INVALID_GRAPH, False)]
    )
    def test_validate_schema_and_write_use_same_verdict(
        self, unity_tmp_path: Path, graph: dict[str, Any], accepted: bool
    ) -> None:
        verdict = client.post(
            "/api/v1/unity-dialogues/graph/validate-schema",
            json={"nodes": graph["nodes"], "edges": graph["edges"]},
        )
        written = client.post(
            "/api/v1/unity-dialogues/graph/save-and-write",
            json={**graph, "document_id": "aligned"},
        )

        assert verdict.json()["is_valid"] is accepted
        assert written.status_code == (200 if accepted else 422)
        assert (unity_tmp_path / "aligned.json").exists() is accepted


@pytest.mark.api
class TestSaveAndWriteFilenameConfinement:
    """Le nom écrit reste un fichier du dossier Unity, d'où qu'il vienne."""

    @pytest.mark.parametrize(
        "document_id",
        ["../../outside", "..\\outside", "C:\\outside", "/outside", "sub/outside", "CON", "name."],
    )
    def test_rejects_an_unsafe_document_id(self, tmp_path: Path, document_id: str) -> None:
        unity_dir = tmp_path / "Assets" / "Dialogue"
        response = self._save(unity_dir, {**_VALID_GRAPH, "document_id": document_id})

        assert response.status_code == 422
        assert response.json()["error"]["details"]["field"] == "document_id"
        assert not list(tmp_path.rglob("*outside*"))
        assert not list(unity_dir.iterdir())

    def test_a_title_with_a_path_is_written_inside_the_directory(self, tmp_path: Path) -> None:
        unity_dir = tmp_path / "Assets" / "Dialogue"
        metadata = {**_VALID_GRAPH["metadata"], "title": "../../outside"}
        response = self._save(unity_dir, {**_VALID_GRAPH, "metadata": metadata})

        assert response.status_code == 200
        written = list(tmp_path.rglob("*outside*.json"))
        assert [path.parent for path in written] == [unity_dir]
        assert response.json()["filename"] == written[0].name

    @staticmethod
    def _save(unity_dir: Path, body: dict[str, Any]) -> Response:
        """Envoie le graphe à save-and-write, le dossier Unity étant ``unity_dir``."""
        unity_dir.mkdir(parents=True)
        mock_config = MagicMock()
        mock_config.get_unity_dialogues_path.return_value = str(unity_dir)
        app.dependency_overrides[get_config_service] = lambda: mock_config
        try:
            return client.post("/api/v1/unity-dialogues/graph/save-and-write", json=body)
        finally:
            app.dependency_overrides.pop(get_config_service, None)
