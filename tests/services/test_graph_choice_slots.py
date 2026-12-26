"""Comptes de ``services/graph_choice_slots.py`` : issue visée, fin voulue (story 20.8 lot B)."""
from __future__ import annotations

from typing import Any, Dict

import pytest

from services.graph_choice_slots import (
    count_generation_calls,
    count_open_slots,
    count_parent_open_slots,
    is_intended_end,
    outcome_already_written,
    requested_test_outcomes,
    split_test_node_id,
)

_TEST = "Raison+Rhétorique:8"


def _tested_choice(**outcomes: str) -> Dict[str, Any]:
    """Réponse à test avec les issues données."""
    return {"text": "Convaincre", "test": _TEST, "targetNode": "END", **outcomes}


def test_requested_outcomes_all_open_without_target() -> None:
    """Sans issue visée : toutes les issues vides, ``END`` compris."""
    choice = _tested_choice(testSuccessNode="NODE_S", testFailureNode="END")
    assert requested_test_outcomes(choice) == ["critical-failure", "failure", "critical-success"]


@pytest.mark.parametrize(
    ("target", "expected"),
    [("failure", ["failure"]), ("success", []), ("critical-success", ["critical-success"])],
)
def test_requested_outcomes_single_target(target: str, expected: list[str]) -> None:
    """Issue visée : elle seule si elle est encore à écrire, rien si elle l'est déjà."""
    choice = _tested_choice(testSuccessNode="NODE_S", testFailureNode="END")
    assert requested_test_outcomes(choice, target) == expected


def test_count_generation_calls_single_outcome() -> None:
    """Un test à 0/4 : 4 appels, une issue visée : 1 appel, déjà écrite : 0."""
    content = {"speaker": "PNJ", "line": "Q", "choices": [_tested_choice(testSuccessNode="NODE_S")]}
    common = {
        "parent_node_id": "NODE_P",
        "parent_node_content": content,
        "target_choice_index": 0,
        "generate_all_choices": False,
    }
    assert count_generation_calls(**common) == 3
    assert count_generation_calls(**common, target_outcome="failure") == 1
    assert count_generation_calls(**common, target_outcome="success") == 0


def test_count_generation_calls_test_bar_single_outcome() -> None:
    """Depuis la barre de test, l'issue visée est lue sur la réponse du dialogue."""
    dialogue_nodes = [{"id": "NODE_P", "choices": [_tested_choice()]}]
    assert (
        count_generation_calls(
            parent_node_id="test-node-NODE_P-choice-0",
            parent_node_content={"test": _TEST},
            target_choice_index=None,
            generate_all_choices=False,
            dialogue_nodes=dialogue_nodes,
            target_outcome="critical-failure",
        )
        == 1
    )


def test_intended_end_out_of_batch() -> None:
    """Une réponse en fin voulue est sautée par le lot de choix."""
    end = {"text": "Partir", "targetNode": "END", "intendedEnd": True}
    open_choice = {"text": "Rester", "targetNode": "END"}
    assert is_intended_end(end)
    assert count_open_slots(end) == 0
    assert count_parent_open_slots({"choices": [end, open_choice]}) == 1


def test_intended_end_ignored_on_tested_choice_and_default_end() -> None:
    """Une réponse à test n'a pas de fin voulue ; ``END`` posé par défaut reste à écrire."""
    tested = {**_tested_choice(), "intendedEnd": True}
    assert not is_intended_end(tested)
    assert count_open_slots(tested) == 4
    assert count_open_slots({"text": "Partir", "targetNode": "END"}) == 1


def test_outcome_already_written_names_outcome() -> None:
    """Le refus nomme l'issue avec le libellé du board."""
    assert "É. CRIT" in outcome_already_written("critical-failure")


@pytest.mark.parametrize(
    ("node_id", "expected"),
    [
        ("test-node-NODE_P-choice-0", ("NODE_P", 0)),
        ("test-node-node-choice-porte-choice-1", ("node-choice-porte", 1)),
        ("test-node-NODE_P", None),
        ("test-node-NODE_P-choice--1", None),
        ("NODE_P-choice-0", None),
    ],
)
def test_split_test_node_id_cuts_on_last_separator(node_id: str, expected: Any) -> None:
    """L'id du nœud de dialogue peut contenir ``-choice-`` : seul le dernier sépare l'index."""
    assert split_test_node_id(node_id) == expected
