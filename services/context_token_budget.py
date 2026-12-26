"""Poids en tokens de la sélection GDD, avant toute coupe au budget de l'auteur.

L'optimisation du contexte compare ce poids au plafond demandé (FR21).
"""
from __future__ import annotations

import hashlib
import json
import threading
from collections import OrderedDict
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

from models.context_optimization import ContextTokenBreakdownRow
from models.context_selection import ContextSelection
from models.prompt_structure import PromptStructure
from services.scene_search_context import build_scene_context

_METRICS_CACHE_MAXSIZE: int = 64
_METRICS_CACHE: "OrderedDict[str, ContextSelectionTokenMetrics]" = OrderedDict()
_METRICS_CACHE_LOCK = threading.Lock()


def clear_context_metrics_cache() -> None:
    """Vide le cache LRU des métriques (utilitaire de test)."""
    _METRICS_CACHE.clear()


def _metrics_cache_key(
    *,
    gdd_revision: int,
    full_dict: Dict[str, Any],
    user_instructions: str,
    field_configs: Optional[Dict[str, List[str]]],
    organization_mode: str,
    measurement_max_tokens: int,
) -> str:
    """Calcule une clé de cache stable pour une mesure de tokens contexte."""
    payload = {
        "rev": gdd_revision,
        "sel": full_dict,
        "instr": user_instructions,
        "fields": field_configs,
        "org": organization_mode,
        "meas": measurement_max_tokens,
    }
    serialized = json.dumps(payload, ensure_ascii=False, sort_keys=True, default=str)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


_FICHE_TYPES = frozenset({"characters", "locations", "items", "species", "communities"})


@dataclass(frozen=True)
class ContextSelectionTokenMetrics:
    """Poids d'une sélection de fiches."""

    selection_tokens: int
    breakdown: List[ContextTokenBreakdownRow]


def _tokens_by_type_and_mode(structure: PromptStructure) -> List[ContextTokenBreakdownRow]:
    """Tokens des fiches présentes dans le contexte, par type et mode."""
    counts: Dict[Tuple[str, str], int] = {}
    for section in structure.sections:
        for category in section.categories or []:
            if category.type not in _FICHE_TYPES:
                continue
            for item in category.items:
                mode = "excerpt" if (item.metadata or {}).get("mode") == "excerpt" else "full"
                key = (category.type, mode)
                counts[key] = counts.get(key, 0) + (item.tokenCount or 0)
    return [
        ContextTokenBreakdownRow(entity_type=entity_type, mode=mode, token_count=tokens)
        for (entity_type, mode), tokens in counts.items()
        if tokens > 0
    ]


def compute_context_selection_token_metrics(
    context_builder: Any,
    *,
    full_selection: ContextSelection,
    user_instructions: str,
    field_configs: Optional[Dict[str, List[str]]],
    organization_mode: str,
    measurement_max_tokens: int,
) -> ContextSelectionTokenMetrics:
    """Calcule les tokens « pleine sélection » et un breakdown par type/mode.

    Args:
        context_builder: Instance ``ContextBuilder`` (injection tests).
        full_selection: Sélection API complète.
        user_instructions: Instructions scène (identiques au build principal).
        field_configs: Config champs contexte (optionnel).
        organization_mode: Mode d'organisation narrative / default / minimal.
        measurement_max_tokens: Plafond technique pour la mesure (ex. MAX_CONTEXT_TOKENS).

    Returns:
        Tokens de la sélection et leur détail.
    """
    gdd_revision = int(getattr(context_builder, "gdd_revision", -1))
    cache_key: Optional[str] = None
    if gdd_revision >= 0:
        cache_key = _metrics_cache_key(
            gdd_revision=gdd_revision,
            full_dict=full_selection.model_dump(),
            user_instructions=user_instructions,
            field_configs=field_configs,
            organization_mode=organization_mode,
            measurement_max_tokens=measurement_max_tokens,
        )
        with _METRICS_CACHE_LOCK:
            cached = _METRICS_CACHE.get(cache_key)
            if cached is not None:
                _METRICS_CACHE.move_to_end(cache_key)
                return cached

    structure = build_scene_context(
        context_builder,
        full_selection,
        scene_instruction=user_instructions,
        organization_mode=organization_mode,
        max_tokens=measurement_max_tokens,
        field_configs=field_configs,
    )
    metrics = ContextSelectionTokenMetrics(
        selection_tokens=structure.metadata.totalTokens,
        breakdown=_tokens_by_type_and_mode(structure),
    )
    if cache_key is not None:
        with _METRICS_CACHE_LOCK:
            _METRICS_CACHE[cache_key] = metrics
            _METRICS_CACHE.move_to_end(cache_key)
            while len(_METRICS_CACHE) > _METRICS_CACHE_MAXSIZE:
                _METRICS_CACHE.popitem(last=False)
    return metrics
