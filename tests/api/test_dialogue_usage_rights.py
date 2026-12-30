"""Prompts, réponses et coûts d'une scène : réservés à qui peut l'ouvrir."""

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
def test_only_who_can_open_the_scene_reads_its_calls(client: TestClient, url: str, scene: str) -> None:
    """Un autre auteur reçoit la même réponse que pour une scène qui n'existe pas."""
    path = url.format(scene=scene)

    _login("writer-b")
    refused = client.get(path)
    unknown = client.get(url.format(scene="scene-inconnue"))
    _login("writer-a")
    own = client.get(path)
    _login("admin-a", "admin")
    admin = client.get(path)

    assert (refused.status_code, unknown.status_code) == (404, 404)
    assert SECRET not in refused.text
    assert (own.status_code, admin.status_code) == (200, 200)


def test_the_author_still_reads_the_prompt(client: TestClient) -> None:
    """Le contrôle ne coupe pas l'accès de l'autrice à ce qu'elle a payé."""
    _login("writer-a")

    prompt = client.get(READS[0].format(scene="scene-a.json")).json()
    logs = client.get(READS[2].format(scene="scene-a.json")).json()

    assert (prompt["raw_prompt"], logs["total_count"]) == (SECRET, 1)


def test_the_call_of_another_scene_is_not_served_under_mine(client: TestClient) -> None:
    """``call_id`` d'une scène d'un autre, demandé sous une scène à soi : prompt reconstruit, pas le sien."""
    _login("writer-b")

    response = client.get(f"{READS[0].format(scene='scene-b')}&call_id=call-scene-a")

    assert response.status_code == 200
    assert SECRET not in response.text


@pytest.mark.parametrize(
    ("user_id", "role", "scenes"),
    [("writer-a", "writer", {"scene-a"}), ("admin-a", "admin", {"scene-a", "scene-b"})],
)
def test_the_cost_list_names_only_readable_scenes(
    client: TestClient, user_id: str, role: str, scenes: set[str]
) -> None:
    """La comparaison des coûts ne nomme pas la scène d'un autre."""
    _login(user_id, role)

    listed = client.get("/api/v1/llm-usage/dialogues/costs").json()

    assert {entry["dialogue_id"] for entry in listed["dialogues"]} == scenes
    assert listed["total_dialogues"] == len(scenes)


def test_marking_a_reply_deleted_needs_the_right_to_write(
    client: TestClient, usage: FileLLMUsageRepository
) -> None:
    """Un autre auteur ne touche pas à l'historique, et la scène doit être nommée."""
    url = "/api/v1/llm-usage/nodes/START/mark-deleted"

    _login("writer-b")
    refused = client.post(url, params={"dialogue_id": "scene-a"})
    unnamed = client.post(url)
    untouched = {record.dialogue_id: record.deleted for record in usage.get_all()}
    _login("writer-a")
    done = client.post(url, params={"dialogue_id": "scene-a.json"})

    assert (refused.status_code, unnamed.status_code) == (403, 422)
    assert untouched == {"scene-a": False, "scene-b": False}
    assert (done.status_code, done.json()["found"]) == (200, True)
    assert {record.dialogue_id: record.deleted for record in usage.get_all()} == {
        "scene-a": True, "scene-b": False
    }

    restore = {"url": "/api/v1/llm-usage/nodes/START/restore-calls", "json": {"call_ids": done.json()["call_ids"]}}
    _login("writer-b")
    refused = client.post(**restore, params={"dialogue_id": "scene-a"})
    _login("writer-a")
    restored = client.post(**restore, params={"dialogue_id": "scene-a"})

    assert (refused.status_code, restored.json()) == (403, {"restored": 1})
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
    assert [(entry["dialogue_id"], entry["node_count"]) for entry in listed] == [("scene-a", 2)]
