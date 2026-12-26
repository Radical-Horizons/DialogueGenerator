"""Tests d'intégration pour le router SSE streaming."""
import pytest
import json
from pathlib import Path
from fastapi.testclient import TestClient
from unittest.mock import patch, MagicMock

from api.exceptions import AllLLMProvidersUnavailableError, ValidationException
from api.main import app
from api.routers.auth import get_current_user
from api.schemas.dialogue import ContextSelection
from core.llm.errors import LLMProviderError
from core.llm.llm_client import ILLMClient
from core.llm.usage_recording import INTERRUPTED_MESSAGE
from services.generation_stream import SERVER_STOPPED_MESSAGE
from services.generation_stream import INTERNAL_ERROR_MESSAGE

@pytest.fixture
def client():
    """Client de test FastAPI."""
    return TestClient(app)


# Anciens tests pour /generate/stream (endpoint supprimé) retirés.
# Le flux streaming est couvert par test_create_job_and_stream_real_generation,
# test_cancel_job et test_cleanup_automatic_after_completion (jobs + stream).


@pytest.mark.asyncio
async def test_create_job_and_stream_real_generation(client: TestClient, monkeypatch):
    """Test que le streaming utilise la vraie génération Unity via orchestrateur."""
    
    # Créer un job
    context_selection = ContextSelection(
        characters_full=["character_1"],
        characters_excerpt=[],
        locations_full=[],
        locations_excerpt=[],
        items_full=[],
        items_excerpt=[],
        species_full=[],
        species_excerpt=[],
        communities_full=[],
        communities_excerpt=[],
        dialogues_examples=[],
        scene_location=None
    )
    
    job_request = {
        "user_instructions": "Test dialogue",
        "context_selections": context_selection.model_dump(mode='json'),
            "llm_model_identifier": "gpt-5.6-luna"
    }
    
    response = client.post("/api/v1/dialogues/generate/jobs", json=job_request)
    assert response.status_code == 201
    
    job_data = response.json()
    assert "job_id" in job_data
    assert "stream_url" in job_data
    
    # Streamer le job (avec mock de l'orchestrateur pour éviter vrai appel LLM)
    with patch('services.unity_dialogue_orchestrator.UnityDialogueOrchestrator') as mock_orchestrator_class:
        # Mock de l'orchestrateur
        mock_orchestrator = MagicMock()
        mock_orchestrator_class.return_value = mock_orchestrator
        
        # Mock des événements (doit accepter request_data et check_cancelled)
        from services.unity_dialogue_orchestrator import GenerationEvent
        
        async def mock_events(request_data, check_cancelled):
            yield GenerationEvent(type='step', data={'step': 'Prompting'})
            yield GenerationEvent(type='step', data={'step': 'Generating'})
            yield GenerationEvent(type='step', data={'step': 'Validating'})
            yield GenerationEvent(type='metadata', data={'tokens': 100, 'cost': 0.001})
            yield GenerationEvent(type='complete', data={
                'result': {
                    'json_content': '{"nodes": [{"id": "START", "text": "Test"}]}',
                    'title': 'Test Dialogue',
                    'raw_prompt': 'Test prompt',
                    'prompt_hash': 'hash123',
                    'estimated_tokens': 100,
                    'warning': None,
                    'structured_prompt': None,
                    'reasoning_trace': None
                }
            })
        
        mock_orchestrator.generate_with_events = mock_events
        
        # Streamer le job
        stream_response = client.get(job_data["stream_url"])
        assert stream_response.status_code == 200
        assert stream_response.headers['content-type'] == 'text/event-stream; charset=utf-8'
        
        # Parser les événements SSE
        events = []
        for line in stream_response.text.split('\n'):
            if line.startswith('data:'):
                data_str = line[5:].strip()
                if data_str:
                    events.append(json.loads(data_str))
        
        # Vérifier séquence événements
        assert len(events) >= 4
        assert events[0] == {"type": "step", "step": "Prompting"}
        assert events[1] == {"type": "step", "step": "Generating"}
        assert events[2] == {"type": "step", "step": "Validating"}
        
        # Vérifier metadata
        metadata_events = [e for e in events if e.get('type') == 'metadata']
        assert len(metadata_events) > 0
        assert metadata_events[0]['tokens'] == 100
        
        # Vérifier complete avec résultat Unity JSON
        complete_events = [e for e in events if e.get('type') == 'complete']
        assert len(complete_events) > 0
        result = complete_events[0]['result']
        assert 'json_content' in result
        assert 'title' in result
        assert result['title'] == 'Test Dialogue'


