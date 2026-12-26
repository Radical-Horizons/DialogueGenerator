"""Flags du GDD (base Notion « Flags ») au format du catalogue de flags.

Le GDD définit les flags du jeu ; ``FlagCatalog.csv`` n'en a jamais contenu que quelques-uns.
"""
from __future__ import annotations

import logging
import re
from typing import Any, Dict, Iterable, List, Mapping, Optional, Tuple

logger = logging.getLogger(__name__)

_CATALOG_TYPES = {"enum": "string", "compteur": "int", "bool": "bool"}
_ARCHIVED = "Archivé"
_DEFINED = "Défini"
_PREFIX = re.compile(r"^(?:Flag|Compteur)_")
_ENUM_SEPARATORS = re.compile(r"[\n;,]")


def _bound(raw: Any) -> Optional[int]:
    """Borne d'un compteur ; ``None`` si la fiche ne la donne pas."""
    try:
        return int(str(raw).strip())
    except ValueError:
        return None


def _notion_number(values: Mapping[str, Any]) -> int:
    """Numéro croissant de la fiche (``FLAG1212`` → 1212), 0 s'il manque."""
    digits = re.search(r"\d+", str(values.get("ID") or ""))
    return int(digits.group()) if digits else 0


def _definition(name: str, values: Mapping[str, Any]) -> Optional[Dict[str, Any]]:
    """Ligne de catalogue d'une fiche ; ``None`` si le jeu ne peut rien en faire."""
    status = str(values.get("Statut") or "").strip()
    flag_type = _CATALOG_TYPES.get(str(values.get("Type de valeur") or "").strip())
    if flag_type is None or status == _ARCHIVED or not name.isidentifier():
        return None
    states = [state.strip() for state in _ENUM_SEPARATORS.split(str(values.get("Valeurs enum") or ""))]
    enum_values = [state for state in states if state] if flag_type == "string" else []
    if flag_type == "string" and not enum_values:
        return None
    low = _bound(values.get("Min"))
    default = {"bool": "false", "int": str(low or 0)}.get(flag_type) or enum_values[0]
    scope = str(values.get("Portée") or "").strip()
    label = _PREFIX.sub("", name).replace("_", " ")
    return {
        "id": name,
        "type": flag_type,
        "category": scope,
        "label": label[:1].upper() + label[1:],
        "description": str(values.get("Description narrative") or "").strip(),
        "defaultValue": default,
        "tags": [tag for tag in (scope.lower(), "" if status == _DEFINED else status.lower()) if tag],
        "isFavorite": False,
        "enumValues": enum_values,
        "scopeOverride": "",
        "minValue": low,
        "maxValue": _bound(values.get("Max")),
    }


def flag_definitions_from_gdd(records: Iterable[Mapping[str, Any]]) -> List[Dict[str, Any]]:
    """Définitions utilisables, une par nom.

    Un nom porté par plusieurs fiches garde la fiche « Défini » la plus récente ; le doublon se
    corrige dans Notion, le journal le nomme.
    """
    kept: Dict[str, Tuple[Tuple[bool, int], Dict[str, Any]]] = {}
    duplicates: set[str] = set()
    for record in records:
        name = str(record.get("Nom") or "").strip()
        values = record.get("values")
        definition = _definition(name, values) if isinstance(values, Mapping) else None
        if definition is None or not isinstance(values, Mapping):
            continue
        rank = (values.get("Statut") == _DEFINED, _notion_number(values))
        if name in kept:
            duplicates.add(name)
            if rank <= kept[name][0]:
                continue
        kept[name] = (rank, definition)
    if duplicates:
        logger.warning("Flags définis par plusieurs fiches du GDD : %s", ", ".join(sorted(duplicates)))
    return [definition for _rank, definition in kept.values()]
