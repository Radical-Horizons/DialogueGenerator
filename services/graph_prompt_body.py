"""Corps du prompt d'une suite du graphe : historique, réponse du joueur, issue d'un test, consignes.

Une seule écriture pour ce que la génération envoie (``GraphNodeOrchestrator``, lot, issues de test) et
pour ce que l'auteur voit avant d'envoyer (aperçu, estimation, contrôle de budget) : l'aperçu
construisait le sien, sans les contraintes de génération ni la réponse visée (2026-12-30).
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple

from constants import PlayableCharacters
from services.dialogue_dramatic_progression import (
    DEFAULT_NODE_SCENE_INSTRUCTIONS,
    compose_generation_instructions,
)
from services.dialogue_path_context import (
    DialoguePathStep,
    ancestor_path_node_ids,
    build_ancestor_path_steps,
    build_enriched_generation_prompt,
    format_dialogue_reference,
    format_generation_prompt,
    format_path_history_lines,
    infer_child_generation_depth,
)
from services.graph_choice_slots import (
    TEST_OUTCOMES,
    choice_has_test,
    count_open_slots,
    read_test_node_choice,
    requested_test_outcomes,
    split_test_node_id,
)
from services.unity_node_validation_service import ChoicesMode, infer_choices_mode

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class OutcomeBrief:
    """Ce que le prompt dit d'une issue de test."""

    name: str
    label: str
    description: str


def read_test_difficulty(test: str) -> int:
    """DD d'un test ``Attribut+Compétence:DD`` ; 8 s'il est illisible."""
    _attribute, _separator, difficulty = test.partition(":")
    try:
        return int(difficulty)
    except ValueError:
        logger.warning("DD illisible dans le test %s : 8 par défaut", test)
        return 8


def outcome_briefs(test: str) -> List[OutcomeBrief]:
    """Les quatre issues d'un test, dans l'ordre où elles s'écrivent."""
    dd = read_test_difficulty(test)
    return [
        OutcomeBrief(
            "critical-failure",
            "Échec critique",
            f"Le joueur a échoué de manière critique (score < {dd} - 5). La réponse doit être très négative avec des conséquences graves.",
        ),
        OutcomeBrief(
            "failure",
            "Échec",
            f"Le joueur a échoué (score >= {dd} - 5 et < {dd}). La réponse doit être négative avec des conséquences modérées.",
        ),
        OutcomeBrief(
            "success",
            "Réussite",
            f"Le joueur a réussi (score >= {dd} et < {dd} + 5). La réponse doit être positive avec des conséquences favorables.",
        ),
        OutcomeBrief(
            "critical-success",
            "Réussite critique",
            f"Le joueur a réussi de manière exceptionnelle (score >= {dd} + 5). La réponse doit être très positive avec des conséquences exceptionnelles.",
        ),
    ]


def resolve_instructions(raw: Optional[str]) -> str:
    """Consigne de l'auteur nettoyée, ou celle par défaut."""
    return (raw or "").strip() or DEFAULT_NODE_SCENE_INSTRUCTIONS


def resolve_path_steps(
    dialogue_nodes: Optional[List[Dict[str, Any]]], parent_node_id: str
) -> Optional[List[DialoguePathStep]]:
    """Chemin ancêtre complet, si la liste de nœuds est fournie."""
    if not dialogue_nodes:
        return None
    return build_ancestor_path_steps(dialogue_nodes, parent_node_id) or None


def followup_instructions(
    raw_instructions: str,
    path_steps: Optional[List[DialoguePathStep]],
    *,
    max_choices: Optional[int],
    max_depth: Optional[int] = None,
) -> str:
    """Consigne de l'auteur, progression et contraintes d'une suite.

    Args:
        raw_instructions: Consigne résolue (:func:`resolve_instructions`).
        path_steps: Chemin jusqu'à la réplique parente.
        max_choices: 0 = la réplique clôt la scène.
        max_depth: Profondeur d'un arbre planifié ; ``None`` = suite demandée dans le graphe.
    """
    return compose_generation_instructions(
        raw_instructions,
        depth=infer_child_generation_depth(path_steps),
        max_depth=max_depth,
        is_leaf=max_choices == 0,
        interactive=max_depth is None,
    )