def test_cancel_job(client: TestClient):
    """Test que l'annulation d'un job fonctionne."""
    
    # Créer un job
    context_selection = ContextSelection(
        characters_full=["character_1"],
        characters_excerpt=[],
        locations_full=[],
        locations_excerpt=[],
        items_full=[],
        items_excerpt=[],
        species_full=[],
        species_excerpt=[],
        communities_full=[],
        communities_excerpt=[],
        dialogues_examples=[],
        scene_location=None
    )
    
    job_request = {
        "user_instructions": "Test dialogue",
        "context_selections": context_selection.model_dump(mode='json'),
            "llm_model_identifier": "gpt-5.6-luna"
    }
    
    response = client.post("/api/v1/dialogues/generate/jobs", json=job_request)
    assert response.status_code == 201
    job_id = response.json()["job_id"]
    
    # Annuler le job
    cancel_response = client.post(f"/api/v1/dialogues/generate/jobs/{job_id}/cancel")
    assert cancel_response.status_code == 200
    
    cancel_data = cancel_response.json()
    assert cancel_data["success"] is True
    assert cancel_data["job_id"] == job_id


def test_stream_job_uses_job_id_as_orchestrator_request_id(client: TestClient, monkeypatch):
    """Test que le routeur de stream passe le job_id comme request_id orchestrateur."""
    context_selection = ContextSelection(
        characters_full=["character_1"],
        characters_excerpt=[],
        locations_full=[],
        locations_excerpt=[],
        items_full=[],
        items_excerpt=[],
        species_full=[],
        species_excerpt=[],
        communities_full=[],
        communities_excerpt=[],
        dialogues_examples=[],
        scene_location=None
    )
    job_request = {
        "user_instructions": "Test dialogue",
        "context_selections": context_selection.model_dump(mode='json'),
        "llm_model_identifier": "gpt-5.6-luna"
    }
    response = client.post("/api/v1/dialogues/generate/jobs", json=job_request)
    assert response.status_code == 201
    job_id = response.json()["job_id"]

    received_request_ids = {}

    def fake_get_unity_orchestrator(request, request_id: str):
        received_request_ids["value"] = request_id

        async def fake_events(request_data, check_cancelled):
            from services.unity_dialogue_orchestrator import GenerationEvent
            yield GenerationEvent(
                type="complete",
                data={
                    "result": {
                        "json_content": "{\"nodes\": []}",
                        "title": "Test Dialogue",
                        "raw_prompt": "Test prompt",
                        "prompt_hash": "hash123",
                        "estimated_tokens": 100,
                        "warning": None,
                        "structured_prompt": None,
                        "reasoning_trace": None,
                    }
                },
            )

        fake_orchestrator = MagicMock()
        fake_orchestrator.generate_with_events = fake_events
        return fake_orchestrator

    monkeypatch.setattr("api.routers.streaming.get_unity_dialogue_orchestrator", fake_get_unity_orchestrator)

    stream_url = response.json()["stream_url"]
    stream_response = client.get(stream_url)
    assert stream_response.status_code == 200
    assert '"type": "complete"' in stream_response.text
    assert received_request_ids.get("value") == job_id


