"""``POST /api/v1/llm-usage/calls/{call_id}/option-kept`` : option gardée d'une réplique (20.11 lot C)."""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path
from typing import Iterator
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_document_persistence_service, get_llm_usage_service
from api.main import app
from api.routers.auth import get_current_user
from models.llm_usage import LLMUsageRecord
from services.dialogue_access import DialogueAccessDeniedError
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_service import LLMUsageService
from services.repositories.llm_usage_repository import FileLLMUsageRepository

URL = "/api/v1/llm-usage/calls/{call_id}/option-kept"
# Utilisateur facturé que pose le middleware quand l'authentification est coupée (pytest).
OWNER = "admin"
BODY = {"dialogue_id": "scene_test", "node_id": "NODE_B", "option_rank": 2, "option_count": 3}


def _record(call_id: str, owner: str) -> LLMUsageRecord:
    """Record d'un appel réussi de ``owner``, encore rattaché à l'id généré."""
    return LLMUsageRecord(
        request_id="job-1",
        call_id=call_id,
        timestamp=datetime.now(UTC),
        model_name="gpt-6-luna",
        prompt_tokens=100,
        completion_tokens=50,
        total_tokens=150,
        estimated_cost=0.001,
        duration_ms=900,
        success=True,
        endpoint="graph/generate-node/stream",
        billable_user_id=owner,
        dialogue_id="scene_test",
        node_id="NODE_GEN",
    )


@pytest.fixture
def usage_service(tmp_path: Path) -> LLMUsageService:
    """Suivi d'usage sur fichiers temporaires : un appel de l'utilisateur, un d'un tiers."""
    repository = FileLLMUsageRepository(storage_dir=str(tmp_path))
    repository.save(_record("call-own", OWNER))
    repository.save(_record("call-other", "someone-else"))
    return LLMUsageService(repository=repository, pricing_service=LLMPricingService())


@pytest.fixture
def persistence() -> MagicMock:
    """Droits sur les dialogues : édition accordée par défaut."""
    service = MagicMock()
    service.access.require_edit.return_value = None
    return service


@pytest.fixture
def client(usage_service: LLMUsageService, persistence: MagicMock) -> Iterator[TestClient]:
    """Client avec un auteur connecté et les dépendances remplacées."""
    app.dependency_overrides[get_llm_usage_service] = lambda: usage_service
    app.dependency_overrides[get_document_persistence_service] = lambda: persistence
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "1",
        "username": "author",
        "role": "user",
        "is_active": True,
    }
    try:
        yield TestClient(app)
    finally:
        for dependency in (get_llm_usage_service, get_document_persistence_service, get_current_user):
            app.dependency_overrides.pop(dependency, None)


def test_option_kept_records_rank_and_links_node(
    client: TestClient, usage_service: LLMUsageService
) -> None:
    """Le rang et le nombre sont inscrits, le record rattaché au nœud final."""
    response = client.post(URL.format(call_id="call-own"), json=BODY)

    assert response.status_code == 200, response.text
    assert response.json() == {"call_id": "call-own", "option_rank": 2, "option_count": 3}
    record = usage_service.get_call("call-own")
    assert record is not None
    assert (record.option_rank, record.option_count) == (2, 3)
    assert (record.dialogue_id, record.node_id) == ("scene_test", "NODE_B")


def test_option_kept_refuses_call_of_another_user(
    client: TestClient, usage_service: LLMUsageService
) -> None:
    """L'appel d'un tiers ne se distingue pas d'un appel absent, et reste intact."""
    response = client.post(URL.format(call_id="call-other"), json=BODY)

    assert response.status_code == 404
    record = usage_service.get_call("call-other")
    assert record is not None and record.option_rank is None


def test_option_kept_refuses_call_of_another_dialogue(
    client: TestClient, usage_service: LLMUsageService
) -> None:
    """Un appel déjà rattaché à un autre dialogue ne s'y réattribue pas, même éditable."""
    response = client.post(URL.format(call_id="call-own"), json={**BODY, "dialogue_id": "scene_other"})

    assert response.status_code == 404
    record = usage_service.get_call("call-own")
    assert record is not None
    assert (record.dialogue_id, record.node_id, record.option_rank) == ("scene_test", "NODE_GEN", None)


def test_option_kept_unknown_call_is_404(client: TestClient) -> None:
    """Appel inconnu : 404."""
    assert client.post(URL.format(call_id="nope"), json=BODY).status_code == 404


def test_option_kept_requires_edit_right(
    client: TestClient, persistence: MagicMock, usage_service: LLMUsageService
) -> None:
    """Sans droit d'édition du dialogue, rien n'est inscrit."""
    persistence.access.require_edit.side_effect = DialogueAccessDeniedError("lecture seule")

    response = client.post(URL.format(call_id="call-own"), json=BODY)

    assert response.status_code == 403
    record = usage_service.get_call("call-own")
    assert record is not None and record.option_rank is None


def test_option_kept_refuses_guest(client: TestClient) -> None:
    """Invité : refusé."""
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "guest-1",
        "username": "guest",
        "role": "guest",
        "is_active": True,
    }
    assert client.post(URL.format(call_id="call-own"), json=BODY).status_code == 403


@pytest.mark.parametrize(
    "patch",
    [{"option_rank": 4, "option_count": 3}, {"option_rank": 0}, {"node_id": ""}],
)
def test_option_kept_rejects_invalid_body(client: TestClient, patch: dict) -> None:
    """Rang hors bornes ou nœud vide : 422."""
    assert client.post(URL.format(call_id="call-own"), json={**BODY, **patch}).status_code == 422
