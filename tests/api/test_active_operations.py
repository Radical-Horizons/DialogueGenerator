"""Compte des opérations en cours dans ``/health`` : le déploiement redémarre à zéro."""
from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from fastapi.testclient import TestClient

from api.main import app
from api.middleware.active_requests import ActiveRequestsMiddleware
from api.services.generation_job_manager import GenerationJobManager
from api.services.in_memory_batch_job_manager import InMemoryBatchJobManager


@pytest.mark.asyncio
async def test_streamed_generation_counts_until_its_last_byte() -> None:
    """Une génération diffusée est encore en cours quand ses en-têtes sont partis."""
    release = asyncio.Event()
    probe = FastAPI()
    probe.state.active_requests = 0
    probe.add_middleware(ActiveRequestsMiddleware)

    async def words() -> AsyncIterator[str]:
        yield "un"
        await release.wait()
        yield "deux"

    @probe.post("/generer")
    async def generate() -> StreamingResponse:
        return StreamingResponse(words())

    @probe.post("/panne")
    async def broken() -> None:
        raise RuntimeError("panne")

    @probe.get("/lire")
    async def read() -> int:
        return probe.state.active_requests

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=probe, raise_app_exceptions=False), base_url="http://t"
    ) as client:
        generation = asyncio.create_task(client.post("/generer"))
        while probe.state.active_requests == 0:
            await asyncio.sleep(0)

        # La lecture elle-même ne compte pas, sinon l'attente ne finirait jamais.
        assert (await client.get("/lire")).json() == 1
        release.set()
        assert (await generation).text == "undeux"
        assert (await client.post("/panne")).status_code == 500

    assert probe.state.active_requests == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("manager_class", [GenerationJobManager, InMemoryBatchJobManager])
async def test_live_tasks_are_counted_and_finished_ones_are_not(
    manager_class: type[GenerationJobManager] | type[InMemoryBatchJobManager],
) -> None:
    """Seule une tâche qui tourne compte ; une terminée reste inscrite sans bloquer."""
    manager = manager_class()
    release = asyncio.Event()
    running = asyncio.create_task(asyncio.wait_for(release.wait(), timeout=5))
    finished = asyncio.create_task(asyncio.sleep(0))
    manager.register_task("en-cours", running)
    manager.register_task("finie", finished)
    await finished

    assert manager.live_task_count() == 1
    release.set()
    await running
    assert manager.live_task_count() == 0


def test_health_adds_requests_and_jobs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """``/health`` additionne les cinq gestionnaires de générations et les requêtes ouvertes."""
    monkeypatch.setenv("APP_DATABASE", str(tmp_path / "boot" / "app.db"))
    monkeypatch.setenv("ADMIN_PASSWORD", "test12345")

    with TestClient(app) as client:
        assert client.get("/health").json()["active_operations"] == 0
        assert len(app.state.job_managers) == 5

        for manager in app.state.job_managers:
            monkeypatch.setattr(manager, "live_task_count", lambda: 1)
        app.state.active_requests += 2
        try:
            assert client.get("/health").json()["active_operations"] == 7
        finally:
            app.state.active_requests -= 2