@pytest.mark.asyncio
async def test_cleanup_automatic_after_completion(client: TestClient, monkeypatch, caplog):
    """Test que le cleanup automatique fonctionne après génération normale (Task 5 - Story 0.8)."""
    from api.services.generation_job_manager import get_job_manager
    
    # Créer un job
    context_selection = ContextSelection(
        characters_full=["character_1"],
        characters_excerpt=[],
        locations_full=[],
        items_excerpt=[],
        species_full=[],
        species_excerpt=[],
        communities_full=[],
        communities_excerpt=[],
        dialogues_examples=[],
        scene_location=None
    )
    
    job_request = {
        "user_instructions": "Test dialogue",
        "context_selections": context_selection.model_dump(mode='json'),
            "llm_model_identifier": "gpt-5.6-luna"
    }
    
    response = client.post("/api/v1/dialogues/generate/jobs", json=job_request)
    assert response.status_code == 201
    job_id = response.json()["job_id"]
    
    job_manager = get_job_manager()
    
    # Mock de l'orchestrateur pour retourner un événement complete
    with patch('services.unity_dialogue_orchestrator.UnityDialogueOrchestrator') as mock_orchestrator_class:
        mock_orchestrator = MagicMock()
        mock_orchestrator_class.return_value = mock_orchestrator
        
        from services.unity_dialogue_orchestrator import GenerationEvent
        
        async def mock_events(request_data, check_cancelled):
            yield GenerationEvent(type='step', data={'step': 'Prompting'})
            yield GenerationEvent(type='step', data={'step': 'Generating'})
            yield GenerationEvent(type='step', data={'step': 'Validating'})
            yield GenerationEvent(type='complete', data={
                'result': {
                    'json_content': '{"nodes": []}',
                    'title': 'Test Dialogue',
                    'raw_prompt': 'Test prompt',
                    'prompt_hash': 'hash123',
                    'estimated_tokens': 100,
                    'warning': None,
                    'structured_prompt': None,
                    'reasoning_trace': None
                }
            })
        
        mock_orchestrator.generate_with_events = mock_events
        
        stream_url = response.json()["stream_url"]
        stream_response = client.get(stream_url)
        assert stream_response.status_code == 200
        
        # Lire tous les événements pour déclencher le cleanup
        content = stream_response.text
        assert '"type": "complete"' in content

        # Attendre conditionnellement la fin du cleanup (évite sleep fixe flaky)
        import asyncio
        job = None
        for _ in range(200):
            job = job_manager.get_job(job_id)
            if job is not None and job.get("status") == "completed":
                break
            await asyncio.sleep(0.01)
        assert job is not None
        assert job["status"] == "completed"
        
        # Vérifier que les logs de cleanup automatique sont présents
        log_records = [r for r in caplog.records if 'Génération terminée, cleanup automatique' in r.message]
        assert len(log_records) > 0, "Les logs de cleanup automatique doivent être présents"
        
        # Vérifier que les métadonnées sont dans les logs
        log_message = log_records[0].message
        assert f"job_id: {job_id}" in log_message
        assert "durée:" in log_message
        assert "timestamp:" in log_message


def test_stream_job_when_claim_fails_emits_sse_error(client: TestClient, monkeypatch):
    """Si try_claim_stream_job échoue, le flux SSE doit émettre un événement error."""
    context_selection = ContextSelection(
        characters_full=["character_1"],
        characters_excerpt=[],
        locations_full=[],
        locations_excerpt=[],
        items_full=[],
        items_excerpt=[],
        species_full=[],
        species_excerpt=[],
        communities_full=[],
        communities_excerpt=[],
        dialogues_examples=[],
        scene_location=None,
    )
    job_request = {
        "user_instructions": "Test dialogue",
        "context_selections": context_selection.model_dump(mode="json"),
        "llm_model_identifier": "gpt-5.6-luna",
    }
    response = client.post("/api/v1/dialogues/generate/jobs", json=job_request)
    assert response.status_code == 201
    stream_url = response.json()["stream_url"]
    job_id = response.json()["job_id"]

    from api.services.generation_job_manager import get_job_manager

    jm = get_job_manager()

    async def deny_claim(_jid: str) -> bool:
        return False

    monkeypatch.setattr(jm, "try_claim_stream_job", deny_claim)

    stream_response = client.get(stream_url)
    assert stream_response.status_code == 200
    events = []
    for line in stream_response.text.split("\n"):
        if line.startswith("data:"):
            s = line[5:].strip()
            if s:
                events.append(json.loads(s))
    assert any(e.get("type") == "error" for e in events)
    err = next(e for e in events if e.get("type") == "error")
    assert job_id
    assert "message" in err


