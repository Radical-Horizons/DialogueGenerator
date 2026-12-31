"""Tests API génération batch multi-parents FR88."""

from __future__ import annotations

from typing import Any, Iterator
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import (
    get_batch_node_generation_job_manager,
    get_batch_node_generation_service,
    get_config_service,
    get_context_builder,
    get_cost_governance_service,
    get_graph_prompt_context_factory,
    get_llm_pricing_service,
    get_llm_usage_service,
    get_token_estimation_service,
)
from api.main import app
from api.routers.auth import get_current_user
from api.services.batch_node_generation_job_manager import BatchNodeGenerationJobManager
from services.batch_node_generation_service import (
    BatchNodeGenerationReport,
    BatchNodeGenerationService,
    BatchParentInput,
    BatchParentResult,
)
from services.gdd_context_fingerprint import NotedGddContext
from services.graph_choice_slots import NothingToGenerateError
from services.graph_node_orchestrator import GenerationResult
from services.token_estimation_service import expected_completion_tokens


def _user(user_id: str = "writer-1", role: str = "writer") -> dict[str, object]:
    return {
        "id": user_id,
        "username": user_id,
        "role": role,
        "is_active": True,
    }


def _parent_spec(node_id: str) -> dict[str, Any]:
    return {
        "parent_node_id": node_id,
        "parent_node_content": {
            "speaker": "PNJ",
            "line": "Hello",
            "choices": [{"text": "A"}, {"text": "B"}],
        },
        "context_selections": {},
        "user_instructions": "",
    }


@pytest.fixture
def batch_gen_client() -> Iterator[tuple[TestClient, MagicMock, BatchNodeGenerationJobManager]]:
    """Client API avec service batch génération mocké."""
    batch_service = MagicMock()
    job_manager = BatchNodeGenerationJobManager()
    config = MagicMock()
    usage = MagicMock()
    context_builder = MagicMock()
    context_builder.get_characters_names.return_value = []
    pricing_service = MagicMock()
    pricing_service.calculate_cost.return_value = 0.01
    factory = MagicMock()
    factory.default_system_prompt.return_value = "système"
    factory.build.return_value.render.return_value = "prompt"
    token_service = MagicMock()
    token_service.estimate_tokens.return_value = (12_500, 800)
    cost_service = MagicMock()
    cost_service.check_budget.return_value = {
        "allowed": True,
        "percentage": 0.0,
        "warning": None,
    }

    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_llm_usage_service] = lambda: usage
    app.dependency_overrides[get_context_builder] = lambda: context_builder
    app.dependency_overrides[get_batch_node_generation_service] = lambda: batch_service
    app.dependency_overrides[get_batch_node_generation_job_manager] = lambda: job_manager
    app.dependency_overrides[get_llm_pricing_service] = lambda: pricing_service
    app.dependency_overrides[get_cost_governance_service] = lambda: cost_service
    app.dependency_overrides[get_graph_prompt_context_factory] = lambda: factory
    app.dependency_overrides[get_token_estimation_service] = lambda: token_service
    app.dependency_overrides[get_current_user] = lambda: _user()
    try:
        yield TestClient(app), batch_service, job_manager
    finally:
        app.dependency_overrides.clear()


def test_job_rejects_small_batch(
    batch_gen_client: tuple[TestClient, MagicMock, BatchNodeGenerationJobManager],
) -> None:
    """N < 10 est refusé sur l'endpoint jobs (boucle client attendue)."""
    client, _, _ = batch_gen_client
    response = client.post(
        "/api/v1/unity-dialogues/graph/batch-generate-from-nodes/jobs",
        json={"parents": [_parent_spec(f"n{i}") for i in range(3)]},
    )
    assert response.status_code == 422