def prompt_max_choices(max_choices: Optional[int], choices_mode: ChoicesMode) -> Optional[int]:
    """Plafond de réponses à mettre au prompt : ``None`` en mode libre, 0 reste 0."""
    if max_choices == 0:
        return 0
    return None if choices_mode == "free" else max_choices


def followup_body(
    parent_speaker: str,
    parent_line: str,
    instructions: str,
    choice_text: Optional[str] = None,
    *,
    path_steps: Optional[List[DialoguePathStep]] = None,
    player_choice_label: str = PlayableCharacters.DEFAULT_PLAYER,
) -> str:
    """Corps d'une suite ordinaire : chemin complet, sinon la seule réplique parente."""
    if path_steps:
        return format_generation_prompt(
            path_steps, instructions, choice_text, player_choice_label=player_choice_label
        )
    return build_enriched_generation_prompt(
        nodes=None,
        parent_node_id="",
        parent_speaker=parent_speaker,
        parent_line=parent_line,
        user_instructions=instructions,
        choice_text=choice_text,
        player_choice_label=player_choice_label,
    )


def outcome_body(
    parent_speaker: str,
    parent_line: str,
    instructions: str,
    choice_text: str,
    test: str,
    outcome: OutcomeBrief,
    *,
    path_steps: Optional[Sequence[DialoguePathStep]] = None,
    player_choice_label: str = "PJ",
) -> str:
    """Corps d'une issue de test : historique, réponse testée, résultat, consignes."""
    if path_steps:
        history = "\n".join(format_path_history_lines(list(path_steps), player_choice_label))
        choice_header = "Réponse du joueur (choix testé):"
    else:
        history = f"Contexte précédent:\n{parent_speaker}: {parent_line}"
        choice_header = "Réponse du joueur:"
    return f"""{history}

{choice_header}
{choice_text}

Test d'attribut: {test} (DD={read_test_difficulty(test)})

Résultat du test: {outcome.label}
{outcome.description}

Instructions pour la suite:
{instructions}
"""


def tested_choice_text(
    dialogue_nodes: Optional[List[Dict[str, Any]]], dialogue_node_id: str, choice_index: int
) -> str:
    """Texte du choix testé, lu sur le nœud de dialogue (le TestNode n'en garde qu'une copie)."""
    for node in dialogue_nodes or []:
        if str(node.get("id")) != dialogue_node_id:
            continue
        choices = node.get("choices") or []
        if 0 <= choice_index < len(choices):
            return str(choices[choice_index].get("text") or "")
    return ""


def parent_of_test_node(content: Mapping[str, Any]) -> Tuple[str, str]:
    """Locuteur et réplique du dialogue qui porte une barre de test."""
    return (
        str(content.get("parent_speaker") or content.get("speaker") or "PNJ"),
        str(content.get("parent_line") or content.get("line") or ""),
    )


@dataclass(frozen=True)
class NextPrompt:
    """Corps que la prochaine génération enverrait, et ce qui a servi à l'écrire."""

    body: str
    raw_instructions: str
    """Consigne de l'auteur, ou celle par défaut."""
    instructions: str
    """La même, avec la progression et les contraintes ajoutées."""
    path_steps: Tuple[DialoguePathStep, ...]
    max_choices: Optional[int]
    """Plafond de réponses mis au prompt ; ``None`` = libre."""


@dataclass(frozen=True)
class _Target:
    """Ce que suit la réplique à écrire : une réponse, une issue de test, ou rien."""

    choice_text: Optional[str] = None
    test: Optional[str] = None
    outcome: Optional[str] = None