@pytest.mark.asyncio
async def test_stream_generation_with_billable_user_sets_context_during_stream(monkeypatch):
    """Le flux SSE doit pousser l'utilisateur facturable aligné sur le job (sse_token), pas seulement le middleware."""
    from api.routers import streaming as streaming_mod
    from api.middleware.billable_user_context import (
        get_billable_user_id,
        push_billable_user_id,
        reset_billable_user_id,
    )

    seen_during_inner: list[str] = []

    async def fake_stream_generation(_job_id: str, _orchestrator, _last_event_id=None):
        seen_during_inner.append(get_billable_user_id())
        yield 'data: {"type":"complete","result":{}}\n\n'

    monkeypatch.setattr(streaming_mod, "stream_generation", fake_stream_generation)

    outer = push_billable_user_id("default_user")
    try:
        chunks: list[str] = []
        async for line in streaming_mod.stream_generation_with_billable_user(
            "job-1", MagicMock(), "alice"
        ):
            chunks.append(line)
        assert seen_during_inner == ["alice"]
        assert get_billable_user_id() == "default_user"
        assert chunks
    finally:
        reset_billable_user_id(outer)


def _minimal_job_request() -> dict:
    """Payload minimal pour POST /generate/jobs (réutilisé par les tests ownership)."""
    context_selection = ContextSelection(
        characters_full=["character_1"],
        characters_excerpt=[],
        locations_full=[],
        locations_excerpt=[],
        items_full=[],
        items_excerpt=[],
        species_full=[],
        species_excerpt=[],
        communities_full=[],
        communities_excerpt=[],
        dialogues_examples=[],
        scene_location=None,
    )
    return {
        "user_instructions": "Test dialogue",
        "context_selections": context_selection.model_dump(mode="json"),
        "llm_model_identifier": "gpt-5.6-luna",
    }


def test_cancel_job_forbidden_for_non_owner(client: TestClient, monkeypatch) -> None:
    """Un utilisateur ne peut pas annuler le job d'un autre (auth réelle simulée)."""
    monkeypatch.setattr(
        "api.routers.streaming.job_ownership_disabled",
        lambda: False,
    )

    async def user_alice() -> dict:
        return {"id": "1", "username": "alice", "email": "alice@example.com"}

    app.dependency_overrides[get_current_user] = user_alice
    try:
        create_resp = client.post(
            "/api/v1/dialogues/generate/jobs",
            json=_minimal_job_request(),
        )
        assert create_resp.status_code == 201
        job_id = create_resp.json()["job_id"]

        async def user_bob() -> dict:
            return {"id": "2", "username": "bob", "email": "bob@example.com"}

        app.dependency_overrides[get_current_user] = user_bob
        cancel_resp = client.post(f"/api/v1/dialogues/generate/jobs/{job_id}/cancel")
        assert cancel_resp.status_code == 403
    finally:
        app.dependency_overrides.pop(get_current_user, None)


@pytest.mark.asyncio
@pytest.mark.parametrize(("extra", "action"), [({}, "opening"), ({"variant": True}, "variant")])
async def test_cancel_returns_draft_and_engaged_cost_and_records_usage(
    tmp_path, monkeypatch, extra: dict[str, bool], action: str
) -> None:
    """Page Générer, interruption en plein flux : brouillon et coût engagé rendus, usage `success=False` inscrit."""
    import asyncio

    from api.routers import streaming as streaming_mod
    from api.services.generation_job_manager import get_job_manager
    from core.llm.openai.stream_parser import StreamChunk
    from services.generation_stream import current_generation_sink
    from services.llm_pricing_service import LLMPricingService
    from services.llm_usage_service import LLMUsageService
    from services.repositories.llm_usage_repository import FileLLMUsageRepository

    usage = LLMUsageService(
        repository=FileLLMUsageRepository(storage_dir=str(tmp_path / "usage")),
        pricing_service=LLMPricingService(),
    )
    payload = '{"title":"T","node":{"displayName":"Accueil","line":"Bienvenue, voyageur fatigué","choices":[{"text":"Merci"}'
    streamed = asyncio.Event()

    class SlowOrchestrator:
        """Orchestrateur qui diffuse la moitié d'un nœud puis attend l'interruption."""

        usage_service = usage

        async def generate_with_events(self, request_data, check_cancelled):
            sink = current_generation_sink()
            sink.begin_call("prompt " * 200)
            for start in range(0, len(payload), 8):
                sink.feed(
                    StreamChunk(
                        event_type="response.function_call_arguments.delta",
                        data={"delta": payload[start : start + 8]},
                    )
                )
            sink.flush()
            streamed.set()
            await asyncio.sleep(30)
            yield  # pragma: no cover

    manager = get_job_manager()
    job_id = manager.create_job(
        {**_minimal_job_request(), "llm_model_identifier": "gpt-6.2-sol", **extra}, owner_username="admin"
    )
    reader = asyncio.create_task(
        _collect(streaming_mod.stream_generation(job_id, SlowOrchestrator()))
    )
    await asyncio.wait_for(streamed.wait(), timeout=5)

    body = await streaming_mod.cancel_job(job_id, {"id": "admin", "username": "admin", "role": "admin"})
    raw = await asyncio.wait_for(reader, timeout=5)
    events = [json.loads(line[6:]) for line in raw.splitlines() if line.startswith("data: ")]

    assert body["success"] is True
    assert body["draft"] == {"title": "Accueil", "line": "Bienvenue, voyageur fatigué", "choices": ["Merci"]}
    assert body["cost_engaged_usd"] > 0
    assert events[-1]["code"] == "cancelled"
    assert events[-1]["draft"] == body["draft"]
    assert events[-1]["cost_engaged_usd"] == body["cost_engaged_usd"]
    assert any(event["type"] == "draft" for event in events)
    records = usage.repository.get_all()
    assert [(record.success, record.interrupted, record.action) for record in records] == [(False, True, action)]
    assert records[0].completion_tokens > 0
    assert records[0].error_message == INTERRUPTED_MESSAGE


