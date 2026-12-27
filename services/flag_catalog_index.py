"""Index catalogue flag_id → définition (réutilisable par validations Story 9.x)."""

from __future__ import annotations

from typing import Any, Dict, Mapping

from services.flag_catalog_service import FlagCatalogService


def definitions_by_id_from_catalog(catalog: FlagCatalogService) -> Dict[str, Dict[str, Any]]:
    """Construit un index ``flag_id -> définition enrichie`` depuis le CSV catalogue."""
    out: Dict[str, Dict[str, Any]] = {}
    for row in catalog.load_definitions():
        fid = str(row.get("id") or "").strip()
        if fid:
            out[fid] = row
    return out


def usable_definition(
    definitions_by_id: Mapping[str, Mapping[str, Any]], flag_id: str, path: str
) -> Mapping[str, Any]:
    """Définition d'un flag qu'une condition ou un effet peut nommer.

    Raises:
        ValueError: flag absent du catalogue, ou d'un type que les dialogues ne lient pas.
    """
    definition = definitions_by_id.get(flag_id)
    if definition is None:
        raise ValueError(f"{path}: flag catalogue inconnu: {flag_id}")
    if definition["semanticType"] == "unsupported":
        raise ValueError(f"{path}: flag {flag_id} non utilisable (type catalogue unsupported).")
    return definition


def counter_bounds(definition: Mapping[str, Any]) -> tuple[float, float]:
    """Bornes d'un compteur, que le catalogue donne toujours."""
    return float(definition["minValue"]), float(definition["maxValue"])


def require_enum_value(definition: Mapping[str, Any], flag_id: str, value: str, path: str) -> None:
    """Refuse une valeur que l'enum du catalogue ne propose pas.

    Raises:
        ValueError: valeur absente du catalogue.
    """
    allowed = [str(option) for option in definition["enumValues"]]
    if value not in allowed:
        raise ValueError(
            f"{path}: valeur enum « {value} » invalide pour {flag_id} (autorisé: {allowed})."
        )
