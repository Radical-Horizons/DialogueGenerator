"""Validation et normalisation des liaisons catalogue ↔ dialogue (Story 9.1).

Logique pure, testable sans FastAPI ni I/O fichier.
"""

from __future__ import annotations

from typing import Any, Callable, Dict, List, Mapping, Sequence, Tuple


def bounds_text(low: float, high: float) -> str:
    """``0 à 10`` : les bornes d'un compteur ou d'une réputation, sans décimale inutile."""
    return " à ".join(str(int(bound)) if float(bound).is_integer() else str(bound) for bound in (low, high))


def infer_semantic_type(csv_type: str, enum_values: List[str]) -> str:
    """Infère le type fonctionnel FR89 depuis le type CSV enrichi.

    Args:
        csv_type: Valeur brute ``Type`` du catalogue (ex. ``bool``, ``int``).
        enum_values: Valeurs enum ordonnées si ligne ``EnumValues`` présente.

    Returns:
        ``bool``, ``compteur``, ``enum``, ou ``unsupported`` pour binding dialogue.
    """
    t = (csv_type or "").strip().lower()
    if t == "bool":
        return "bool"
    if t in ("int", "float"):
        return "compteur"
    if t == "string" and enum_values:
        return "enum"
    return "unsupported"


def default_counter_bounds(csv_type: str) -> Tuple[int | float, int | float]:
    """Bornes par défaut si absentes du catalogue."""
    if csv_type.lower().strip() == "float":
        return (-1e308, 1e308)
    return (-(2**31), 2**31 - 1)


def normalize_dialogue_flag_bindings(
    dialogue_flags_raw: Any,
    definitions_by_id: Mapping[str, Mapping[str, Any]],
) -> List[Dict[str, Any]]:
    """Valide ``dialogueFlags`` et retourne une liste normalisée sérialisable JSON.

    Args:
        dialogue_flags_raw: Liste de dicts ou liste vide attendue à la racine document.
        definitions_by_id: Index ``flag_id -> définition catalogue enrichie`` (``FlagCatalogService``,
            qui donne toujours ses bornes à un compteur et ses valeurs à un enum).

    Returns:
        Liste normalisée ``[{flagId, type, initialValue}, ...]``.

    Raises:
        ValueError: liaison invalide (contrat stable pour conversion en HTTP 400).
    """
    if dialogue_flags_raw is None:
        return []
    if not isinstance(dialogue_flags_raw, list):
        raise ValueError("Flags de la scène illisibles : les choisir à nouveau dans « Flags de la scène ».")
    normalized: Dict[str, Dict[str, Any]] = {}

    for raw in dialogue_flags_raw:
        flag_id = str(raw.get("flagId") or "").strip() if isinstance(raw, dict) else ""
        if not flag_id:
            raise ValueError("Un flag de la scène n'est pas choisi : le choisir ou le retirer.")
        if flag_id in normalized:
            raise ValueError(f"Flag « {flag_id} » en double dans « Flags de la scène » : en retirer un.")
        definition = definitions_by_id.get(flag_id)
        if definition is None:
            raise ValueError(
                f"Flag « {flag_id} » absent du catalogue : le remplacer dans « Flags de la scène »."
            )
        semantic = _binding_type(flag_id, raw.get("type"), definition)
        normalized[flag_id] = {
            "flagId": flag_id,
            "type": semantic,
            "initialValue": _INITIAL_VALUE_READERS[semantic](flag_id, raw.get("initialValue"), definition),
        }

    return list(normalized.values())


def _binding_type(flag_id: str, declared: Any, definition: Mapping[str, Any]) -> str:
    """Type de la liaison, celui du catalogue ; le document peut le taire, pas le contredire."""
    semantic = str(definition["semanticType"])
    if semantic == "unsupported":
        raise ValueError(
            f"Flag « {flag_id} » inutilisable dans une scène : le remplacer dans « Flags de la scène »."
        )
    declared_type = str(declared or "").strip().lower()
    if declared_type and declared_type != semantic:
        raise ValueError(
            f"Flag « {flag_id} » : son type a changé au catalogue. "
            "Le retirer de « Flags de la scène », puis l'y remettre."
        )
    return semantic


def _initial_bool(flag_id: str, initial: Any, _definition: Mapping[str, Any]) -> bool:
    """Valeur initiale d'un flag vrai ou faux."""
    if not isinstance(initial, bool):
        raise ValueError(f"Flag « {flag_id} » : choisir une valeur initiale, vrai ou faux.")
    return initial


def _initial_counter(flag_id: str, initial: Any, definition: Mapping[str, Any]) -> int | float:
    """Valeur initiale d'un compteur, dans le type et les bornes du catalogue."""
    if isinstance(initial, bool) or initial is None:
        raise ValueError(f"Compteur « {flag_id} » : donner un nombre comme valeur initiale.")
    number = float if str(definition["type"]).strip().lower() == "float" else int
    try:
        value = number(initial)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Compteur « {flag_id} » : donner un nombre comme valeur initiale.") from exc
    low, high = number(definition["minValue"]), number(definition["maxValue"])
    if value < low or value > high:
        raise ValueError(f"Compteur « {flag_id} » : valeur initiale hors bornes ({bounds_text(low, high)}).")
    return value


def _initial_enum(flag_id: str, initial: Any, definition: Mapping[str, Any]) -> str:
    """Valeur initiale d'un enum, parmi celles du catalogue."""
    value = "" if initial is None else str(initial)
    allowed = [str(option) for option in definition["enumValues"]]
    if value not in allowed:
        raise ValueError(
            f"Flag « {flag_id} » : valeur initiale « {value} » absente du catalogue. "
            f"Choisir parmi : {', '.join(allowed)}."
        )
    return value


_INITIAL_VALUE_READERS: Dict[str, Callable[[str, Any, Mapping[str, Any]], Any]] = {
    "bool": _initial_bool,
    "compteur": _initial_counter,
    "enum": _initial_enum,
}


def threshold_warnings_for_bindings(
    normalized_bindings: Sequence[Mapping[str, Any]],
    definitions_by_id: Mapping[str, Mapping[str, Any]],
) -> List[str]:
    """Calcule les alertes non bloquantes (seuils GDD).

    Args:
        normalized_bindings: Sortie de :func:`normalize_dialogue_flag_bindings`.
        definitions_by_id: Index catalogue enrichi (``scope``, ``semanticType``).

    Returns:
        Messages utilisateur (français) si seuils dépassés.
    """
    from services.dialogue_flag_thresholds import (
        MAX_CONVERSATIONAL_FLAGS,
        MAX_COUNTERS,
    )

    warnings: List[str] = []
    conversational = 0
    counters = 0
    for b in normalized_bindings:
        fid = str(b.get("flagId") or "")
        sem = str(b.get("type") or "").lower()
        meta = definitions_by_id.get(fid) or {}
        if sem == "compteur":
            counters += 1
            continue
        if str(meta.get("scope") or "").lower() == "conversationnel":
            conversational += 1

    if conversational > MAX_CONVERSATIONAL_FLAGS:
        warnings.append(
            f"Flags conversationnels : {conversational} "
            f"({MAX_CONVERSATIONAL_FLAGS} au plus conseillés par le GDD)."
        )
    if counters > MAX_COUNTERS:
        warnings.append(
            f"Compteurs : {counters} ({MAX_COUNTERS} au plus conseillés par le GDD)."
        )
    return warnings