@pytest.mark.asyncio
async def test_server_stop_is_not_an_author_interruption(tmp_path) -> None:
    """Tâche annulée par l'arrêt du serveur : le journal et l'usage le disent, `interrupted` reste faux."""
    import asyncio

    from api.routers import streaming as streaming_mod
    from api.services.generation_job_manager import get_job_manager
    from services.generation_stream import current_generation_sink
    from services.llm_pricing_service import LLMPricingService
    from services.llm_usage_service import LLMUsageService
    from services.repositories.llm_usage_repository import FileLLMUsageRepository

    usage = LLMUsageService(
        repository=FileLLMUsageRepository(storage_dir=str(tmp_path / "usage")),
        pricing_service=LLMPricingService(),
    )
    calling = asyncio.Event()

    class SilentOrchestrator:
        """Orchestrateur dont l'appel ne répond jamais."""

        usage_service = usage

        async def generate_with_events(self, request_data, check_cancelled):
            current_generation_sink().begin_call("prompt " * 200)
            calling.set()
            await asyncio.Event().wait()
            yield  # pragma: no cover

    manager = get_job_manager()
    job_id = manager.create_job(
        {**_minimal_job_request(), "llm_model_identifier": "gpt-6.2-sol"}, owner_username="admin"
    )
    task = asyncio.create_task(streaming_mod.run_generation(job_id, SilentOrchestrator()))
    await asyncio.wait_for(calling.wait(), timeout=5)

    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    job = manager.get_job(job_id)
    assert (job["status"], job["error"]) == ("cancelled", SERVER_STOPPED_MESSAGE)
    assert (job["events"][-1]["code"], job["events"][-1]["message"]) == ("cancelled", SERVER_STOPPED_MESSAGE)
    (record,) = usage.repository.get_all()
    assert (record.success, record.interrupted, record.error_message) == (False, False, SERVER_STOPPED_MESSAGE)


@pytest.mark.asyncio
async def test_error_after_partial_draft_returns_draft_and_cost_and_records_usage(tmp_path) -> None:
    """Page Générer, erreur après un brouillon partiel : dernier événement avec brouillon et coût, une ligne `success=False`."""
    from api.routers import streaming as streaming_mod
    from api.services.generation_job_manager import get_job_manager
    from core.llm.openai.stream_parser import StreamChunk
    from services.generation_stream import current_generation_sink
    from services.llm_pricing_service import LLMPricingService
    from services.llm_usage_service import LLMUsageService
    from services.repositories.llm_usage_repository import FileLLMUsageRepository
    from services.unity_dialogue_orchestrator import GenerationEvent

    usage = LLMUsageService(
        repository=FileLLMUsageRepository(storage_dir=str(tmp_path / "usage")),
        pricing_service=LLMPricingService(),
    )
    payload = '{"title":"T","node":{"displayName":"Accueil","line":"Bienvenue, voyag'

    class FailingOrchestrator:
        """Orchestrateur qui diffuse un début de nœud puis signale un échec du fournisseur."""

        usage_service = usage

        async def generate_with_events(self, request_data, check_cancelled):
            sink = current_generation_sink()
            sink.begin_call("prompt " * 200)
            sink.feed(
                StreamChunk(event_type="response.function_call_arguments.delta", data={"delta": payload})
            )
            sink.flush()
            yield GenerationEvent(type="error", data={"message": "refus du fournisseur", "code": "api_error"})

    manager = get_job_manager()
    job_id = manager.create_job(
        {**_minimal_job_request(), "llm_model_identifier": "gpt-6.2-sol"}, owner_username="admin"
    )
    raw = await _collect(streaming_mod.stream_generation(job_id, FailingOrchestrator()))
    events = [json.loads(line[6:]) for line in raw.splitlines() if line.startswith("data: ")]

    last = events[-1]
    assert last["type"] == "error" and last["code"] == "api_error"
    assert last["draft"] == {"title": "Accueil", "line": "Bienvenue, voyag", "choices": []}
    assert last["cost_engaged_usd"] > 0
    assert [record.success for record in usage.repository.get_all()] == [False]


