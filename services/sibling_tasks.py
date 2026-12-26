"""Tâches sœurs qui s'arrêtent ensemble : aucun appel facturé ne part, ni ne continue, pour rien."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from typing import AsyncIterator


@asynccontextmanager
async def sibling_tasks() -> AsyncIterator[asyncio.TaskGroup]:
    """Ouvre un groupe de tâches dont la première erreur ressort telle quelle, pas en groupe d'exceptions.

    Une erreur ou l'annulation de l'appelant annule les tâches encore en cours et les attend.

    Yields:
        Le groupe où créer les tâches.
    """
    try:
        async with asyncio.TaskGroup() as group:
            yield group
    except BaseExceptionGroup as failures:
        raise failures.exceptions[0]
