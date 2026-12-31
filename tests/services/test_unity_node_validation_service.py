"""Tests pour services/unity_node_validation_service.py."""
from __future__ import annotations

import pytest

from services.generation_stream import UNUSABLE_ANSWER_MESSAGE
from services.unity_node_validation_service import (
    UnityNodeValidationError,
    find_off_catalog_tests,
    validate_choice_count,
    validate_enriched_node,
    validate_enriched_nodes,
)


def test_validate_choice_count_free_rejects_single_choice() -> None:
    """Mode libre : un seul choix doit échouer."""
    with pytest.raises(UnityNodeValidationError, match="1 réponse au lieu de 2 à 8"):
        validate_choice_count([{"text": "A"}], max_choices=None, choices_mode="free")


def test_validate_choice_count_capped_allows_single_choice() -> None:
    """Mode capped : un choix sous le plafond est accepté."""
    validate_choice_count([{"text": "A"}], max_choices=3, choices_mode="capped")


def test_validate_enriched_nodes_detects_duplicate_ids() -> None:
    """IDs dupliqués détectés comme par UnityJsonRenderer."""
    nodes = [
        {"id": "A", "line": "x", "choices": [{"text": "c", "targetNode": "END"}]},
        {"id": "A", "line": "y"},
    ]
    with pytest.raises(UnityNodeValidationError, match=UNUSABLE_ANSWER_MESSAGE):
        validate_enriched_nodes(nodes)


def test_validate_enriched_node_leaf_requires_no_choices() -> None:
    """Feuille max_choices=0 : pas de branche."""
    node = {
        "id": "LEAF",
        "line": "Fin",
        "choices": [{"text": "x", "targetNode": "END"}],
    }
    with pytest.raises(UnityNodeValidationError, match="1 réponse au lieu de zéro"):
        validate_enriched_node(node, max_choices=0, choices_mode="capped")


def test_validate_enriched_node_accepts_valid_start() -> None:
    """Nœud START minimal valide."""
    node = {
        "id": "START",
        "line": "Bonjour",
        "choices": [
            {"text": "A", "targetNode": "END"},
            {"text": "B", "targetNode": "END"},
        ],
    }
    validate_enriched_node(node, max_choices=2, choices_mode="capped")


def test_off_catalog_test_names_the_line_and_the_reply() -> None:
    """L'avertissement donne le titre de la réplique et le rang de la réponse, compté à partir de 1."""
    node = {"id": "n1", "title": "Le pacte", "choices": [{"test": "Inconnue+Rhétorique:8"}]}

    warnings = find_off_catalog_tests(node, attribute_ids=frozenset({"Sociabilité"}), skill_ids=frozenset({"Rhétorique"}))

    assert warnings == [
        "« Le pacte », réponse 1 : caractéristique « Inconnue » hors catalogue (test « Inconnue+Rhétorique:8 »)."
    ]