def test_job_large_batch_returns_202(
    batch_gen_client: tuple[TestClient, MagicMock, BatchNodeGenerationJobManager],
) -> None:
    """N ≥ 10 crée un job 202."""
    client, batch_service, _ = batch_gen_client
    batch_service.generate_batch = AsyncMock(
        return_value=BatchNodeGenerationReport(
            items=[
                BatchParentResult(
                    parent_node_id=f"n{i}",
                    status="ok",
                    nodes=[{"id": f"child-{i}", "speaker": "PNJ", "line": "x"}],
                    suggested_connections=[
                        {
                            "from": f"n{i}",
                            "to": f"child-{i}",
                            "via_choice_index": 0,
                            "connection_type": "choice",
                        }
                    ],
                )
                for i in range(10)
            ],
            started_at="t0",
            finished_at="t1",
        )
    )
    response = client.post(
        "/api/v1/unity-dialogues/graph/batch-generate-from-nodes/jobs",
        json={"parents": [_parent_spec(f"n{i}") for i in range(10)]},
    )
    assert response.status_code == 202
    body = response.json()
    assert "job_id" in body
    assert body["total"] == 10


def test_job_budget_check_uses_real_parent_count_not_spoofed_header(
    batch_gen_client: tuple[TestClient, MagicMock, BatchNodeGenerationJobManager],
) -> None:
    """Le contrôle budget doit se baser sur len(parents) du body, pas sur
    l'en-tête X-Batch-Parent-Count auto-déclaré par le client (régression :
    ce header ne peut plus, à lui seul, sous-estimer le coût réel)."""
    client, batch_service, _ = batch_gen_client
    batch_service.generate_batch = AsyncMock(
        return_value=BatchNodeGenerationReport(items=[], started_at="t0", finished_at="t1")
    )
    pricing_service = client.app.dependency_overrides[get_llm_pricing_service]()

    real_parent_count = 42
    response = client.post(
        "/api/v1/unity-dialogues/graph/batch-generate-from-nodes/jobs",
        json={"parents": [_parent_spec(f"n{i}") for i in range(real_parent_count)]},
        headers={"X-Batch-Parent-Count": "1"},
    )
    assert response.status_code == 202

    assert pricing_service.calculate_cost.called
    _, kwargs = pricing_service.calculate_cost.call_args
    # Deux choix vides par parent = deux emplacements, chacun au prompt complet.
    assert kwargs["prompt_tokens"] == 12_500 * 2 * real_parent_count
    written_and_reasoned = expected_completion_tokens(800, kwargs["model_name"])
    assert kwargs["completion_tokens"] == written_and_reasoned * 2 * real_parent_count


def test_job_blocked_when_budget_exceeded(
    batch_gen_client: tuple[TestClient, MagicMock, BatchNodeGenerationJobManager],
) -> None:
    """Budget dépassé → 429 QUOTA_EXCEEDED, job jamais créé."""
    client, batch_service, _ = batch_gen_client
    cost_service = client.app.dependency_overrides[get_cost_governance_service]()
    cost_service.check_budget.return_value = {
        "allowed": False,
        "percentage": 104.2,
        "warning": "Monthly quota reached",
    }

    response = client.post(
        "/api/v1/unity-dialogues/graph/batch-generate-from-nodes/jobs",
        json={"parents": [_parent_spec(f"n{i}") for i in range(10)]},
    )

    assert response.status_code == 429
    assert response.json()["error"]["code"] == "QUOTA_EXCEEDED"
    assert not batch_service.generate_batch.called


