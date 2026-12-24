"""Progression d'une synchro GDD Notion en cours, et sa pause ou son annulation."""
from __future__ import annotations

import asyncio
from typing import Any, Dict

from services.gdd_notion_sync_errors import GddNotionSyncUserCancelled


def _inactive_state() -> Dict[str, Any]:
    """État par défaut : aucune sync en cours (réponse API stable)."""
    return {
        "active": False,
        "started_at": None,
        "force_full": None,
        "phase": "idle",
        "sources_total": 0,
        "sources_completed": 0,
        "current_source_index": 0,
        "current_category_file": "",
        "pages_total_known": 0,
        "pages_processed": 0,
        "pages_in_current_source": 0,
        "current_page_in_source": 0,
        "current_page_id_short": "",
        "message": "",
        "mirror_rebuild": None,
        "paused": False,
    }


class GddNotionSyncProgress:
    """État de la sync en cours, lu par l'UI, et demandes de l'utilisateur sur elle.

    Pause et annulation sont coopératives : la sync les honore à son prochain
    ``cooperative_point``, jamais au milieu d'une lecture ou d'une écriture.
    """

    def __init__(self) -> None:
        """Aucune sync en cours, aucune demande."""
        self._state: Dict[str, Any] = _inactive_state()
        self._unpaused = asyncio.Event()
        self._unpaused.set()
        self._cancel_requested = False

    def read(self) -> Dict[str, Any]:
        """Lit la progression d'une sync en cours (polling UI).

        Returns:
            Dictionnaire sérialisable ; ``active`` False si aucune sync n'est en cours.
        """
        return dict(self._state)

    def update(self, **kwargs: Any) -> None:
        """Fusionne des champs dans l'état de progression."""
        self._state.update(kwargs)

    def clear(self) -> None:
        """Réinitialise la progression (fin de sync ou avant un nouvel essai)."""
        self._state = _inactive_state()

    def reset_requests(self) -> None:
        """Oublie pause et annulation avant un nouveau run."""
        self._cancel_requested = False
        self._unpaused.set()

    async def cooperative_point(self) -> None:
        """Point de contrôle : attente si pause, puis arrêt si annulation.

        Raises:
            GddNotionSyncUserCancelled: Une annulation a été demandée, pendant la pause comprise.
        """
        await self._unpaused.wait()
        if self._cancel_requested:
            raise GddNotionSyncUserCancelled()

    def request_pause(self) -> bool:
        """Met la sync en pause si une sync est active. Retourne False sinon."""
        if not bool(self._state.get("active")):
            return False
        self._unpaused.clear()
        self.update(phase="paused", paused=True, message="En pause…")
        return True

    def request_unpause(self) -> bool:
        """Reprend après pause si une sync est active."""
        if not bool(self._state.get("active")):
            return False
        self._unpaused.set()
        self.update(
            phase="running",
            paused=False,
            message="Synchronisation en cours…",
        )
        return True

    def request_cancel(self) -> bool:
        """Demande l'annulation coopérative (débloque aussi une pause)."""
        if not bool(self._state.get("active")):
            return False
        self._cancel_requested = True
        self._unpaused.set()
        return True
