"""Long calcul qui laisse passer les autres fils."""
from __future__ import annotations

import time

import pytest

from utils import shared_processor


def test_items_come_in_order_with_rests_between_bursts(monkeypatch: pytest.MonkeyPatch) -> None:
    """Tous les éléments, dans l'ordre, et une pause seulement après 5 ms de calcul."""
    clock = [0.0]
    rests: list[float] = []
    monkeypatch.setattr(time, "perf_counter", lambda: clock[0])
    monkeypatch.setattr(time, "sleep", rests.append)

    seen = []
    for item in shared_processor.in_short_bursts(range(9)):
        seen.append(item)
        clock[0] += 0.002

    assert seen == list(range(9))
    assert len(rests) == 2
