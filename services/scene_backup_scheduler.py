"""Déclenchement des sauvegardes par l'application (story 10.3, R4).

Pas de minuterie du serveur : un processus séparé n'aurait pas le verrou d'écriture des scènes.
Chaque tour relit l'échéance dans les archives présentes, donc un redémarrage n'en perd ni n'en
double aucune et une nuit manquée est rattrapée au démarrage.
"""

from __future__ import annotations

import asyncio
import logging
from typing import Callable

from services.scene_backup_service import SceneBackupError, SceneBackupService

logger = logging.getLogger(__name__)

STARTUP_DELAY_SECONDS = 30.0
TICK_SECONDS = 60.0


def run_due_backup(service: SceneBackupService) -> None:
    """Un tour : sauvegarde si elle est due, envoi si une archive attend, signal une fois en sûreté."""
    if service.is_due():
        try:
            service.create()
        except SceneBackupError as exc:
            logger.error("Sauvegarde de la nuit manquée : %s", exc.reason)
    if service.send_is_due():
        service.start_sending()
    if service.signal_is_due():
        service.signal()


async def run_scene_backups(
    get_service: Callable[[], SceneBackupService | None],
    *,
    startup_delay: float = STARTUP_DELAY_SECONDS,
    tick: float = TICK_SECONDS,
) -> None:
    """Boucle du ``lifespan`` ; le travail se fait hors de la boucle d'événements.

    Args:
        get_service: Rend le service courant, ``None`` tant qu'il n'est pas prêt.
        startup_delay: Attente avant le premier tour, en secondes.
        tick: Attente entre deux tours, en secondes.
    """
    await asyncio.sleep(startup_delay)
    cleaned = False
    while True:
        try:
            service = await asyncio.to_thread(get_service)
            if service is not None:
                if not cleaned:
                    await asyncio.to_thread(service.discard_leftovers)
                    cleaned = True
                await asyncio.to_thread(run_due_backup, service)
        except Exception:
            logger.exception("Planificateur des sauvegardes de scènes")
        await asyncio.sleep(tick)
