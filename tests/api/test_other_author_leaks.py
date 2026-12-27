"""Ce qu'un autre auteur ne doit ni lire ni subir : historique, exports, nom repris, essais, lots."""

import json
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import (
    get_config_service,
    get_dialogue_tree_expansion_service,
    get_export_log_service,
    get_llm_usage_service,
    get_scene_lot_job_manager,
    get_template_ab_testing_service,
    get_template_service,
)
from api.main import app
from api.routers.auth import get_current_user
from api.services.scene_lot_job_manager import SceneLotJobManager
from models.llm_usage import LLMUsageRecord
from services.configuration_service import ConfigurationService
from services.export_log_service import ExportLogService
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_service import LLMUsageService
from services.repositories.llm_usage_repository import FileLLMUsageRepository
from services.repositories.sqlite.connection import DatabaseConnection
from services.template_ab_testing_service import TemplateABTestingService
from services.template_service import TemplateService

SECRET = "le roi est un imposteur"
PROMPT = "/api/v1/unity-dialogues/graph/prompt?dialogue_id=scene-a&node_id=START"
LOTS = "/api/v1/unity-dialogues/graph/scene-lots"


class Team:
    """Deux autrices, un administrateur, et ce que chacun laisse sur le serveur."""

    def __init__(self, folder: Path, database: DatabaseConnection) -> None:
        self.folder = folder
        self.usage = FileLLMUsageRepository(storage_dir=str(folder / "usage"))
        self.exports = ExportLogService(logs_dir=folder / "exports")
        self.jobs = SceneLotJobManager(storage_path=folder / "lots.json")
        config = MagicMock(spec=ConfigurationService)
        for name in ("dialogues", "layouts", "journal"):
            (folder / name).mkdir()
            getattr(config, f"get_unity_{name}_path").return_value = folder / name
        for name, role in (("writer-a", "writer"), ("writer-b", "writer"), ("admin-a", "admin")):
            database.execute(
                "INSERT INTO users(id, username, role, is_active, created_at, updated_at)"
                " VALUES (?, ?, ?, 1, datetime('now'), datetime('now'))",
                (name, name, role),
            )
        service = LLMUsageService(repository=self.usage, pricing_service=LLMPricingService())
        app.dependency_overrides[get_config_service] = lambda: config
        app.dependency_overrides[get_llm_usage_service] = lambda: service
        app.dependency_overrides[get_export_log_service] = lambda: self.exports
        app.dependency_overrides[get_scene_lot_job_manager] = lambda: self.jobs
        self.client = TestClient(app)

    def login(self, name: str, role: str = "writer") -> None:
        app.dependency_overrides[get_current_user] = lambda: {
            "id": name, "username": name, "role": role, "is_active": True
        }

    def create(self, scene: str, author: str, line: str = "Bonjour.", **document: Any) -> None:
        self.login(author)
        nodes = [{"id": "START", "speaker": "PNJ", "line": line, "nextNode": "END"}]
        response = self.client.put(
            f"/api/v1/documents/{scene}",
            json={"document": {"schemaVersion": "1.2.0", "nodes": nodes, **document}, "revision": 1},
        )
        assert response.status_code == 200, response.text

    def call(self, call_id: str, author: str, scene: str = "scene-a", **fields: Any) -> None:
        self.usage.save(
            LLMUsageRecord(
                **{
                    "request_id": call_id,
                    "call_id": call_id,
                    "timestamp": datetime.now(UTC),
                    "model_name": "gpt-6.2-sol",
                    "prompt_tokens": 10,
                    "completion_tokens": 5,
                    "total_tokens": 15,
                    "estimated_cost": 0.5,
                    "duration_ms": 100,
                    "success": True,
                    "endpoint": "generate-node",
                    "dialogue_id": scene,
                    "node_id": "START",
                    "prompt": SECRET,
                    "response": "Réponse",
                    "billable_user_id": author,
                    **fields,
                }
            )
        )


