"""Tests unity_export_normalizer (Epic 5 retro T1)."""
from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest

from services.unity_schema_validator import validate_unity_json_structured
from services.unity_document_format import UNITY_SCHEMA_VERSION
from services.unity_export_normalizer import (
    EDITOR_ONLY_CHOICE_FIELDS,
    EDITOR_ONLY_DOCUMENT_FIELDS,
    EDITOR_ONLY_NODE_FIELDS,
    normalize_unity_export_document,
)
from services.unity_export_validation_service import validate_unity_export_document

_TEST = "Raison+Rhétorique:8"

_E2E_FIXTURE = {
    "schemaVersion": "1.1.0",
    "nodes": [
        {
            "id": "node-root",
            "speaker": "Mobile",
            "line": "Fixture mobile responsive",
            "choices": [
                {
                    "choiceId": "mobile_go_end",
                    "text": "Continuer",
                    "condition": "",
                    "influenceDelta": None,
                    "respectDelta": None,
                    "targetNode": "node-end",
                },
                {
                    "choiceId": "__idx_1",
                    "text": "",
                    "condition": "",
                    "influenceDelta": None,
                    "respectDelta": None,
                },
            ],
            "title": "",
        },
        {"id": "node-end", "speaker": "Mobile", "line": "Fin mobile"},
    ],
}


def _document_with_condition(condition: str) -> dict:
    return {
        "schemaVersion": "1.2.0",
        "nodes": [
            {
                "id": "START",
                "line": "Rencontre",
                "choices": [
                    {
                        "choiceId": "c0",
                        "text": "Suite",
                        "targetNode": "END",
                        "condition": condition,
                    }
                ],
            }
        ],
    }


