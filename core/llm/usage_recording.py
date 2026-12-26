"""Inscription d'un appel LLM à l'usage sans figer la boucle d'événements."""
from __future__ import annotations

import asyncio
import contextvars
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Callable, Final, Iterator, Optional, Tuple


_IN_FLIGHT_MARK = "_call_in_flight"

CALL_CANCELLED_MESSAGE: Final = "Appel interrompu avant la fin."
"""Raison inscrite d'un appel annulé en vol (arrêt du serveur, requête abandonnée)."""

INTERRUPTED_MESSAGE: Final = "Génération interrompue par l'auteur"
"""Raison inscrite d'un appel que l'auteur a arrêté."""


@dataclass
class CallInterruption:
    """Ce qu'un job et le client qu'il appelle se disent d'un arrêt.

    Partagé par le contexte, pas porté par l'annulation : un groupe de tâches en lève une neuve.

    Attributes:
        by_author: L'auteur a demandé l'arrêt (sinon : arrêt du serveur, requête abandonnée).
        recorded: Le client inscrit lui-même l'appel coupé : le job ne l'estime pas.
    """

    by_author: Callable[[], bool]
    recorded: bool = False


_interruption: contextvars.ContextVar[Optional[CallInterruption]] = contextvars.ContextVar(
    "call_interruption", default=None
)


@contextmanager
def interruptible_calls(by_author: Callable[[], bool]) -> Iterator[CallInterruption]:
    """Ouvre l'échange entre un job que l'auteur peut arrêter et les clients qu'il appelle.

    Args:
        by_author: Dit, au moment de l'annulation, si l'auteur l'a demandée.

    Yields:
        L'échange, dont ``recorded`` se lit une fois l'annulation reçue.
    """
    interruption = CallInterruption(by_author)
    token = _interruption.set(interruption)
    try:
        yield interruption
    finally:
        _interruption.reset(token)


def cancellation_reason() -> Tuple[str, bool]:
    """(raison à inscrire, arrêt demandé par l'auteur) de l'appel que coupe une annulation."""
    interruption = _interruption.get()
    if interruption is not None and interruption.by_author():
        return INTERRUPTED_MESSAGE, True
    return CALL_CANCELLED_MESSAGE, False


def claim_cancelled_call() -> None:
    """Dit au job que le client inscrit lui-même l'appel coupé."""
    interruption = _interruption.get()
    if interruption is not None:
        interruption.recorded = True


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
        CancelledError: Tâche annulée pendant l'écriture, qui est terminée : le job l'apprend par
            ``CallInterruption.recorded``.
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
        claim_cancelled_call()
        raise cancellation from writing.exception()
    writing.result()
