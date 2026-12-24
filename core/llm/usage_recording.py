"""Inscription d'un appel LLM à l'usage sans figer la boucle d'événements."""
from __future__ import annotations

import asyncio
import contextvars
from typing import Callable, Optional


class CancelledWhileRecording(asyncio.CancelledError):
    """Annulation reçue pendant l'inscription d'un appel : il est déjà compté, ne pas l'estimer."""


async def record_off_loop(record: Callable[[], object]) -> None:
    """Inscrit un appel dans un autre fil et attend la fin de l'écriture.

    Inscrire relit et réécrit le fichier d'usage du jour, plusieurs mégaoctets : sur la boucle,
    chaque appel LLM figeait tous les auteurs et tous les flux. L'appel est déjà payé : une
    annulation reçue pendant l'écriture n'est rendue qu'une fois la ligne écrite. ``record``
    tourne dans une copie du contexte de l'appelant (compte facturé, provenance).

    Args:
        record: Inscription à faire, sans argument.

    Raises:
        CancelledWhileRecording: Tâche annulée pendant l'écriture, qui est terminée.
        Exception: Échec de ``record``.
    """
    context = contextvars.copy_context()
    # Parti tout de suite, et ``wait`` n'annule pas ce qu'il attend.
    writing = asyncio.get_running_loop().run_in_executor(None, context.run, record)
    cancellation: Optional[asyncio.CancelledError] = None
    while not writing.done():
        try:
            await asyncio.wait({writing})
        except asyncio.CancelledError as exc:
            cancellation = exc
    if cancellation is not None:
        raise CancelledWhileRecording(*cancellation.args) from writing.exception()
    writing.result()
