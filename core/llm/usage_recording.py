"""Inscription d'un appel LLM à l'usage sans figer la boucle d'événements."""
from __future__ import annotations

import asyncio
import contextvars
from typing import Callable, Final, Optional


_RECORDED_MARK = "_call_already_recorded"
_IN_FLIGHT_MARK = "_call_in_flight"

CALL_CANCELLED_MESSAGE: Final = "Appel interrompu avant la fin."
"""Raison inscrite d'un appel annulé en vol (arrêt du serveur, requête abandonnée)."""


def cancelled_after_recording(exc: BaseException) -> bool:
    """L'appel coupé par cette annulation est déjà compté par le client : ne pas l'estimer."""
    return bool(getattr(exc, _RECORDED_MARK, False))


def mark_recorded(exc: asyncio.CancelledError) -> None:
    """Dit à l'appelant que le client inscrit lui-même l'appel que cette annulation coupe."""
    setattr(exc, _RECORDED_MARK, True)


def mark_in_flight(exc: asyncio.CancelledError) -> None:
    """Dit au client que l'annulation a coupé un appel parti : son entrée est facturée."""
    setattr(exc, _IN_FLIGHT_MARK, True)


def cancelled_in_flight(exc: BaseException) -> bool:
    """Annulation d'un appel parti, pas de l'attente entre deux tentatives, qui ne coûte rien."""
    return bool(getattr(exc, _IN_FLIGHT_MARK, False))


async def record_off_loop(record: Callable[[], object]) -> None:
    """Inscrit un appel dans un autre fil et attend la fin de l'écriture.

    Inscrire relit et réécrit le fichier d'usage du jour, plusieurs mégaoctets : sur la boucle,
    chaque appel LLM figeait tous les auteurs et tous les flux. L'appel est déjà payé : une
    annulation reçue pendant l'écriture n'est rendue qu'une fois la ligne écrite. ``record``
    tourne dans une copie du contexte de l'appelant (compte facturé, provenance).

    Args:
        record: Inscription à faire, sans argument.

    Raises:
        CancelledError: Tâche annulée pendant l'écriture, qui est terminée. C'est l'annulation
            reçue, marquée pour ``cancelled_after_recording`` : une sous-classe échapperait à
            ``asyncio.timeout`` avant Python 3.12.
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
        mark_recorded(cancellation)
        raise cancellation from writing.exception()
    writing.result()