class TestUnityExportNormalizer:
    """Normalisation export Unity."""

    def test_strips_placeholder_choices_and_null_fields(self) -> None:
        normalized = normalize_unity_export_document(_E2E_FIXTURE)
        root = normalized["nodes"][0]
        assert len(root["choices"]) == 1
        choice = root["choices"][0]
        assert choice["choiceId"] == "mobile_go_end"
        assert "influenceDelta" not in choice
        assert "respectDelta" not in choice
        assert "condition" not in choice
        assert "title" not in root

    def test_e2e_fixture_valid_after_normalization(self) -> None:
        result = validate_unity_export_document(copy.deepcopy(_E2E_FIXTURE))
        assert result.is_valid is True
        assert result.error_count == 0

    @pytest.mark.parametrize("choice_id", ["choice_node-root_1", "__idx_1"])
    @pytest.mark.parametrize("fields", [{}, {"test": _TEST}, {"test": _TEST, "testSuccessNode": "END"}])
    def test_a_choice_nobody_wrote_is_not_exported(self, choice_id: str, fields: dict) -> None:
        """Régression : « + Réponse » laissée vide (id ``choice_…``, cible ``END``) partait en bouton vide."""
        document = copy.deepcopy(_E2E_FIXTURE)
        empty = {"choiceId": choice_id, "text": "", "targetNode": "END", **fields}
        document["nodes"][0]["choices"][1] = empty

        exported = normalize_unity_export_document(document)
        saved = normalize_unity_export_document(document, keep_author_input=True)

        assert [c["choiceId"] for c in exported["nodes"][0]["choices"]] == ["mobile_go_end"]
        assert saved["nodes"][0]["choices"][1] == empty

    @pytest.mark.parametrize("choice_id", ["choice_node-root_1", "__idx_1"])
    @pytest.mark.parametrize(
        "written",
        [
            {"targetNode": "node-end"},
            {"targetNode": "END", "test": _TEST, "testSuccessNode": "node-end"},
        ],
    )
    def test_an_empty_choice_that_leads_somewhere_is_exported(self, choice_id: str, written: dict) -> None:
        """Régression : l'issue écrite d'une réponse encore sans texte sortait du jeu sans rien dire."""
        document = copy.deepcopy(_E2E_FIXTURE)
        choice = {"choiceId": choice_id, "text": "", **written}
        document["nodes"][0]["choices"][1] = choice

        exported = normalize_unity_export_document(document)

        assert exported["nodes"][0]["choices"][1] == choice

    def test_on_disk_e2e_mobile_fixture_when_present(self) -> None:
        path = (
            Path(__file__).resolve().parents[2]
            / "Assets"
            / "Dialogue"
            / "e2e-mobile-epic17-w1-43996e02b09364608741.json"
        )
        if not path.is_file():
            pytest.skip("fixture e2e mobile absente")
        raw = json.loads(path.read_text(encoding="utf-8"))
        result = validate_unity_export_document(raw)
        assert result.is_valid is True, result.errors

    def test_generated_start_dialogue_valid_after_normalization(self) -> None:
        """Régression : génération graphe START + choix test sans choiceId/targetNode."""
        from tests.fixtures.unity_post_generation import RAW_POST_GENERATION_DOCUMENT

        doc = copy.deepcopy(RAW_POST_GENERATION_DOCUMENT)
        result = validate_unity_export_document(doc)
        assert result.is_valid is True, result.errors
        choice = doc["nodes"][0]["choices"][0]
        assert choice["choiceId"] == "choice_START_0"
        assert choice["targetNode"] == "END"
        assert choice["test"] == "Volonté+Adaptabilité:12"

    def test_normalizes_lowercase_consequences_flag(self) -> None:
        """Régression : flags LLM en camelCase/minuscules → SCREAMING_SNAKE_CASE."""
        from tests.fixtures.unity_post_generation import RAW_POST_GENERATION_NODE

        doc = {
            "schemaVersion": "1.2.0",
            "nodes": [
                {
                    "id": "START",
                    "line": "Rencontre",
                    "consequences": dict(RAW_POST_GENERATION_NODE["consequences"]),
                }
            ],
        }
        result = validate_unity_export_document(doc)
        assert result.is_valid is True, result.errors
        assert doc["nodes"][0]["consequences"]["flag"] == "FLAG_RENCONTRE_VALKAZER_INIT"

    def test_flag_accents_are_transliterated_not_erased(self) -> None:
        """Régression golden 20.1 : une lettre accentuée devient sa lettre de base.

        Avant : ``RéparationImparfaite`` → ``R_PARATIONIMPARFAITE`` (lettre effacée).
        """
        doc = {
            "schemaVersion": "1.2.0",
            "nodes": [
                {
                    "id": "START",
                    "line": "Rencontre",
                    "consequences": {"flag": "Grish_Allié_et_Accord_Forgé"},
                    "choices": [
                        {
                            "choiceId": "c0",
                            "text": "Suite",
                            "targetNode": "END",
                            "condition": "NOT RéparationImparfaite",
                        }
                    ],
                }
            ],
        }
        result = validate_unity_export_document(doc)
        assert result.is_valid is True, result.errors
        node = doc["nodes"][0]
        assert node["consequences"]["flag"] == "GRISH_ALLIE_ET_ACCORD_FORGE"
        assert node["choices"][0]["condition"] == "NOT REPARATIONIMPARFAITE"

    @pytest.mark.parametrize(
        "condition",
        [
            "startState==1",
            "startState == 1",
            "startState!=0",
            "reputation>=3",
            "reputation<3",
            "NOT startState==1",
            "flagA&&flagB",
        ],
    )
    def test_comparison_stays_a_comparison_with_or_without_spaces(
        self, condition: str
    ) -> None:
        """Régression : ``startState==1`` devenait le flag ``STARTSTATE_1``."""
        exported = normalize_unity_export_document(_document_with_condition(condition))

        assert exported["nodes"][0]["choices"][0]["condition"] == condition

    @pytest.mark.parametrize(
        "condition", ["startState==1", "flag_rencontre", "NOT RéparationImparfaite"]
    )
    def test_save_keeps_the_condition_as_typed(self, condition: str) -> None:
        """L'enregistrement ne réécrit pas la saisie de l'auteur ; l'export normalise."""
        saved = normalize_unity_export_document(
            _document_with_condition(condition), keep_author_input=True
        )

        assert saved["nodes"][0]["choices"][0]["condition"] == condition

    def test_removes_empty_visibility_conditions_blocks(self) -> None:
        """Régression : formulaire graphe sans condition ne persiste pas un bloc vide."""
        doc = {
            "schemaVersion": "1.2.0",
            "nodes": [
                {
                    "id": "START",
                    "line": "Hello",
                    "visibilityConditions": {"items": []},
                    "choices": [
                        {
                            "choiceId": "go",
                            "text": "Go",
                            "targetNode": "END",
                            "visibilityConditions": {"items": []},
                        }
                    ],
                }
            ],
        }
        result = validate_unity_export_document(doc)
        assert result.is_valid is True, result.errors
        node = doc["nodes"][0]
        assert "visibilityConditions" not in node
        assert "visibilityConditions" not in node["choices"][0]

    def test_choices_within_limit_passes_without_cutscene(self) -> None:
        """Régression : 5 choix hors cutscene ne doit pas être rejeté (max 8)."""
        doc = {
            "schemaVersion": "1.2.0",
            "nodes": [
                {
                    "id": "START",
                    "line": "Hello",
                    "choices": [
                        {
                            "choiceId": f"choice_START_{idx}",
                            "text": f"Choice {idx}",
                            "targetNode": "END",
                        }
                        for idx in range(5)
                    ],
                }
            ],
        }
        valid, errors = validate_unity_json_structured(doc)
        assert valid is True
        assert errors == []

    def test_choices_too_long_in_cutscene_is_actionable(self) -> None:
        """Régression UX : maxItems cutscene ne doit pas dumper tout le tableau JSON."""
        doc = {
            "schemaVersion": "1.2.0",
            "nodes": [
                {
                    "id": "START",
                    "line": "Hello",
                    "cutsceneMode": True,
                    "choices": [
                        {
                            "choiceId": f"choice_START_{idx}",
                            "text": f"Choice {idx}",
                            "targetNode": "END",
                        }
                        for idx in range(5)
                    ],
                }
            ],
        }
        valid, errors = validate_unity_json_structured(doc)
        assert valid is False
        assert errors[0]["code"] == "schema_max_items"
        assert errors[0]["path"] == "nodes.0.choices"
        assert errors[0]["message"] == "Trop de choix : maximum 4 choix autorisés en mode cutscene."
        assert "choice_START_0" not in errors[0]["message"]


