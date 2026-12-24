"""Boucle des sauvegardes dans le ``lifespan`` (story 10.3, R4)."""

from __future__ import annotations

import asyncio
from pathlib import Path
import threading

import pytest

from services.repositories.sqlite.connection import DatabaseConnection
from services.scene_backup_scheduler import run_scene_backups
from services.scene_backup_service import SceneBackupService
from tests.fixtures.scene_backup_library import SceneLibrary, document


async def _until(condition: object, timeout: float = 10.0) -> None:
    assert callable(condition)
    async with asyncio.timeout(timeout):
        while not condition():
            await asyncio.sleep(0.01)


async def test_loop_backs_up_once_and_survives_errors(
    tmp_path: Path, isolated_app_database: DatabaseConnection
) -> None:
    """Service pas prêt, puis en panne, puis sauvegarde : une seule archive malgré les tours."""
    library = SceneLibrary(tmp_path, isolated_app_database)
    library.write("forgeron", document("Bonjour."))
    library.backups.mkdir()
    leftover = library.backups / ".scenes.zip.abc.tmp"
    leftover.write_bytes(b"PK")
    turns = 0

    def get_service() -> SceneBackupService | None:
        nonlocal turns
        turns += 1
        if turns == 1:
            return None
        if turns == 2:
            raise RuntimeError("panne")
        return library.service

    task = asyncio.create_task(run_scene_backups(get_service, startup_delay=0, tick=0.01))
    try:
        await _until(lambda: turns > 8)
    finally:
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
    assert len(list(library.backups.glob("*.zip"))) == 1
    assert not leftover.exists()


async def test_backup_does_not_hold_the_event_loop(
    tmp_path: Path, isolated_app_database: DatabaseConnection, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Le travail se fait dans un fil : l'API répond pendant ce temps."""
    library = SceneLibrary(tmp_path, isolated_app_database)
    entered, go = threading.Event(), threading.Event()

    def slow_create() -> None:
        entered.set()
        assert go.wait(10)

    monkeypatch.setattr(library.service, "create", slow_create)
    task = asyncio.create_task(
        run_scene_backups(lambda: library.service, startup_delay=0, tick=60)
    )
    try:
        await _until(entered.is_set)
        await asyncio.wait_for(asyncio.sleep(0), 1)
    finally:
        go.set()
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
