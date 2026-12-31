"""Long calcul Python joué dans un fil sans figer les autres."""
from __future__ import annotations

import time
from collections.abc import Iterable, Iterator
from typing import TypeVar

T = TypeVar("T")

_WORK_SECONDS = 0.005
_REST_SECONDS = 0.001


def in_short_bursts(items: Iterable[T]) -> Iterator[T]:
    """Rend les éléments un à un, en laissant passer les autres fils toutes les 5 ms de calcul.

    Un seul fil Python calcule à la fois. Une requête qui lit quelques fichiers rend la main à
    chaque lecture, puis attend 5 à 15 ms de la reprendre à un calcul qui ne la lâche pas : elle
    durait plus d'une seconde.

    Args:
        items: Éléments à traiter ; le traitement de chacun doit rester court.
    """
    started = time.perf_counter()
    for item in items:
        if time.perf_counter() - started > _WORK_SECONDS:
            time.sleep(_REST_SECONDS)
            started = time.perf_counter()
        yield item
