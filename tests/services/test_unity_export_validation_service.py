"""Tests Story 5.3 — pipeline validation export unifié (FR51)."""
from __future__ import annotations

from typing import Any, Dict, List

import pytest
from services.dialogue_flag_reference_validation import analyze_dialogue_flag_references
from services.unity_export_validation_service import validate_unity_export_document

_VALID_NODE = {
    "id": "node-a1b2c3d4e5f6789012345678abcdef01",
    "line": "Bonjour",
    "speaker": "PNJ",
    "choices": [{"choiceId": "c1", "text": "OK", "targetNode": "END"}],
}


def _minimal_document(**extra: Any) -> Dict[str, Any]:
    doc: Dict[str, Any] = {
        "schemaVersion": "1.2.0",
        "nodes": [_VALID_NODE, {"id": "END", "line": ""}],
    }
    doc.update(extra)
    return doc


@pytest.mark.unit
class TestRepPalierBlockingValidation:
    """AC #1 — RepPalier dans dialogueFlags bloque la validation."""

    def test_rep_palier_flag_makes_document_invalid(self):
        doc = _minimal_document(
            dialogueFlags=[
                {"flagId": "RepPalierHostilite", "type": "enum", "initialValue": "neutre"}
            ]
        )
        result = validate_unity_export_document(doc)
        assert result.is_valid is False
        codes = [e["code"] for e in result.errors_structured]
        assert "reputation_palier_runtime_only" in codes


@pytest.mark.unit
class TestFrenchSchemaErrorMessages:
    """AC #2 — messages utilisateur en français pour erreurs schéma."""

    def test_missing_choice_id_is_healed_by_normalizer(self):
        doc = {
            "schemaVersion": "1.2.0",
            "nodes": [
                {
                    "id": "node-b2c3d4e5f678901234567890abcdef12",
                    "line": "Choix sans id",
                    "speaker": "PNJ",
                    "choices": [{"text": "Accepter", "targetNode": "END"}],
                },
                {"id": "END", "line": ""},
            ],
        }
        result = validate_unity_export_document(doc)
        assert result.is_valid is True
        choice = doc["nodes"][0]["choices"][0]
        assert choice.get("choiceId")


@pytest.mark.unit
class TestGddThresholdWarnings:
    """AC #5 — avertissements non bloquants seuils GDD."""

    def test_validation_warns_when_flag_count_exceeds_gdd_threshold(self):
        flags: List[Dict[str, Any]] = [
            {"flagId": f"flag_conv_{i}", "type": "bool", "initialValue": False}
            for i in range(11)
        ]
        doc = _minimal_document(dialogueFlags=flags)
        result = validate_unity_export_document(doc)
        assert result.is_valid is True
        assert result.warnings
        assert any("10" in w["message"] or "conversationnel" in w["message"].lower() for w in result.warnings)

    def test_validation_warns_when_counter_count_exceeds_gdd_threshold(self):
        flags = [
            {"flagId": f"ctr_{i}", "type": "compteur", "initialValue": 0}
            for i in range(4)
        ]
        doc = _minimal_document(dialogueFlags=flags)
        result = validate_unity_export_document(doc)
        assert result.is_valid is True
        assert any("compteur" in w["message"].lower() for w in result.warnings)

    def test_validation_warns_when_node_count_exceeds_maintainability_threshold(self):
        nodes = [_VALID_NODE]
        nodes.extend(
            {"id": f"node-extra-{i:04d}", "line": f"L{i}", "nextNode": "END"}
            for i in range(1000)
        )
        nodes.append({"id": "END", "line": ""})
        doc = {"schemaVersion": "1.2.0", "nodes": nodes}
        result = validate_unity_export_document(doc)
        assert result.is_valid is True
        assert any("1000" in w["message"] for w in result.warnings)


@pytest.mark.unit
def test_lowercase_catalog_flag_set_by_a_choice_effect_is_accepted() -> None:
    """Le geste proposé quand « Flag posé » refuse un flag en minuscules (story 11.3) : export et Santé l'acceptent."""
    flag_id = "Flag_porte_ouverte"
    document = _minimal_document(dialogueFlags=[{"flagId": flag_id, "type": "bool", "initialValue": False}])
    document["nodes"] = [
        {
            **_VALID_NODE,
            "choices": [
                {
                    "choiceId": "c1",
                    "text": "Ouvrir la porte.",
                    "targetNode": "END",
                    "choiceEffects": [{"kind": "set_bool", "flagId": flag_id, "value": True}],
                }
            ],
        },
        {"id": "END", "line": ""},
    ]

    result = validate_unity_export_document(document)
    references = analyze_dialogue_flag_references(document, catalog_flag_ids=frozenset({flag_id}))

    assert result.errors_structured == []
    assert result.is_valid is True
    assert references.errors == []

    del document["dialogueFlags"]
    undeclared = analyze_dialogue_flag_references(document, catalog_flag_ids=frozenset({flag_id}))
    assert validate_unity_export_document(document).is_valid is True
    assert "Flags du dialogue" in undeclared.errors[0].message