def _choice_target(choice: Mapping[str, Any], target_outcome: Optional[str]) -> _Target:
    text = str(choice.get("text") or "")
    if not choice_has_test(choice):
        return _Target(choice_text=text)
    outcomes = requested_test_outcomes(choice, target_outcome)
    # Issues déjà écrites : la génération refuserait ; l'aperçu montre alors l'issue demandée.
    outcome = outcomes[0] if outcomes else target_outcome or TEST_OUTCOMES[0][1]
    return _Target(choice_text=text, test=str(choice["test"]), outcome=outcome)


def _first_target(
    parent_node_id: str,
    content: Mapping[str, Any],
    dialogue_nodes: Optional[List[Dict[str, Any]]],
    target_choice_index: Optional[int],
    generate_all_choices: bool,
    target_outcome: Optional[str],
) -> _Target:
    """Première réplique que cette demande écrirait, selon l'aiguillage de ``GraphNodeOrchestrator``."""
    choices = [choice for choice in content.get("choices") or [] if isinstance(choice, dict)]
    if generate_all_choices:
        opened = next((choice for choice in choices if count_open_slots(choice)), None)
        return _choice_target(opened, None) if opened else _Target()
    test_node_ref = split_test_node_id(parent_node_id)
    if not choices and test_node_ref and content.get("test"):
        slots = read_test_node_choice(parent_node_id, content, dialogue_nodes)
        text = tested_choice_text(dialogue_nodes, *test_node_ref)
        return _choice_target({**slots, "text": text, "test": content["test"]}, target_outcome)
    if target_choice_index is not None and 0 <= target_choice_index < len(choices):
        return _choice_target(choices[target_choice_index], target_outcome)
    return _Target()


def next_prompt(
    *,
    parent_node_id: Optional[str],
    parent_node_content: Mapping[str, Any],
    user_instructions: Optional[str],
    dialogue_nodes: Optional[List[Dict[str, Any]]],
    player_choice_label: str,
    max_choices: Optional[int] = None,
    choices_mode: Optional[ChoicesMode] = None,
    max_depth: Optional[int] = None,
    target_choice_index: Optional[int] = None,
    generate_all_choices: bool = False,
    target_outcome: Optional[str] = None,
) -> NextPrompt:
    """Corps du premier appel que cette demande lancerait, sans rien générer.

    Mêmes paramètres que ``GraphNodeOrchestrator.generate``. Un lot montre sa première réponse
    ouverte, un test sa première issue vide : les autres n'en diffèrent que par quelques lignes.
    """
    node_id = parent_node_id or ""
    test_node_ref = split_test_node_id(node_id)
    history_parent_id = test_node_ref[0] if test_node_ref else node_id
    path_steps = resolve_path_steps(dialogue_nodes, history_parent_id) if history_parent_id else None
    raw_instructions = resolve_instructions(user_instructions)
    instructions = followup_instructions(
        raw_instructions, path_steps, max_choices=max_choices, max_depth=max_depth
    )
    target = _first_target(
        node_id, parent_node_content, dialogue_nodes, target_choice_index, generate_all_choices, target_outcome
    )
    speaker, line = (
        parent_of_test_node(parent_node_content)
        if test_node_ref
        else (str(parent_node_content.get("speaker", "PNJ")), str(parent_node_content.get("line", "")))
    )
    if target.test:
        brief = next(brief for brief in outcome_briefs(target.test) if brief.name == target.outcome)
        body = outcome_body(
            speaker,
            line,
            instructions,
            target.choice_text or "",
            target.test,
            brief,
            path_steps=path_steps,
            player_choice_label=player_choice_label,
        )
    else:
        body = followup_body(
            speaker,
            line,
            instructions,
            target.choice_text,
            path_steps=path_steps,
            player_choice_label=player_choice_label,
        )
    reference = (
        format_dialogue_reference(
            dialogue_nodes,
            ancestor_path_node_ids(dialogue_nodes, history_parent_id),
            player_choice_label=player_choice_label,
        )
        if history_parent_id
        else ""
    )
    return NextPrompt(
        body=reference + body,
        raw_instructions=raw_instructions,
        instructions=instructions,
        path_steps=tuple(path_steps or ()),
        max_choices=prompt_max_choices(max_choices, infer_choices_mode(choices_mode, max_choices)),
    )
