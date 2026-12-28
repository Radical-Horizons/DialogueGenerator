"""Index catalogue flag_id → définition (réutilisable par validations Story 9.x)."""

from __future__ import annotations

from typing import Any, Dict, Mapping

from services.flag_catalog_service import FlagCatalogService

#: Types du catalogue, nommés comme dans Mécaniques.
FLAG_TYPE_LABELS: Mapping[str, str] = {
    "bool": "vrai/faux",
    "compteur": "compteur",
    "enum": "à états",
}


class CatalogRefusalError(ValueError):
    """Condition ou effet que le catalogue refuse : phrase pour l'auteur, chemin JSON à part."""

    def __init__(self, message: str, path: str) -> None:
        """Sépare ce que l'auteur lit (``message``) de l'emplacement que l'interface suit (``path``)."""
        super().__init__(message)
        self.path = path


def wrong_flag_type(flag_id: str, expected: str, found: str, path: str) -> CatalogRefusalError:
    """Refus d'une condition ou d'un effet écrit pour un autre type de flag."""
    return CatalogRefusalError(
        f"Flag « {flag_id} » : type {FLAG_TYPE_LABELS[found]} au catalogue, "
        f"type {FLAG_TYPE_LABELS[expected]} attendu ici. Le refaire dans Mécaniques.",
        path,
    )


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
        CatalogRefusalError: flag absent du catalogue, ou d'un type que les dialogues ne lient pas.
    """
    definition = definitions_by_id.get(flag_id)
    if definition is None:
        raise CatalogRefusalError(
            f"Flag « {flag_id} » absent du catalogue : le remplacer dans Mécaniques.", path
        )
    if definition["semanticType"] == "unsupported":
        raise CatalogRefusalError(
            f"Flag « {flag_id} » inutilisable dans une scène : le remplacer dans Mécaniques.", path
        )
    return definition


def counter_bounds(definition: Mapping[str, Any]) -> tuple[float, float]:
    """Bornes d'un compteur, que le catalogue donne toujours."""
    return float(definition["minValue"]), float(definition["maxValue"])


def require_enum_value(definition: Mapping[str, Any], flag_id: str, value: str, path: str) -> None:
    """Refuse une valeur que l'enum du catalogue ne propose pas.

    Raises:
        CatalogRefusalError: valeur absente du catalogue.
    """
    allowed = [str(option) for option in definition["enumValues"]]
    if value not in allowed:
        raise CatalogRefusalError(
            f"Flag « {flag_id} » : état « {value} » absent du catalogue. Choisir parmi : {', '.join(allowed)}.",
            path,
        )