@pytest.fixture
def team(tmp_path: Path, isolated_app_database: DatabaseConnection) -> Iterator[Team]:
    """L'équipe, sur une base et des dossiers à elle."""
    try:
        yield Team(tmp_path, isolated_app_database)
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize(
    ("reader", "role", "shown"),
    [("writer-a", "writer", True), ("writer-b", "writer", False), ("admin-a", "admin", True)],
)
def test_a_failure_message_is_for_the_author_of_the_call(
    team: Team, monkeypatch: pytest.MonkeyPatch, reader: str, role: str, shown: bool
) -> None:
    """Un refus de format cite la réponse du modèle, donc la scène."""
    team.create("scene-a", "writer-a")
    team.call("c1", "writer-a", success=False, error_message=f"input_value='{SECRET}'")
    monkeypatch.setattr("api.routers.llm_usage.get_billable_user_id", lambda: reader)
    team.login(reader, role)

    (record,) = team.client.get("/api/v1/llm-usage/history").json()["records"]

    assert (record["success"], SECRET in (record["error_message"] or "")) == (False, shown)


def test_an_untitled_scene_of_another_is_not_named_by_its_first_reply(team: Team) -> None:
    """L'historique nomme une scène interdite par son titre ; sans titre, il ne dit rien."""
    team.create("scene-a", "writer-a", line=SECRET)
    team.call("c1", "writer-a")
    team.login("writer-b")

    history = team.client.get("/api/v1/llm-usage/history")

    assert SECRET not in history.text
    assert history.json()["records"][0]["reply"]["state"] == "forbidden"
    assert history.json()["records"][0]["reply"]["scene_title"] is None


def test_the_export_log_covers_only_readable_scenes(team: Team) -> None:
    """Coût, taille et erreurs d'un export ne se lisent qu'avec la scène."""
    for scene, author in (("scene-a", "writer-a"), ("scene-b", "writer-b")):
        team.create(scene, author)
        team.call(scene, author, scene=scene)
        assert team.client.post(
            "/api/v1/dialogues/batch-export", json={"document_ids": [scene]}
        ).status_code == 200

    seen = {}
    for reader, role in (("writer-a", "writer"), ("writer-b", "writer"), ("admin-a", "admin")):
        team.login(reader, role)
        body = team.client.get("/api/v1/exports/logs").json()
        seen[reader] = ({e["dialogue_id"] for e in body["entries"]}, body["total_count"], body["success_count"])

    assert seen == {
        "writer-a": ({"scene-a"}, 1, 1),
        "writer-b": ({"scene-b"}, 1, 1),
        "admin-a": ({"scene-a", "scene-b"}, 2, 2),
    }


@pytest.fixture
def released(team: Team, monkeypatch: pytest.MonkeyPatch) -> Team:
    """Le conteneur de l'app libère les noms dans l'usage et les exports de cette équipe."""
    container = app.state.container
    monkeypatch.setattr(container, "get_llm_usage_service", lambda: MagicMock(repository=team.usage))
    monkeypatch.setattr(container, "get_export_log_service", lambda: team.exports)
    return team


def test_a_reused_name_does_not_bring_the_former_author_calls(released: Team) -> None:
    """A supprime sa scène, B en crée une du même nom : ni prompt, ni coût, ni export de A."""
    team = released
    team.create("scene-a", "writer-a")
    team.call("c1", "writer-a")
    team.exports.log_export({"dialogue_id": "scene-a", "timestamp": "2026-12-26T10:00:00", "cost_eur": 0.4})
    team.login("writer-a")
    assert team.client.delete("/api/v1/documents/scene-a").status_code == 204

    team.create("scene-a", "writer-b")
    team.call("c2", "writer-b", prompt="Le mien", timestamp=datetime.now(UTC))
    prompt = team.client.get(PROMPT)
    logs = team.client.get("/api/v1/llm-usage/dialogue/scene-a/generation-logs")
    exports = team.exports.list_exports(is_shown=lambda name: name == "scene-a")

    assert SECRET not in prompt.text + logs.text
    assert (logs.json()["total_count"], exports.total_count) == (1, 0)
    kept = [record for record in team.usage.get_all() if record.call_id == "c1"]
    assert (kept[0].prompt, kept[0].estimated_cost) == (SECRET, 0.5)
    assert kept[0].dialogue_id is not None and kept[0].dialogue_id.startswith("scene-a (avant le ")


def test_what_i_generated_before_the_first_save_stays_mine(released: Team) -> None:
    """Une ouverture s'écrit avant que la scène ne soit enregistrée : ses appels restent les siens."""
    team = released
    team.call("ouverture", "writer-a")

    team.create("scene-a", "writer-a")
    saved_again = team.client.put(
        "/api/v1/documents/scene-a",
        json={"document": {"schemaVersion": "1.2.0", "nodes": []}, "revision": 1},
    )

    assert saved_again.status_code == 200
    assert [record.dialogue_id for record in team.usage.get_all()] == ["scene-a"]


