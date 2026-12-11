"""Axes de caractère d'un personnage (vue Jouer, story 20.24 lot B), en lecture seule.

Source : l'extraction Notion de la base « Axes de caractère »
(``data/GDD_categories/Axes_de_caractère.json``). Chaque ligne est un axe bipolaire
(« Empathique ↔ Insensible ») d'un personnage (relation ``Personnage``), de valeur signée
entre −100 (pôle négatif) et +100 (pôle positif). Le front en déduit la valeur de départ
d'un trait ; ce service ne fait que lire et découper.
"""
from __future__ import annotations

import json
import logging
import math
import re
from pathlib import Path
from typing import Any, TypedDict

from services.gdd_fiches_service import normalize_id

logger = logging.getLogger(__name__)

TRAIT_AXES_FILE = "Axes_de_caractère.json"
"""Fichier de catégorie écrit par la sync Notion (``included_categories``)."""

_AXIS_SEPARATOR = "↔"


class TraitAxis(TypedDict):
    """Un axe d'un personnage : pôles positif / négatif et valeur signée."""

    axis: str
    positive: str
    negative: str
    value: float


def _relation_ids(value: Any) -> list[str]:
    """Ids d'une relation Notion exportée (``"id"``, ``"id, id"`` ou liste), normalisés."""
    if value is None:
        return []
    raw = value if isinstance(value, list) else re.split(r"[;,]", str(value))
    return [normalize_id(str(item)) for item in raw if str(item).strip()]


_TRAIT_LIMIT = 100.0


def _number(value: Any) -> float | None:
    """Valeur d'axe d'une propriété exportée en texte, bornée à ±100.

    ``None`` si absente, invalide ou non finie (NaN, infini : la réponse JSON les refuse).
    """
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, (int, float)):
        number = float(value)
    else:
        text = str(value).strip().replace(",", ".").replace("−", "-")
        try:
            number = float(text)
        except ValueError:
            return None
    if not math.isfinite(number):
        return None
    return max(-_TRAIT_LIMIT, min(_TRAIT_LIMIT, number))


def split_axis_name(name: str) -> tuple[str, str] | None:
    """Pôles d'un titre d'axe (« Empathique ↔ Insensible ») ; ``None`` sans séparateur."""
    if _AXIS_SEPARATOR not in name:
        return None
    positive, _, negative = name.partition(_AXIS_SEPARATOR)
    positive, negative = positive.strip(), negative.strip()
    if not positive or not negative:
        return None
    return positive, negative


def read_trait_axes(gdd_root: Path, entry_id: str) -> list[TraitAxis]:
    """Axes du personnage ``entry_id`` (``notion_page_id``), dans l'ordre du fichier.

    Fichier absent ou illisible, personnage sans axe : liste vide. Une ligne sans pôles ou
    sans valeur numérique est ignorée.

    Args:
        gdd_root: Dossier des catégories GDD.
        entry_id: ``notion_page_id`` du personnage (avec ou sans tirets).

    Returns:
        Les axes trouvés.
    """
    path = gdd_root / TRAIT_AXES_FILE
    if not path.is_file():
        return []
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        logger.warning("Axes de caractère illisibles : %s", path, exc_info=True)
        return []
    if not isinstance(payload, list):
        return []
    wanted = normalize_id(entry_id)
    if not wanted:
        return []
    axes: list[TraitAxis] = []
    for record in payload:
        if not isinstance(record, dict):
            continue
        values = record.get("values")
        if not isinstance(values, dict) or wanted not in _relation_ids(values.get("Personnage")):
            continue
        name = str(record.get("Nom") or "").strip()
        poles = split_axis_name(name)
        value = _number(values.get("Valeur"))
        if poles is None or value is None:
            continue
        axes.append({"axis": name, "positive": poles[0], "negative": poles[1], "value": value})
    return axes
