"""Conversion entre JSON Unity et graphe (``GraphConversionService``)."""
from __future__ import annotations

import json

import pytest

from services.graph_conversion_service import GraphConversionService

_VALID_NODE_ID = "node-a1b2c3d4e5f6789012345678abcdef01"


@pytest.mark.unit
class TestGraphToUnityJsonKeepsGddFields:
    """Le graphe jugé par l'IA garde les champs GDD de ses répliques."""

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

    def test_links_set_what_the_player_follows(self) -> None:
        """Suite, cible d'une réponse et issue d'un nœud viennent des liens, jamais des champs gardés."""
        nodes = [
            {"id": "A", "type": "dialogueNode", "data": {"id": "A", "line": "a", "nextNode": "OLD"}},
            {
                "id": "B",
                "type": "dialogueNode",
                "data": {
                    "id": "B",
                    "line": "b",
                    "nextNode": "OLD",
                    "choices": [
                        {"choiceId": "b1", "text": "Oui", "targetNode": "OLD"},
                        {"choiceId": "b2", "text": "Non", "targetNode": "OLD"},
                    ],
                },
            },
            {"id": "C", "type": "dialogueNode", "data": {"id": "C", "line": "c"}},
        ]
        edges = [
            {"id": "e1", "source": "A", "target": "B"},
            {"id": "e2", "source": "B", "target": "C", "data": {"edgeType": "choice", "choiceIndex": 1}},
            {"id": "e3", "source": "B", "target": "C", "data": {"edgeType": "choice", "choiceIndex": 5}},
            {"id": "e4", "source": "B", "target": "C", "data": {"edgeType": "choice"}},
            {"id": "e5", "source": "B", "target": "A"},
            {"id": "e6", "source": "C", "target": "A", "data": {"edgeType": "success"}},
            {"id": "e7", "source": "C", "target": "B", "data": {"edgeType": "failure"}},
            {"id": "e8", "source": "GONE", "target": "A"},
        ]
        a, b, c = json.loads(GraphConversionService.graph_to_unity_json(nodes, edges))["nodes"]

        assert a["nextNode"] == "B"
        assert "nextNode" not in b
        assert [choice["targetNode"] for choice in b["choices"]] == ["END", "C"]
        assert (c["successNode"], c["failureNode"]) == ("A", "B")
        assert "nextNode" not in c


@pytest.mark.unit
class TestUnityJsonToGraph:
    """Le graphe que lisent la validation par lot et les essais A/B."""

    def test_choice_and_next_node_become_links(self):
        dialogue = [
            {"id": "START", "line": "Bonjour !", "choices": [{"text": "Oui", "targetNode": "NODE_1"}]},
            {"id": "NODE_1", "line": "Suite", "nextNode": "END"},
        ]
        nodes, edges = GraphConversionService.unity_json_to_graph(json.dumps(dialogue))
        assert [node["id"] for node in nodes] == ["START", "NODE_1"]
        assert [(edge["source"], edge["target"]) for edge in edges] == [("START", "NODE_1"), ("NODE_1", "END")]

    def test_scene_without_reply_is_an_empty_graph(self):
        assert GraphConversionService.unity_json_to_graph("[]") == ([], [])

    @pytest.mark.parametrize("content", ["{ invalid json }", '{"title": "x"}', '{"nodes": {}}'])
    def test_unreadable_content_is_refused(self, content: str):
        with pytest.raises(ValueError):
            GraphConversionService.unity_json_to_graph(content)
