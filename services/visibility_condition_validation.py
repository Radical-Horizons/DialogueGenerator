"""Validation catalogue des conditions de visibilité (Story 9.2).

Couche pure + service injectable ; les routers restent minces.
"""

from __future__ import annotations

from typing import Any, Mapping, MutableMapping

from models.visibility_conditions import (
    ConditionAtom,
    FlagCounterCondition,
    FlagEnumCondition,
    ReputationCondition,
    VisibilityConditionsBlock,
)
from services.flag_catalog_index import (
    counter_bounds,
    definitions_by_id_from_catalog,
    require_enum_value,
    usable_definition,
)
from services.flag_catalog_service import FlagCatalogService

# Type du catalogue que chaque atome attend, et son nom dans le refus.
_EXPECTED_TYPES: Mapping[str, tuple[str, str]] = {
    "flag_bool": ("bool", "flag bool"),
    "flag_counter": ("compteur", "compteur"),
    "flag_enum": ("enum", "enum"),
}


def validate_atom_against_catalog(
    atom: ConditionAtom,
    definitions_by_id: Mapping[str, Mapping[str, Any]],
    path: str,
) -> None:
    """Valide un atome contre le catalogue flags ; une réputation n'a que sa forme, déjà lue.

    Args:
        atom: Atome déjà parsé Pydantic.
        definitions_by_id: Index catalogue.
        path: Préfixe de chemin pour les messages d'erreur.

    Raises:
        ValueError: incohérence type / borne / ID inconnu.
    """
    if isinstance(atom, ReputationCondition):
        return

    flag_id = atom.flagId.strip()
    definition = usable_definition(definitions_by_id, flag_id, path)
    semantic = definition["semanticType"]
    expected, expected_label = _EXPECTED_TYPES[atom.kind]
    if semantic != expected:
        raise ValueError(
            f"{path}: attendu {expected_label} catalogue pour {flag_id}, trouvé « {semantic} »."
        )

    if isinstance(atom, FlagCounterCondition):
        low, high = counter_bounds(definition)
        if not low <= atom.value <= high:
            raise ValueError(
                f"{path}: valeur compteur hors bornes pour {flag_id} ([{low}, {high}])."
            )
    elif isinstance(atom, FlagEnumCondition):
        require_enum_value(definition, flag_id, atom.value, path)


def parse_and_validate_block(
    raw: Any,
    path: str,
    definitions_by_id: Mapping[str, Mapping[str, Any]],
) -> VisibilityConditionsBlock:
    """Parse JSON en modèle Pydantic puis valide le catalogue pour chaque atome."""
    try:
        block = VisibilityConditionsBlock.model_validate(raw)
    except Exception as exc:
        raise ValueError(f"{path}: bloc visibilityConditions invalide: {exc}") from exc

    for i, atom in enumerate(block.items):
        validate_atom_against_catalog(atom, definitions_by_id, f"{path}.items[{i}]")
    return block


def validate_document_visibility_conditions(
    document: MutableMapping[str, Any],
    definitions_by_id: Mapping[str, Mapping[str, Any]],
) -> None:
    """Parcourt ``nodes[*]`` et ``choices[*]`` ; valide tout champ ``visibilityConditions``."""
    nodes = document.get("nodes")
    if not isinstance(nodes, list):
        return
    for ni, node in enumerate(nodes):
        if not isinstance(node, MutableMapping):
            continue
        vc = node.get("visibilityConditions")
        if vc is not None:
            parse_and_validate_block(vc, f"nodes[{ni}].visibilityConditions", definitions_by_id)
        choices = node.get("choices") or []
        if not isinstance(choices, list):
            continue
        for ci, choice in enumerate(choices):
            if not isinstance(choice, MutableMapping):
                continue
            cvc = choice.get("visibilityConditions")
            if cvc is not None:
                parse_and_validate_block(
                    cvc,
                    f"nodes[{ni}].choices[{ci}].visibilityConditions",
                    definitions_by_id,
                )


class VisibilityConditionValidationService:
    """Service injectable : validation catalogue des blocs visibilityConditions."""

    def __init__(self, catalog: FlagCatalogService) -> None:
        """Initialise avec le catalogue CSV Unity.

        Args:
            catalog: Service catalogue flags (Story 9.1).
        """
        self._catalog = catalog

    def validate_document(self, document: MutableMapping[str, Any]) -> None:
        """Valide tous les blocs du document ; lève ``ValueError`` si erreur bloquante."""
        definitions_by_id = definitions_by_id_from_catalog(self._catalog)
        validate_document_visibility_conditions(document, definitions_by_id)
