"""Champs du GDD cités par ``context_config.json``, tout ce qu'une fiche envoie par défaut."""
from __future__ import annotations

import logging
from typing import Any, Dict, Iterator, List

logger = logging.getLogger(__name__)

#: Longueur sous laquelle un champ tronqué reste « essentiel » (court) ; -1 : jamais tronqué.
ESSENTIAL_TRUNCATE_THRESHOLD = 200


def _configured_fields(element_type: str, priorities: Dict[str, Any]) -> Iterator[Dict[str, Any]]:
    """Champs d'un type, de la priorité la plus haute à la plus basse ; une entrée malformée est ignorée."""
    for level, fields in priorities.items():
        if not isinstance(fields, list):
            logger.warning("context_config.json : priorité %s de « %s » illisible, ignorée", level, element_type)
            continue
        for field in fields:
            if isinstance(field, dict) and field.get("path"):
                yield field
            else:
                logger.warning("context_config.json : champ sans chemin dans « %s », ignoré", element_type)


def _is_essential(field: Dict[str, Any]) -> bool:
    """Champ court, donc toujours sélectionné."""
    truncate = field.get("truncate", -1)
    return isinstance(truncate, int) and truncate <= ESSENTIAL_TRUNCATE_THRESHOLD


def default_field_paths(context_config: Any) -> tuple[Dict[str, List[str]], Dict[str, List[str]]]:
    """Chemins des champs par défaut et, parmi eux, des champs essentiels.

    Args:
        context_config: Contenu de ``context_config.json`` (type d'élément → priorité → champs).

    Returns:
        ``(par défaut, essentiels)``, par type d'élément.
    """
    if not isinstance(context_config, dict):
        logger.error("context_config.json n'est pas un objet : %s", type(context_config).__name__)
        return {}, {}
    defaults: Dict[str, List[str]] = {}
    essential: Dict[str, List[str]] = {}
    for element_type, priorities in context_config.items():
        if not isinstance(priorities, dict):
            logger.warning("context_config.json : « %s » n'est pas un objet, ignoré", element_type)
            continue
        fields = list(_configured_fields(element_type, priorities))
        defaults[element_type] = [field["path"] for field in fields]
        essential[element_type] = list(dict.fromkeys(f["path"] for f in fields if _is_essential(f)))
    return defaults, essential
