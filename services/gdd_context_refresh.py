"""Point d'entrée unique pour invalider les caches runtime liés au GDD (Story 3.9)."""
from __future__ import annotations

import logging
from typing import Any

from services.context_field_cache import get_context_field_cache

logger = logging.getLogger(__name__)


def clear_gdd_runtime_caches() -> None:
    """Vide ce que l'application a gardé du GDD, fichiers et champs détectés.

    Utilisé après sync Notion réussie ; ne lève pas si l'import échoue. Un nouveau cache tiré du
    GDD s'ajoute ici ou suit la date de son fichier, sinon il sert les anciennes fiches jusqu'au
    redémarrage.
    """
    get_context_field_cache().clear()
    try:
        from api.utils.gdd_cache import get_gdd_cache

        get_gdd_cache().clear()
    except (ImportError, AttributeError, OSError) as exc:
        logger.debug("clear_gdd_runtime_caches: ignoré (%s)", exc)
    try:
        from services.gdd_context_precompile import clear_precompile_context_builder

        clear_precompile_context_builder()
    except ImportError as exc:
        logger.debug("clear_precompile_context_builder: ignoré (%s)", exc)


def reload_context_builder_if_loaded(container: Any) -> None:
    """Recharge les fichiers GDD sur le ContextBuilder **déjà initialisé** du container.

    N'appelle pas ``get_context_builder()`` si l'instance n'existe pas encore : évite un
    double chargement au démarrage lorsque la sync Notion précède toute requête contexte.

    Un rechargement qui échoue lève : l'appelant doit pouvoir dire que l'application sert
    encore les anciennes fiches.

    Args:
        container: Instance ``ServiceContainer`` (API) avec attribut ``_context_builder``.
    """
    existing = getattr(container, "_context_builder", None)
    if existing is None:
        return
    existing.load_gdd_files()
