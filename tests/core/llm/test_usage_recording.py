"""Inscription d'un appel payé hors de la boucle : jamais perdue, et l'annulation garde son sens."""
from __future__ import annotations

import asyncio
import threading
from typing import Callable, Iterator

import pytest

from core.llm.usage_recording import interruptible_calls, record_off_loop
from services.llm_call_provenance import capture_llm_calls, report_llm_call


class _SlowWrite:
    """Écriture que le test tient ouverte aussi longtemps qu'il veut."""

    def __init__(self) -> None:
        self.started = threading.Event()
        self.release = threading.Event()
        self.done = False

    def __call__(self) -> None:
        self.started.set()
        assert self.release.wait(10)
        self.done = True


@pytest.fixture
def write() -> Iterator[_SlowWrite]:
    """Écriture lente, toujours libérée : un test en échec ne laisse pas un fil bloqué."""
    slow = _SlowWrite()
    yield slow
    slow.release.set()


async def _until(condition: Callable[[], bool]) -> None:
    """Rend la main à la boucle jusqu'à ce que la condition soit vraie."""
    async with asyncio.timeout(10):
        while not condition():
            await asyncio.sleep(0.001)


async def test_recording_leaves_the_loop_and_keeps_the_provenance() -> None:
    """Un autre fil écrit, et ``capture_llm_calls`` de l'appelant reçoit quand même l'appel."""
    threads: list[int] = []

    def record() -> None:
        threads.append(threading.get_ident())
        report_llm_call("call-1")

    with capture_llm_calls() as calls:
        await record_off_loop(record)

    assert calls == ["call-1"]
    assert threads != [threading.get_ident()]


async def test_loop_serves_the_others_during_the_write(write: _SlowWrite) -> None:
    """La boucle tourne pendant l'écriture, et l'appelant attend sa fin."""
    task = asyncio.create_task(record_off_loop(write))

    await _until(write.started.is_set)
    assert not task.done()
    write.release.set()
    await task

    assert write.done


async def test_cancelled_task_ends_after_its_write(write: _SlowWrite) -> None:
    """Annulée deux fois pendant l'écriture, la tâche la finit, puis s'arrête comme demandé."""
    with interruptible_calls(lambda: False) as interruption:
        task = asyncio.create_task(record_off_loop(write))
    await _until(write.started.is_set)

    for _ in range(2):
        task.cancel("arrêt demandé")
        await asyncio.sleep(0.01)
        assert not task.done()
    write.release.set()

    with pytest.raises(asyncio.CancelledError, match="arrêt demandé"):
        await task
    assert write.done
    assert interruption.recorded


async def test_deadline_reached_during_the_write_stays_a_timeout(write: _SlowWrite) -> None:
    """Un délai global dépassé pendant l'écriture rend ``TimeoutError``, sans annulation oubliée."""
    asyncio.get_running_loop().call_later(0.05, write.release.set)

    with pytest.raises(TimeoutError):
        async with asyncio.timeout(0.01):
            await record_off_loop(write)

    assert write.done
    await asyncio.sleep(0)


async def test_failed_recording_is_raised_to_the_caller() -> None:
    """L'appelant journalise l'échec d'écriture avec ses propres mots : il doit le recevoir."""

    def fail() -> None:
        raise OSError("disque plein")

    with pytest.raises(OSError, match="disque plein"):
        await record_off_loop(fail)
