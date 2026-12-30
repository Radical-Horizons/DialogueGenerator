"""Validation Unity pour nœuds enrichis post-génération (structure + choix).

Aligne génération graphe / expand-tree sur le pipeline standalone
(``UnityJsonRenderer.validate_nodes`` + règles ``max_choices`` / ``choices_mode``).
"""
from __future__ import annotations

import logging
from functools import lru_cache
from typing import AbstractSet, Any, Dict, List, Literal, Optional, Sequence, Tuple

from services.generation_stream import UNUSABLE_ANSWER_MESSAGE
from services.json_renderer.unity_json_renderer import UnityJsonRenderer

logger = logging.getLogger(__name__)

ChoicesMode = Literal["free", "capped"]


class UnityNodeValidationError(ValueError):
    """Erreur de validation structurelle ou métier sur un nœud Unity enrichi."""


def wrong_choice_count_message(count: int, expected: str) -> str:
    """Le modèle n'a pas rendu le nombre de réponses demandé."""
    answers = f"{count} réponse" if count < 2 else f"{count} réponses"
    return f"Le modèle a rendu {answers} au lieu de {expected}. Réessayer."


#: Réponses attendues quand « Nombre max de choix » est vide.
FREE_CHOICE_RANGE = "2 à 8"


def validate_choice_count(
    choices: Optional[Sequence[Any]],
    *,
    max_choices: Optional[int],
    choices_mode: ChoicesMode = "capped",
    node_label: str = "?",
) -> None:
    """Applique les règles UI / ``UnityDialogueGenerationService`` sur une liste de choix.

    Args:
        choices: Liste de choix (ou ``None`` pour nœud terminal sans branche).
        max_choices: Plafond explicite (``0`` = feuille sans choix).
        choices_mode: ``capped`` (respect du plafond) ou ``free`` (2–8 choix ou terminal).
        node_label: Identifiant du nœud, écrit au journal.

    Raises:
        UnityNodeValidationError: Si le nombre de choix est incohérent.
    """
    count = len(choices or [])
    if max_choices is not None:
        accepted = count <= max_choices
        expected = f"{max_choices} au plus" if max_choices else "zéro"
    else:
        accepted = choices_mode != "free" or choices is None or 2 <= count <= 8
        expected = FREE_CHOICE_RANGE
    if accepted:
        return
    logger.warning("Nœud %s : %s choix, attendu %s", node_label, count, expected)
    raise UnityNodeValidationError(wrong_choice_count_message(count, expected))


def validate_enriched_nodes(
    nodes: List[Dict[str, Any]],
    *,
    context_label: Optional[str] = None,
) -> None:
    """Valide ids, références et champs test (``UnityJsonRenderer.validate_nodes``).

    Args:
        nodes: Nœuds Unity enrichis (dict).
        context_label: Repère du nœud, écrit au journal.

    Raises:
        UnityNodeValidationError: Si la validation structurelle échoue.
    """
    renderer = UnityJsonRenderer()
    is_valid, errors = renderer.validate_nodes(nodes)
    if not is_valid:
        logger.warning("Nœuds rendus invalides (%s) : %s", context_label, "; ".join(errors))
        raise UnityNodeValidationError(UNUSABLE_ANSWER_MESSAGE)


@lru_cache(maxsize=1)
def _skill_check_catalog_ids() -> Tuple[frozenset[str], frozenset[str]]:
    """(caractéristiques, compétences) du catalogue Unity, lus une fois par processus."""
    from services.skill_check_catalog import (
        load_attribute_ids_for_prompt,
        load_skill_ids_for_prompt,
    )

    return frozenset(load_attribute_ids_for_prompt()), frozenset(load_skill_ids_for_prompt())


def find_off_catalog_tests(
    node: Dict[str, Any],
    *,
    attribute_ids: Optional[AbstractSet[str]] = None,
    skill_ids: Optional[AbstractSet[str]] = None,
) -> List[str]:
    """Signale les tests dont la caractéristique ou la compétence n'existe pas.

    Le format ``Caractéristique+Compétence:DD`` est garanti par le schéma ; les
    identifiants, non. Un test hors catalogue reste exportable mais ne se résoudra pas
    dans Unity : c'est un avertissement, pas une erreur.

    Args:
        node: Nœud Unity enrichi.
        attribute_ids: Caractéristiques admises (défaut : les 8 du catalogue).
        skill_ids: Compétences admises (défaut : ``SkillCatalog.csv`` ; vide = non vérifié).

    Returns:
        Un message par identifiant inconnu, dans l'ordre des choix.
    """
    if attribute_ids is None or skill_ids is None:
        default_attributes, default_skills = _skill_check_catalog_ids()
        attribute_ids = default_attributes if attribute_ids is None else attribute_ids
        skill_ids = default_skills if skill_ids is None else skill_ids

    label = str(node.get("title") or node.get("id") or "?")
    warnings: List[str] = []
    for index, choice in enumerate(node.get("choices") or [], start=1):
        test = str((choice or {}).get("test") or "").strip()
        if not test:
            continue
        attribute, _, skill = test.split(":", 1)[0].partition("+")
        if attribute not in attribute_ids:
            warnings.append(
                f"« {label} », réponse {index} : caractéristique « {attribute} » "
                f"hors catalogue (test « {test} »)."
            )
        if skill and skill_ids and skill not in skill_ids:
            warnings.append(
                f"« {label} », réponse {index} : compétence « {skill} » "
                f"hors catalogue (test « {test} »)."
            )
    return warnings


def validate_enriched_node(
    node: Dict[str, Any],
    *,
    max_choices: Optional[int] = None,
    choices_mode: ChoicesMode = "capped",
    context_label: Optional[str] = None,
) -> List[str]:
    """Structure + nombre de choix pour un nœud enrichi unique.

    Args:
        node: Nœud Unity enrichi.
        max_choices: Plafond de choix pour cette génération (``0`` = feuille).
        choices_mode: Mode capped ou free (voir ``validate_choice_count``).
        context_label: Repère du nœud, écrit au journal.

    Returns:
        Avertissements non bloquants (tests hors catalogue), déjà journalisés.

    Raises:
        UnityNodeValidationError: Si structure ou choix invalides.
    """
    if node.get("choices") == []:
        node["choices"] = None

    label = context_label or str(node.get("id", "?"))
    validate_enriched_nodes([node], context_label=label)
    validate_choice_count(
        node.get("choices"),
        max_choices=max_choices,
        choices_mode=choices_mode,
        node_label=label,
    )
    warnings = find_off_catalog_tests(node)
    for warning in warnings:
        logger.warning("Test hors catalogue : %s", warning)
    return warnings


def infer_choices_mode(
    choices_mode: Optional[ChoicesMode],
    max_choices: Optional[int],
) -> ChoicesMode:
    """Déduit le mode choix comme l'UI (capped si plafond explicite, sinon free).

    Args:
        choices_mode: Valeur explicite ou ``None``.
        max_choices: Plafond numérique éventuel.

    Returns:
        ``capped`` ou ``free``.
    """
    if choices_mode is not None:
        return choices_mode
    return "capped" if max_choices is not None else "free"
