"""Nœuds qu'une demande de génération écrit sous un parent : ce qu'elle appelle, donc paie.

La génération, l'estimation de coût et le contrôle de budget comptent tous ici.
Miroir front : ``frontend/src/utils/graphChoiceLabels.ts``.
"""
from __future__ import annotations

from typing import Any, Dict, List, Mapping, Optional, Tuple

# (champ du choix, nom de l'issue)
TEST_OUTCOMES: Tuple[Tuple[str, str], ...] = (
    ("testCriticalFailureNode", "critical-failure"),
    ("testFailureNode", "failure"),
    ("testSuccessNode", "success"),
    ("testCriticalSuccessNode", "critical-success"),
)

# Champ du TestNode (copie côté canvas) → champ du choix.
_TEST_NODE_FIELDS: Tuple[Tuple[str, str], ...] = (
    ("criticalFailureNode", "testCriticalFailureNode"),
    ("failureNode", "testFailureNode"),
    ("successNode", "testSuccessNode"),
    ("criticalSuccessNode", "testCriticalSuccessNode"),
)

ALL_OUTCOMES_WRITTEN = (
    "Les quatre issues de ce test sont déjà écrites : rien à générer. "
    "Pour en réécrire une, supprimez son nœud puis relancez."
)


def _is_open_target(target: Any) -> bool:
    """Vrai si la cible reste à écrire (absente, vide ou placeholder ``END``)."""
    return not target or target == "END"


def choice_has_test(choice: Mapping[str, Any]) -> bool:
    """Vrai si le choix porte un test d'attribut non vide."""
    value = choice.get("test")
    return value is not None and (not isinstance(value, str) or bool(value.strip()))


def open_test_outcomes(choice: Mapping[str, Any]) -> List[str]:
    """Noms des issues de test sans nœud écrit."""
    return [name for field, name in TEST_OUTCOMES if _is_open_target(choice.get(field))]


def count_open_slots(choice: Mapping[str, Any]) -> int:
    """Nombre de nœuds qu'un lot écrit sous ce choix (un appel LLM chacun)."""
    if not _is_open_target(choice.get("targetNode")):
        return 0
    if choice_has_test(choice):
        return len(open_test_outcomes(choice))
    return 1


def count_parent_open_slots(parent_node_content: Dict[str, Any]) -> int:
    """Nombre de nœuds qu'un lot de choix écrit sous ce parent."""
    choices = parent_node_content.get("choices") or []
    return sum(count_open_slots(c) for c in choices if isinstance(c, dict))


def split_test_node_id(node_id: str) -> Optional[Tuple[str, int]]:
    """``test-node-<dialogue>-choice-<i>`` → (id du nœud de dialogue, index du choix)."""
    if not node_id.startswith("test-node-"):
        return None
    parts = node_id[len("test-node-"):].split("-choice-")
    if len(parts) != 2:
        return None
    try:
        return parts[0], int(parts[1])
    except ValueError:
        return None


def read_test_node_choice(
    test_node_id: str,
    test_node_content: Mapping[str, Any],
    dialogue_nodes: Optional[List[Dict[str, Any]]],
) -> Mapping[str, Any]:
    """Choix testé par une barre : lu sur son nœud de dialogue, sinon sur la copie du TestNode."""
    ref = split_test_node_id(test_node_id)
    if ref:
        dialogue_node_id, choice_index = ref
        for node in dialogue_nodes or []:
            if str(node.get("id")) != dialogue_node_id:
                continue
            choices = node.get("choices") or []
            if 0 <= choice_index < len(choices):
                return choices[choice_index]
    return {
        choice_field: test_node_content.get(node_field)
        for node_field, choice_field in _TEST_NODE_FIELDS
    }


def count_generation_calls(
    *,
    parent_node_id: str,
    parent_node_content: Dict[str, Any],
    target_choice_index: Optional[int],
    generate_all_choices: bool,
    dialogue_nodes: Optional[List[Dict[str, Any]]] = None,
) -> int:
    """Appels LLM (un par nœud) d'une demande ``generate-node`` ; 0 s'il n'y a rien à écrire.

    Même aiguillage que ``GraphNodeOrchestrator`` : lot, barre de test, choix visé, suite.
    """
    if generate_all_choices:
        return count_parent_open_slots(parent_node_content)
    choices = parent_node_content.get("choices") or []
    if not choices:
        if split_test_node_id(parent_node_id) and parent_node_content.get("test"):
            choice = read_test_node_choice(parent_node_id, parent_node_content, dialogue_nodes)
            return len(open_test_outcomes(choice))
        return 1
    if target_choice_index is not None and 0 <= target_choice_index < len(choices):
        if choice_has_test(choices[target_choice_index]):
            return len(open_test_outcomes(choices[target_choice_index]))
    return 1
