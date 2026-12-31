"""Écriture d'un fichier à tour de rôle entre plusieurs processus."""
from __future__ import annotations

import sys
import time
from collections.abc import Iterator
from contextlib import contextmanager

#: Au-delà, l'autre processus est bloqué : mieux vaut renoncer que figer l'application.
_TIMEOUT_SECONDS = 2.0
_RETRY_SECONDS = 0.001

if sys.platform == "win32":
    import msvcrt
    import os

    # Sous Windows un verrou interdit aussi la lecture de ce qu'il couvre : il porte sur un octet
    # bien au-delà de la fin du fichier, pour que les lecteurs ne soient jamais refusés.
    _LOCKED_BYTE = 0x7FFF_0000

    def _try_lock(descriptor: int) -> None:
        os.lseek(descriptor, _LOCKED_BYTE, os.SEEK_SET)
        msvcrt.locking(descriptor, msvcrt.LK_NBLCK, 1)

    def _unlock(descriptor: int) -> None:
        os.lseek(descriptor, _LOCKED_BYTE, os.SEEK_SET)
        msvcrt.locking(descriptor, msvcrt.LK_UNLCK, 1)

else:
    import fcntl

    def _try_lock(descriptor: int) -> None:
        fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)

    def _unlock(descriptor: int) -> None:
        fcntl.flock(descriptor, fcntl.LOCK_UN)


@contextmanager
def exclusive(descriptor: int) -> Iterator[None]:
    """Réserve un fichier ouvert, le temps d'un bloc, face aux autres processus qui font de même.

    Le système rend le verrou d'un processus tué. La position de lecture du descripteur change :
    l'appelant se replace lui-même.

    Args:
        descriptor: Descripteur du fichier, ouvert sans tampon.

    Raises:
        TimeoutError: Fichier toujours réservé après deux secondes.
    """
    deadline = time.monotonic() + _TIMEOUT_SECONDS
    while True:
        try:
            _try_lock(descriptor)
            break
        except OSError as error:
            if time.monotonic() >= deadline:
                raise TimeoutError("fichier réservé par un autre processus") from error
            time.sleep(_RETRY_SECONDS)
    try:
        yield
    finally:
        _unlock(descriptor)