def test_job_status_and_cancel(
    batch_gen_client: tuple[TestClient, MagicMock, BatchNodeGenerationJobManager],
) -> None:
    """GET status + cancel d'un job."""
    client, batch_service, job_manager = batch_gen_client
    batch_service.generate_batch = AsyncMock(
        return_value=BatchNodeGenerationReport(items=[], started_at="t0", finished_at="t1")
    )
    created = client.post(
        "/api/v1/unity-dialogues/graph/batch-generate-from-nodes/jobs",
        json={"parents": [_parent_spec(f"n{i}") for i in range(10)]},
    )
    job_id = created.json()["job_id"]
    status = client.get(
        f"/api/v1/unity-dialogues/graph/batch-generate-from-nodes/jobs/{job_id}"
    )
    assert status.status_code == 200
    assert status.json()["job_id"] == job_id

    cancelled = client.post(
        f"/api/v1/unity-dialogues/graph/batch-generate-from-nodes/jobs/{job_id}/cancel"
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["cancelled"] is True
    assert job_manager.is_cancelled(job_id)


@pytest.mark.asyncio
async def test_a_skip_is_decided_on_the_error_type_not_its_text() -> None:
    """Le même texte, levé par autre chose que « rien à écrire », reste un échec."""
    orchestrator = MagicMock()
    text = "Toutes les réponses ont déjà une suite : rien à générer."
    orchestrator.generate = AsyncMock(side_effect=[ValueError(text), NothingToGenerateError("Rien.")])

    report = await BatchNodeGenerationService(orchestrator=orchestrator).generate_batch(
        [BatchParentInput(parent, {"choices": [{"text": "a"}]}, {}) for parent in ("p1", "p2")],
        llm_client=MagicMock(),
    )

    assert [item.status for item in report.items] == ["error", "skipped"]


@pytest.mark.asyncio
async def test_service_partial_failure_and_skip() -> None:
    """Échec partiel + skip « déjà connectés »."""
    orchestrator = MagicMock()

    async def _gen(**kwargs: Any) -> GenerationResult:
        pid = kwargs["parent_node_id"]
        if pid == "p2":
            raise NothingToGenerateError("Toutes les réponses ont déjà une suite : rien à générer.")
        if pid == "p3":
            raise RuntimeError("LLM down")
        return GenerationResult(
            nodes=[{"id": f"c-{pid}", "line": "ok"}],
            suggested_connections=[
                {
                    "from": pid,
                    "to": f"c-{pid}",
                    "via_choice_index": 0,
                    "connection_type": "choice",
                }
            ],
            parent_node_id=pid,
            batch_count=1,
        )

    orchestrator.generate = AsyncMock(side_effect=_gen)
    from services.batch_node_generation_service import (
        BatchNodeGenerationService,
        BatchParentInput,
    )

    service = BatchNodeGenerationService(orchestrator=orchestrator)
    llm = MagicMock()
    report = await service.generate_batch(
        [
            BatchParentInput("p1", {"choices": [{"text": "a"}]}, {}),
            BatchParentInput("p2", {"choices": [{"text": "a", "targetNode": "x"}]}, {}),
            BatchParentInput("p3", {"choices": [{"text": "a"}]}, {}),
        ],
        llm_client=llm,
    )
    assert report.ok_count == 1
    assert report.items[1].status == "skipped"
    assert report.items[2].status == "error"
    assert report.total_nodes_generated == 1


@pytest.mark.asyncio
async def test_service_fingerprints_raw_selection_not_enriched_context() -> None:
    """L'empreinte suit le snapshot du nœud : sélection brute, sans la fiche tirée au sort."""
    orchestrator = MagicMock()
    orchestrator.generate = AsyncMock(
        return_value=GenerationResult(
            nodes=[{"id": "c-p1", "line": "ok"}],
            suggested_connections=[],
            parent_node_id="p1",
            batch_count=1,
        )
    )
    from services.batch_node_generation_service import (
        BatchNodeGenerationService,
        BatchParentInput,
    )

    raw_selection = {"characters_full": ["A"]}
    noted = NotedGddContext(raw_selection, "v2:abc")
    note_context = MagicMock(return_value=noted)
    service = BatchNodeGenerationService(orchestrator=orchestrator)

    report = await service.generate_batch(
        [BatchParentInput("p1", {"choices": [{"text": "a"}]}, raw_selection)],
        llm_client=MagicMock(),
        enrich_context=lambda _parent, raw: {**raw, "characters_excerpt": ["Tirée au sort"]},
        note_context=note_context,
    )

    note_context.assert_called_once_with(raw_selection)
    assert report.items[0].context_gdd_content_fingerprint == "v2:abc"
    assert report.items[0].context_gdd_selections == raw_selection


@pytest.mark.asyncio
async def test_service_progress_detail_includes_choice_counters() -> None:
    """Progress detail FR88 : « Nœud i/N — j/k » pendant la génération des choix."""
    orchestrator = MagicMock()

    async def _gen(**kwargs: Any) -> GenerationResult:
        cb = kwargs.get("progress_callback")
        assert cb is not None
        cb(1, 2)
        return GenerationResult(
            nodes=[{"id": "c1", "line": "ok"}],
            suggested_connections=[],
            parent_node_id=kwargs["parent_node_id"],
            batch_count=1,
        )

    orchestrator.generate = AsyncMock(side_effect=_gen)
    from services.batch_node_generation_service import (
        BatchNodeGenerationService,
        BatchParentInput,
    )

    details: list[str] = []
    service = BatchNodeGenerationService(orchestrator=orchestrator)
    await service.generate_batch(
        [
            BatchParentInput(
                "p1",
                {"choices": [{"text": "a"}, {"text": "b"}]},
                {},
            ),
        ],
        llm_client=MagicMock(),
        on_progress=lambda _c, _t, detail: details.append(detail),
    )
    assert any(d == "Réplique 1/1 — 0/2" for d in details)
    assert any(d == "Réplique 1/1 — 1/2" for d in details)


def test_batch_generate_job_idor_cross_user(
    batch_gen_client: tuple[TestClient, MagicMock, BatchNodeGenerationJobManager],
) -> None:
    """Un autre writer ne peut pas lire/annuler le job generate (404)."""
    from api.main import app
    from api.routers.auth import get_current_user

    client, batch_service, _ = batch_gen_client
    batch_service.generate_batch = AsyncMock(
        return_value=BatchNodeGenerationReport(
            items=[], started_at="t0", finished_at="t1"
        )
    )
    created = client.post(
        "/api/v1/unity-dialogues/graph/batch-generate-from-nodes/jobs",
        json={"parents": [_parent_spec(f"n{i}") for i in range(10)]},
    )
    assert created.status_code == 202
    job_id = created.json()["job_id"]

    app.dependency_overrides[get_current_user] = lambda: _user("writer-2")
    try:
        status = client.get(
            f"/api/v1/unity-dialogues/graph/batch-generate-from-nodes/jobs/{job_id}"
        )
        assert status.status_code == 404
        cancel = client.post(
            f"/api/v1/unity-dialogues/graph/batch-generate-from-nodes/jobs/{job_id}/cancel"
        )
        assert cancel.status_code == 404
    finally:
        app.dependency_overrides[get_current_user] = lambda: _user()


@pytest.mark.asyncio
async def test_service_progress_detail_counts_the_whole_batch_on_resume() -> None:
    """Reprise d'un lot : « Nœud n/N » suit le lot complet, pas les seuls parents restants."""
    orchestrator = MagicMock()

    async def _gen(**kwargs: Any) -> GenerationResult:
        return GenerationResult(
            nodes=[{"id": "c1", "line": "ok"}],
            suggested_connections=[],
            parent_node_id=kwargs["parent_node_id"],
            batch_count=1,
        )

    orchestrator.generate = AsyncMock(side_effect=_gen)
    from services.batch_node_generation_service import (
        BatchNodeGenerationService,
        BatchParentInput,
    )

    details: list[str] = []
    service = BatchNodeGenerationService(orchestrator=orchestrator)
    await service.generate_batch(
        [BatchParentInput("p5", {}, {}), BatchParentInput("p6", {}, {})],
        llm_client=MagicMock(),
        on_progress=lambda _c, _t, detail: details.append(detail),
        label_offset=4,
        label_total=6,
    )
    assert details[0] == "Réplique 5/6"
    assert details[-1] == "Réplique 6/6 terminée"
