"""Arrêts demandés par les auteurs sur leurs recherches dans le GDD.

En mémoire : une recherche dure deux minutes au plus et vit dans le seul worker de l'API. Un arrêt
peut arriver avant la recherche qu'il vise (les deux requêtes partent de deux connexions) ; il est
donc gardé, puis oublié.
"""
from __future__ import annotations

import time
from typing import Dict, Tuple

_KEPT_SECONDS = 600.0


class ContextSearchStops:
    """Recherches à arrêter, par auteur puis par nom donné par le client."""

    def __init__(self) -> None:
        """Aucun arrêt demandé."""
        self._stopped: Dict[Tuple[str, str], float] = {}

    def stop(self, owner: str, search_id: str) -> None:
        """Demande l'arrêt d'une recherche, commencée ou non.

        Args:
            owner: Auteur de la demande ; il n'arrête que ses propres recherches.
            search_id: Nom donné par le client.
        """
        now = time.monotonic()
        self._stopped = {key: at for key, at in self._stopped.items() if now - at < _KEPT_SECONDS}
        self._stopped[(owner, search_id)] = now

    def is_stopped(self, owner: str, search_id: str) -> bool:
        """Dit si l'auteur a demandé l'arrêt de cette recherche."""
        return (owner, search_id) in self._stopped

    def forget(self, owner: str, search_id: str) -> None:
        """Oublie une recherche finie."""
        self._stopped.pop((owner, search_id), None)
