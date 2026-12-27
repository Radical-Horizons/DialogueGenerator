"""Validation catalogue des effets sur choix (Story 9.3).

Couche pure + service injectable ; aligné sur ``visibility_condition_validation`` (Story 9.2).
"""

from __future__ import annotations

import logging
from typing import Any, List, Mapping, MutableMapping

from pydantic import TypeAdapter

from models.choice_effects import (
    AdjustCounterEffect,
    ChoiceEffectAtom,
    ReputationDeltaEffect,
    SetBoolEffect,
    SetEnumEffect,
)
from services.dialogue_flag_validation import bounds_text
from services.flag_catalog_index import (
    CatalogRefusalError,
    counter_bounds,
    definitions_by_id_from_catalog,
    require_enum_value,
    usable_definition,
    wrong_flag_type,
)
from services.flag_catalog_service import FlagCatalogService
from services.reputation_effect_bounds import reputation_delta_bounds_for_axis

logger = logging.getLogger(__name__)

_atom_adapter = TypeAdapter(ChoiceEffectAtom)

INCOMPLETE_EFFECT_MESSAGE = "Un effet de réponse est incomplet : le refaire dans Mécaniques."


def _parse_catalog_default_numeric(meta: Mapping[str, Any]) -> float | None:
    """Lit une valeur par défaut numérique depuis une ligne catalogue."""
    raw = meta.get("defaultValue")
    if raw is None or raw == "":
        return None
    try:
        s = str(raw).strip()
        if not s:
            return None
        return float(s) if "." in s else float(int(s))
    except (TypeError, ValueError):
        return None


def _initial_counter_value(
    document: Mapping[str, Any],
    flag_id: str,
    meta: Mapping[str, Any],
) -> float:
    """Valeur de départ pour simulation clamp (dialogueFlags puis défaut catalogue)."""
    bindings = document.get("dialogueFlags")
    if isinstance(bindings, list):
        for b in bindings:
            if not isinstance(b, Mapping):
                continue
            if str(b.get("flagId") or "").strip() != flag_id:
                continue
            iv = b.get("initialValue")
            if iv is None:
                break
            try:
                return float(iv)
            except (TypeError, ValueError):
                break
    d = _parse_catalog_default_numeric(meta)
    if d is not None:
        return d
    return counter_bounds(meta)[0]


def _apply_counter_operator(current: float, op: str, operand: float) -> float:
    """Applique =, +=, -= sur un compteur."""
    if op == "=":
        return operand
    if op == "+=":
        return current + operand
    if op == "-=":
        return current - operand
    raise ValueError(f"opérateur compteur invalide: {op}")


def validate_effect_atom_against_catalog(
    atom: ChoiceEffectAtom,
    definitions_by_id: Mapping[str, Mapping[str, Any]],
    document: Mapping[str, Any],
    path: str,
) -> None:
    """Valide un effet typé contre le catalogue et les bornes GDD.

    Raises:
        CatalogRefusalError: incohérence type, hors bornes, ou ID inconnu.
    """
    if isinstance(atom, ReputationDeltaEffect):
        lo, hi = reputation_delta_bounds_for_axis(atom.axisId)
        if atom.delta < lo or atom.delta > hi:
            raise CatalogRefusalError(
                f"Réputation « {atom.axisId} » : variation hors bornes ({bounds_text(lo, hi)}).", path
            )
        return

    flag_id = atom.flagId.strip()
    meta = usable_definition(definitions_by_id, flag_id, path)
    semantic = meta["semanticType"]

    if isinstance(atom, SetBoolEffect):
        if semantic != "bool":
            raise wrong_flag_type(flag_id, "bool", semantic, path)
        return

    if isinstance(atom, SetEnumEffect):
        if semantic != "enum":
            raise wrong_flag_type(flag_id, "enum", semantic, path)
        require_enum_value(meta, flag_id, atom.value, path)
        return

    if isinstance(atom, AdjustCounterEffect):
        if semantic != "compteur":
            raise wrong_flag_type(flag_id, "compteur", semantic, path)
        lo_f, hi_f = counter_bounds(meta)

        current = _initial_counter_value(document, flag_id, meta)
        try:
            result = _apply_counter_operator(float(current), atom.operator, float(atom.value))
        except (TypeError, ValueError) as exc:
            raise CatalogRefusalError(
                f"Compteur « {flag_id} » : valeur de l'effet non reconnue. La refaire dans Mécaniques.", path
            ) from exc

        if result < lo_f or result > hi_f:
            raise CatalogRefusalError(
                f"Compteur « {flag_id} » : cet effet le ferait sortir de ses bornes "
                f"({bounds_text(lo_f, hi_f)}).",
                path,
            )
        return


def parse_and_validate_choice_effects(
    raw: Any,
    path: str,
    definitions_by_id: Mapping[str, Mapping[str, Any]],
    document: Mapping[str, Any],
) -> List[ChoiceEffectAtom]:
    """Parse JSON puis valide chaque effet contre le catalogue."""
    if raw is None:
        return []
    if not isinstance(raw, list):
        raise CatalogRefusalError(INCOMPLETE_EFFECT_MESSAGE, path)
    items: List[ChoiceEffectAtom] = []
    for i, entry in enumerate(raw):
        sub = f"{path}[{i}]"
        try:
            atom = _atom_adapter.validate_python(entry)
        except Exception as exc:
            logger.warning("Effet de réponse illisible (%s) : %s", sub, exc)
            raise CatalogRefusalError(INCOMPLETE_EFFECT_MESSAGE, sub) from exc
        validate_effect_atom_against_catalog(atom, definitions_by_id, document, sub)
        items.append(atom)
    return items


def validate_document_choice_effects(
    document: MutableMapping[str, Any],
    definitions_by_id: Mapping[str, Mapping[str, Any]],
) -> None:
    """Parcourt ``nodes[*].choices[*].choiceEffects``."""
    nodes = document.get("nodes")
    if not isinstance(nodes, list):
        return
    for ni, node in enumerate(nodes):
        if not isinstance(node, MutableMapping):
            continue
        choices = node.get("choices") or []
        if not isinstance(choices, list):
            continue
        for ci, choice in enumerate(choices):
            if not isinstance(choice, MutableMapping):
                continue
            ce = choice.get("choiceEffects")
            if ce is None:
                continue
            parse_and_validate_choice_effects(
                ce,
                f"nodes[{ni}].choices[{ci}].choiceEffects",
                definitions_by_id,
                document,
            )


class ChoiceEffectValidationService:
    """Validation catalogue des listes ``choiceEffects`` sur les choix."""

    def __init__(self, catalog: FlagCatalogService) -> None:
        """Initialise avec le catalogue CSV Unity.

        Args:
            catalog: Service catalogue flags (Story 9.1).
        """
        self._catalog = catalog

    def validate_document(self, document: MutableMapping[str, Any]) -> None:
        """Valide tous les effets du document ; lève ``CatalogRefusalError`` si erreur bloquante."""
        definitions_by_id = definitions_by_id_from_catalog(self._catalog)
        validate_document_choice_effects(document, definitions_by_id)