def test_rerunning_a_trial_needs_both_templates_still_readable(team: Team) -> None:
    """Un template devenu privé ne part plus au modèle par un ancien essai."""
    templates = TemplateService(preset_service=MagicMock(), templates_dir=team.folder / "tpl" / "custom")
    templates._apply_gdd_validation = lambda template: (template, [])  # type: ignore[method-assign]
    trials = TemplateABTestingService(template_service=templates, storage_dir=team.folder / "ab")
    sent: list[str] = []

    class Expansion:
        async def expand(self, **request: Any) -> None:
            sent.append(request["user_instructions"])
            raise RuntimeError("stop")

    app.dependency_overrides[get_template_service] = lambda: templates
    app.dependency_overrides[get_template_ab_testing_service] = lambda: trials
    app.dependency_overrides[get_dialogue_tree_expansion_service] = lambda: Expansion()
    configuration = {
        "name": "n", "characters": ["X"], "locations": ["Y"], "region": "Y", "sceneType": "s",
        "instructions": "brief public",
    }
    team.login("writer-a")
    first, second = (
        team.client.post("/api/v1/templates", json={"name": name, "configuration": configuration}).json()["id"]
        for name in ("un", "deux")
    )
    team.login("writer-b")
    trial = team.client.post(
        "/api/v1/templates/ab-test",
        json={"templateAId": first, "templateBId": second, "generationsPerTemplate": 1, "maxDepth": 1},
    ).json()["testId"]
    allowed = team.client.post(f"/api/v1/templates/ab-test/{trial}/rerun")
    team.login("writer-a")
    made_private = team.client.put(
        f"/api/v1/templates/{second}",
        json={"visibility": "private", "configuration": {**configuration, "instructions": SECRET}},
    )
    team.login("writer-b")
    refused = team.client.post(f"/api/v1/templates/ab-test/{trial}/rerun")

    assert (allowed.status_code, made_private.status_code, refused.status_code) == (202, 200, 404)
    assert sent and SECRET not in sent


def _lot(team: Team, author: str) -> str:
    return team.jobs.create_job(
        dialogue_id="scene-a", owner_username=author, slots=[], model_id="gpt-6.2-sol",
        prompt_tokens=0, completion_tokens=0, estimated_cost_eur=0,
    )


def _launch(team: Team) -> dict[str, Any]:
    response = team.client.post(LOTS, json={"dialogue_id": "scene-a", "slot_keys": ["x"], "dialogue_nodes": []})
    return {"status": response.status_code, "code": response.json()["error"]["code"]}


def test_the_stopped_lot_of_another_does_not_block_the_scene(team: Team) -> None:
    """Personne d'autre que son auteur ne peut l'abandonner : il ne retient donc que lui."""
    team.create("scene-a", "writer-a")
    team.jobs.cancel_job(_lot(team, "writer-b"))

    passed = _launch(team)
    mine = _lot(team, "writer-a")
    team.jobs.cancel_job(mine)
    kept = _launch(team)

    # 422 : le lot demandé est vide, le contrôle des autres lots est donc passé.
    assert passed["status"] == 422
    assert kept == {"status": 409, "code": "SCENE_LOT_EXISTS"}


def test_two_lots_never_write_the_same_scene_together(team: Team) -> None:
    """Celui d'un autre, en cours, refuse un nouveau lot comme la reprise du mien."""
    team.create("scene-a", "writer-a")
    mine = _lot(team, "writer-a")
    team.jobs.cancel_job(mine)
    _lot(team, "writer-b")

    resumed = team.client.post(
        LOTS, json={"dialogue_id": "scene-a", "slot_keys": [], "dialogue_nodes": [], "resume_job_id": mine}
    )
    team.jobs.abandon(mine)

    assert (resumed.status_code, resumed.json()["error"]["code"]) == (409, "SCENE_LOT_BUSY")
    assert _launch(team) == {"status": 409, "code": "SCENE_LOT_BUSY"}
    assert json.loads(resumed.text)["error"]["message"].startswith("Un autre auteur")