_DISK_ERROR = PermissionError("[Errno 13] Permission denied: '/srv/app/data/app.db'")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("error", "expected"),
    [
        (_DISK_ERROR, INTERNAL_ERROR_MESSAGE),
        (ValidationException(message="Aucun PNJ choisi."), "Aucun PNJ choisi."),
        (AllLLMProvidersUnavailableError(message="gpt-6.1-terra : 503"), str(LLMProviderError(503))),
        (LLMProviderError(429, provider_detail="org-123 : quota"), str(LLMProviderError(429))),
    ],
)
async def test_unexpected_error_text_stays_in_the_log(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path, error: Exception, expected: str
) -> None:
    """Vrai orchestrateur, appel interrompu : le flux et le statut ne montrent que les messages métier
    et ceux du fournisseur ; la ligne d'usage garde le texte réel."""
    from api.routers import streaming as streaming_mod
    from api.services.generation_job_manager import get_job_manager
    from core.llm.openai.stream_parser import StreamChunk
    from services.llm_pricing_service import LLMPricingService
    from services.llm_usage_service import LLMUsageService
    from services.repositories.llm_usage_repository import FileLLMUsageRepository
    from services.unity_dialogue_orchestrator import UnityDialogueOrchestrator

    class BrokenClient(ILLMClient):
        """Client diffusé qui échoue après un premier morceau."""

        async def generate_variants(self, prompt, **_kwargs):
            raise AssertionError("la branche diffusée doit être prise")

        async def generate_variants_streaming(self, **_kwargs):
            yield StreamChunk(event_type="response.function_call_arguments.delta", data={"delta": '{"title":"T"'})
            raise error

    monkeypatch.setattr(
        "services.unity_dialogue_orchestrator.LLMClientFactory.create_client", lambda **_kwargs: BrokenClient()
    )
    usage = LLMUsageService(
        repository=FileLLMUsageRepository(storage_dir=str(tmp_path / "usage")),
        pricing_service=LLMPricingService(),
    )
    context_builder = MagicMock()
    context_builder.get_characters_names.return_value = ["character_1"]
    context_builder.serialize_context_to_text.return_value = "Contexte"
    prompt_engine = MagicMock()
    prompt_engine.build_prompt.return_value.raw_prompt = "prompt " * 200
    orchestrator = UnityDialogueOrchestrator(
        dialogue_service=MagicMock(context_builder=context_builder),
        prompt_engine=prompt_engine,
        skill_service=MagicMock(),
        trait_service=MagicMock(),
        config_service=MagicMock(),
        usage_service=usage,
        request_id="req-9",
    )
    manager = get_job_manager()
    job_id = manager.create_job(_minimal_job_request(), owner_username="admin")

    raw = await _collect(streaming_mod.stream_generation(job_id, orchestrator))

    events = [json.loads(line[6:]) for line in raw.splitlines() if line.startswith("data: ")]
    assert (events[-1]["type"], events[-1]["message"]) == ("error", expected)
    assert manager.get_job(job_id)["error"] == expected
    assert [record.error_message for record in usage.repository.get_all()] == [str(error)]


async def _collect(stream) -> str:
    """Concatène un flux SSE."""
    return "".join([chunk async for chunk in stream])
