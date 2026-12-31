"""Prompts, réponses et coûts d'une scène : à tout compte (l'invité : ``test_guest_deny_by_default``)."""

from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_config_service, get_llm_usage_service
from api.main import app
from api.routers.auth import get_current_user
from models.llm_usage import LLMUsageRecord
from services.configuration_service import ConfigurationService
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_service import LLMUsageService
from services.repositories.llm_usage_repository import FileLLMUsageRepository
from services.repositories.sqlite.connection import DatabaseConnection

SECRET = "Le prompt payé par l'autrice"
READS = (
    "/api/v1/unity-dialogues/graph/prompt?dialogue_id={scene}&node_id=START",
    "/api/v1/llm-usage/dialogue/{scene}/costs",
    "/api/v1/llm-usage/dialogue/{scene}/generation-logs",
    "/api/v1/llm-usage/dialogue/{scene}/nodes/START/context-relevance",
    "/api/v1/llm-usage/dialogue/{scene}/nodes/START/context-usage",
    "/api/v1/llm-usage/dialogue/{scene}/context-relevance-history",
)


def _login(user_id: str, role: str = "writer") -> None:
    app.dependency_overrides[get_current_user] = lambda: {
        "id": user_id, "username": user_id, "role": role, "is_active": True
    }


@pytest.fixture
def usage(tmp_path: Path) -> FileLLMUsageRepository:
    """Un appel écrit pour la même réplique ``START`` de deux scènes."""
    repository = FileLLMUsageRepository(storage_dir=str(tmp_path / "usage"))
    for scene in ("scene-a", "scene-b"):
        repository.save(
            LLMUsageRecord(
                request_id=f"req-{scene}",
                call_id=f"call-{scene}",
                timestamp=datetime.now(UTC),
                model_name="gpt-6.2-sol",
                prompt_tokens=10,
                completion_tokens=5,
                total_tokens=15,
                estimated_cost=0.01,
                duration_ms=100,
                success=True,
                endpoint="generate-node",
                dialogue_id=scene,
                node_id="START",
                prompt=SECRET,
                response="Réponse",
            )
        )
    return repository


@pytest.fixture
def client(
    tmp_path: Path, isolated_app_database: DatabaseConnection, usage: FileLLMUsageRepository
) -> Iterator[TestClient]:
    """``scene-a`` appartient à writer-a, ``scene-b`` à writer-b."""
    config = MagicMock(spec=ConfigurationService)
    for folder in ("dialogues", "layouts", "journal"):
        (tmp_path / folder).mkdir()
        getattr(config, f"get_unity_{folder}_path").return_value = tmp_path / folder
    for user_id, role in (("writer-a", "writer"), ("writer-b", "writer"), ("admin-a", "admin")):
        isolated_app_database.execute(
            "INSERT INTO users(id, username, role, is_active, created_at, updated_at)"
            " VALUES (?, ?, ?, 1, datetime('now'), datetime('now'))",
            (user_id, user_id, role),
        )
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_llm_usage_service] = lambda: LLMUsageService(
        repository=usage, pricing_service=LLMPricingService()
    )
    test_client = TestClient(app)
    document = {
        "schemaVersion": "1.2.0",
        "nodes": [{"id": "START", "speaker": "PNJ", "line": "Bonjour.", "nextNode": "END"}],
    }
    try:
        for letter in "ab":
            _login(f"writer-{letter}")
            created = test_client.put(
                f"/api/v1/documents/scene-{letter}", json={"document": document, "revision": 1}
            )
            assert created.status_code == 200, created.text
        yield test_client
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize("scene", ["scene-a", "scene-a.json"])
@pytest.mark.parametrize("url", READS)
def test_every_account_reads_the_calls_of_a_scene(client: TestClient, url: str, scene: str) -> None:
    """Le contrôle est celui de la scène, que tout compte lit."""
    path = url.format(scene=scene)

    statuses = []
    for user_id, role in (("writer-a", "writer"), ("writer-b", "writer"), ("admin-a", "admin")):
        _login(user_id, role)
        statuses.append(client.get(path).status_code)

    assert statuses == [200, 200, 200]


def test_the_author_still_reads_the_prompt(client: TestClient) -> None:
    """Le nom avec ou sans ``.json`` mène aux mêmes appels."""
    _login("writer-a")

    prompt = client.get(READS[0].format(scene="scene-a.json")).json()
    logs = client.get(READS[2].format(scene="scene-a.json")).json()

    assert (prompt["raw_prompt"], logs["total_count"]) == (SECRET, 1)


def test_the_call_of_another_scene_is_not_served_under_mine(client: TestClient) -> None:
    """``call_id`` d'une autre scène : prompt reconstruit, pas le sien."""
    _login("writer-b")

    response = client.get(f"{READS[0].format(scene='scene-b')}&call_id=call-scene-a")

    assert response.status_code == 200
    assert SECRET not in response.text


@pytest.mark.parametrize(
    ("user_id", "role", "scenes"),
    [
        ("writer-a", "writer", {"scene-a", "scene-b"}),
        ("admin-a", "admin", {"scene-a", "scene-b"}),
        ("invite", "guest", set()),
    ],
)
def test_the_cost_list_names_only_readable_scenes(
    client: TestClient, user_id: str, role: str, scenes: set[str]
) -> None:
    """La comparaison des coûts nomme à un compte toutes les scènes, à un invité aucune."""
    _login(user_id, role)

    listed = client.get("/api/v1/llm-usage/dialogues/costs").json()

    assert {entry["dialogue_id"] for entry in listed["dialogues"]} == scenes
    assert listed["total_dialogues"] == len(scenes)


def test_a_colleague_marks_a_reply_deleted_then_restores_it(
    client: TestClient, usage: FileLLMUsageRepository
) -> None:
    """La scène d'un autre s'écrit, historique compris ; elle doit être nommée."""
    url = "/api/v1/llm-usage/nodes/START/mark-deleted"

    _login("writer-b")
    unnamed = client.post(url)
    done = client.post(url, params={"dialogue_id": "scene-a.json"})

    assert unnamed.status_code == 422
    assert (done.status_code, done.json()["found"]) == (200, True)
    assert {record.dialogue_id: record.deleted for record in usage.get_all()} == {
        "scene-a": True, "scene-b": False
    }

    restore = {"url": "/api/v1/llm-usage/nodes/START/restore-calls", "json": {"call_ids": done.json()["call_ids"]}}
    restored = client.post(**restore, params={"dialogue_id": "scene-a"})

    assert restored.json() == {"restored": 1}
    assert not any(record.deleted for record in usage.get_all())


def test_calls_recorded_under_the_file_name_belong_to_the_scene(
    client: TestClient, usage: FileLLMUsageRepository
) -> None:
    """D'anciens appels portent ``D.json`` : même scène, un seul total."""
    old = usage.get_all()[0].model_copy(
        update={"request_id": "ancien", "call_id": "ancien", "dialogue_id": "scene-a.json", "node_id": "N2"}
    )
    usage.save(old)
    _login("writer-a")

    costs = client.get(READS[1].format(scene="scene-a")).json()
    listed = client.get("/api/v1/llm-usage/dialogues/costs").json()["dialogues"]

    assert costs["node_count"] == 2
    assert [(entry["dialogue_id"], entry["node_count"]) for entry in listed] == [("scene-a", 2), ("scene-b", 1)]
