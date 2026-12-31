"""Tests du cleanup périodique partagé par les job managers batch (FR87/FR88)."""

from __future__ import annotations

import asyncio
import json
import os
from pathlib import Path

import pytest

from api.services.batch_node_generation_job_manager import BatchNodeGenerationJobManager
from api.services.batch_validation_job_manager import BatchValidationJobManager
from api.services.in_memory_batch_job_manager import InMemoryBatchJobManager
from api.services.scene_lot_job_manager import SceneLotJobManager


@pytest.mark.asyncio
async def test_cleanup_task_purges_expired_jobs_without_polling() -> None:
    """Un job expiré doit disparaître via le sweep périodique, sans jamais
    appeler get_job — sinon il fuit en mémoire tant que personne ne le poll."""
    manager = InMemoryBatchJobManager(ttl_seconds=0, cleanup_interval_seconds=0.05)
    manager._register("job-1", {"total": 1})
    assert "job-1" in manager._jobs

    await manager.start_cleanup_task()
    try:
        await asyncio.sleep(0.2)
        assert "job-1" not in manager._jobs
    finally:
        await manager.stop_cleanup_task()


@pytest.mark.asyncio
async def test_start_cleanup_task_is_idempotent() -> None:
    """Un second `start_cleanup_task` ne doit pas remplacer la tâche en cours."""
    manager = InMemoryBatchJobManager(cleanup_interval_seconds=60)
    await manager.start_cleanup_task()
    first_task = manager._cleanup_task
    await manager.start_cleanup_task()
    try:
        assert manager._cleanup_task is first_task
    finally:
        await manager.stop_cleanup_task()


@pytest.mark.asyncio
async def test_stop_cleanup_task_without_start_is_a_noop() -> None:
    """Arrêter un cleanup jamais démarré ne doit pas lever d'exception."""
    manager = InMemoryBatchJobManager()
    await manager.stop_cleanup_task()
    assert manager._cleanup_task is None


def test_batch_validation_job_manager_inherits_cleanup() -> None:
    """La sous-classe validation garde bien create_job/set_progress spécifiques."""
    manager = BatchValidationJobManager()
    job_id = manager.create_job(["doc-1", "doc-2"], "writer-1")
    manager.set_progress(job_id, 1)
    job = manager.get_job(job_id)
    assert job is not None
    assert job["document_ids"] == ["doc-1", "doc-2"]
    assert job["total"] == 2
    assert job["current"] == 1
    assert job["status"] == "running"
    assert hasattr(manager, "start_cleanup_task")


def test_batch_node_generation_job_manager_inherits_cleanup() -> None:
    """La sous-classe génération garde bien create_job/set_progress spécifiques."""
    manager = BatchNodeGenerationJobManager()
    job_id = manager.create_job(["n1", "n2"], "writer-1")
    manager.set_progress(job_id, 1, "Réplique 1/2")
    job = manager.get_job(job_id)
    assert job is not None
    assert job["parent_ids"] == ["n1", "n2"]
    assert job["detail"] == "Réplique 1/2"
    assert hasattr(manager, "start_cleanup_task")


@pytest.mark.parametrize(
    "content",
    [b'{"job-1": {"status": "comple', b"[]"],
    ids=["tronque", "liste"],
)
def test_unreadable_state_is_set_aside_not_overwritten(tmp_path: Path, content: bytes) -> None:
    """Un état illisible porte peut-être des textes payés : il est renommé, jamais écrasé."""
    storage = tmp_path / "scene_lot_jobs.json"
    storage.write_bytes(content)

    manager = SceneLotJobManager(storage_path=storage)
    manager._register("job-2", {"total": 1})

    (aside,) = [p for p in tmp_path.iterdir() if p.is_file() and p != storage]
    assert aside.name.startswith("scene_lot_jobs.json.corrupt-")
    assert aside.read_bytes() == content
    assert list(json.loads(storage.read_text(encoding="utf-8"))) == ["job-2"]


def test_unreadable_state_that_cannot_be_moved_stops_the_manager(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Impossible à mettre de côté : le gestionnaire ne démarre pas, plutôt que d'écraser."""
    storage = tmp_path / "scene_lot_jobs.json"
    storage.write_bytes(b"{")

    def _held(_source: Path, _target: Path) -> None:
        raise PermissionError("fichier tenu par un autre processus")

    monkeypatch.setattr(os, "replace", _held)

    with pytest.raises(PermissionError):
        SceneLotJobManager(storage_path=storage)

    assert storage.read_bytes() == b"{"
