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

# Libellés du board ``Graphe`` (miroir ``SCRIPT_OUTCOME_LABELS`` de ``frontend/src/utils/scriptPath.ts``).
_OUTCOME_LABELS: Dict[str, str] = {
    "critical-failure": "É. CRIT",
    "failure": "ÉCHEC",
    "success": "RÉUSSITE",
    "critical-success": "R. CRIT",
}

# Fin voulue (story 20.8 lot B) : métadonnée d'éditeur sur une réponse sans test, retirée à l'export.
INTENDED_END_FIELD = "intendedEnd"

NO_REPLY_TO_CONTINUE = "Cette réplique n'a aucune réponse : rien à générer."
ALL_OUTCOMES_WRITTEN = (
    "Les quatre issues de ce test sont déjà écrites : rien à générer. "
    "Pour en réécrire une, supprimer sa réplique, puis relancer."
)

TARGET_OUTCOME_WITHOUT_TEST = (
    "Une issue ne se demande que pour une réponse à test : cette réponse n'en a pas."
)


class NothingToGenerateError(ValueError):
    """La demande n'a aucune suite à écrire : rien n'est envoyé au modèle, ce n'est pas un échec."""

    code = "NOTHING_TO_GENERATE"


def outcome_already_written(outcome: str) -> str:
    """Message du refus d'une issue visée déjà écrite."""
    label = _OUTCOME_LABELS.get(outcome, outcome)
    return (
        f"L'issue {label} de ce test est déjà écrite : rien à générer. "
        "Pour la réécrire, supprimer sa réplique, puis relancer."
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


def choice_is_empty(choice: Mapping[str, Any]) -> bool:
    """Vrai si la réponse n'a pas de texte. Miroir front : ``choiceIsEmpty`` (``scriptPath.ts``)."""
    text = choice.get("text")
    return not (isinstance(text, str) and text.strip())


def choice_is_unwritten(choice: Mapping[str, Any]) -> bool:
    """Vrai si l'auteur n'a rien mis derrière cette réponse : ni texte, ni suite, ni issue.

    ``END`` n'est pas une suite : l'éditeur l'écrit sur toute réponse sans cible. Une condition ou
    un effet posé sur elle ne compte pas non plus : le joueur n'aurait qu'un bouton vide.
    """
    if not choice_is_empty(choice) or not _is_open_target(choice.get("targetNode")):
        return False
    return not choice_has_test(choice) or len(open_test_outcomes(choice)) == len(TEST_OUTCOMES)


def requested_test_outcomes(
    choice: Mapping[str, Any], target_outcome: Optional[str] = None
) -> List[str]:
    """Issues qu'une demande écrit : toutes les vides, ou la seule visée si elle l'est encore."""
    open_outcomes = open_test_outcomes(choice)
    if target_outcome is None:
        return open_outcomes
    return [target_outcome] if target_outcome in open_outcomes else []


def is_intended_end(choice: Mapping[str, Any]) -> bool:
    """Vrai si l'auteur a dit que cette réponse termine la scène (sans test, sans suite écrite)."""
    return (
        choice.get(INTENDED_END_FIELD) is True
        and not choice_has_test(choice)
        and _is_open_target(choice.get("targetNode"))
    )


def count_open_slots(choice: Mapping[str, Any]) -> int:
    """Nombre de nœuds qu'un lot écrit sous ce choix (un appel LLM chacun)."""
    if not _is_open_target(choice.get("targetNode")):
        return 0
    if choice_has_test(choice):
        return len(open_test_outcomes(choice))
    if is_intended_end(choice):
        return 0
    return 1


def count_parent_open_slots(parent_node_content: Dict[str, Any]) -> int:
    """Nombre de nœuds qu'un lot de choix écrit sous ce parent."""
    choices = parent_node_content.get("choices") or []
    return sum(count_open_slots(c) for c in choices if isinstance(c, dict))


def split_test_node_id(node_id: str) -> Optional[Tuple[str, int]]:
    """``test-node-<dialogue>-choice-<i>`` → (id du nœud de dialogue, index du choix).

    Découpé sur le dernier ``-choice-`` : l'id du nœud de dialogue peut en contenir un.
    """
    if not node_id.startswith("test-node-"):
        return None
    dialogue_node_id, separator, index = node_id[len("test-node-"):].rpartition("-choice-")
    if not separator or not dialogue_node_id or not index.isdigit():
        return None
    return dialogue_node_id, int(index)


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
    target_outcome: Optional[str] = None,
) -> int:
    """Appels LLM (un par nœud) d'une demande ``generate-node`` ; 0 s'il n'y a rien à écrire.

    Même aiguillage que ``GraphNodeOrchestrator`` : lot, barre de test, choix visé, suite.
    ``target_outcome`` réduit un choix testé à cette seule issue.
    """
    if generate_all_choices:
        return count_parent_open_slots(parent_node_content)
    choices = parent_node_content.get("choices") or []
    if not choices:
        if split_test_node_id(parent_node_id) and parent_node_content.get("test"):
            choice = read_test_node_choice(parent_node_id, parent_node_content, dialogue_nodes)
            return len(requested_test_outcomes(choice, target_outcome))
        return 1
    if target_choice_index is not None and 0 <= target_choice_index < len(choices):
        if choice_has_test(choices[target_choice_index]):
            return len(requested_test_outcomes(choices[target_choice_index], target_outcome))
    return 1