def _document_with_editor_fields() -> dict:
    """Dialogue enregistré portant chaque champ d'éditeur, à son étage.

    Écrits en toutes lettres : tirés des listes ``EDITOR_ONLY_*_FIELDS``, un champ qui en sort
    par erreur sortirait aussi du test.
    """
    return {
        "schemaVersion": UNITY_SCHEMA_VERSION,
        "scene": {"brief": "Une taverne."},
        "nodes": [
            {
                "id": "START",
                "speaker": "PNJ",
                "displayName": "Adieux",
                "line": "Adieu.",
                "contextGddContentFingerprint": "9c1f",
                "contextGddHash": "a41b",
                "gddContextSelectionsSnapshot": {"characters_full": ["Uresaïr"]},
                "lastGenerationInstructions": "Plus sec.",
                "regenerationHistory": [{"timestamp": "2026-11-20T10:00:00Z"}],
                "status": "pending",
                "tag": "acte 1",
                "choices": [
                    {
                        "choiceId": "c1",
                        "text": "Je m'en vais",
                        "targetNode": "END",
                        "intendedEnd": True,
                    },
                ],
            }
        ],
    }


def test_editor_fields_do_not_leave_in_the_export_copy() -> None:
    """Rien de ce que l'éditeur écrit pour lui-même ne part dans le jeu, le reste oui."""
    exported = normalize_unity_export_document(_document_with_editor_fields())

    assert exported == {
        "schemaVersion": UNITY_SCHEMA_VERSION,
        "nodes": [
            {
                "id": "START",
                "speaker": "PNJ",
                "displayName": "Adieux",
                "line": "Adieu.",
                "choices": [{"choiceId": "c1", "text": "Je m'en vais", "targetNode": "END"}],
            }
        ],
    }
    assert validate_unity_export_document(_document_with_editor_fields()).is_valid


def test_editor_fields_stay_in_the_saved_document() -> None:
    """À l'enregistrement, l'éditeur retrouve tous ses champs."""
    saved = normalize_unity_export_document(
        _document_with_editor_fields(), keep_author_input=True
    )

    assert saved == _document_with_editor_fields()


def test_unity_schema_ignores_every_editor_field() -> None:
    """Le schéma partagé avec Unity ne déclare, donc n'exige, aucun champ d'éditeur."""
    schema = json.loads(
        (Path(__file__).resolve().parents[2] / "docs/resources/dialogue-format.schema.json").read_text(
            encoding="utf-8"
        )
    )
    node = schema["properties"]["nodes"]["items"]
    choice = node["properties"]["choices"]["items"]

    for level, fields in (
        (schema, EDITOR_ONLY_DOCUMENT_FIELDS),
        (node, EDITOR_ONLY_NODE_FIELDS),
        (choice, EDITOR_ONLY_CHOICE_FIELDS),
    ):
        assert not fields & set(level["properties"])
        assert not fields & set(level["required"])


def _tested_choice(**fields: object) -> dict:
    return {
        "schemaVersion": UNITY_SCHEMA_VERSION,
        "nodes": [
            {
                "id": "START",
                "line": "Bonjour",
                "choices": [
                    {"choiceId": "c1", "text": "Convaincre", "test": _TEST, **fields}
                ],
            }
        ],
    }


@pytest.mark.parametrize("target", [{}, {"targetNode": ""}, {"targetNode": None}])
def test_saving_does_not_add_end_to_a_tested_choice(target: dict) -> None:
    """Ses quatre issues mènent une réponse testée : l'enregistrement n'invente pas de cible."""
    saved = normalize_unity_export_document(_tested_choice(**target), keep_author_input=True)
    exported = normalize_unity_export_document(_tested_choice(**target))

    assert "targetNode" not in saved["nodes"][0]["choices"][0]
    # Le champ reste requis par le schéma Unity : la copie du jeu le porte.
    assert exported["nodes"][0]["choices"][0]["targetNode"] == "END"
