"""Les routes des scènes ne tiennent pas la boucle d'événements.

Un seul worker sert tous les auteurs et tous les flux SSE : une lecture ou une écriture de
fichier faite sur la boucle fige tout le monde. Sorties de la boucle, deux écritures peuvent
vraiment se chevaucher : la révision doit continuer à les départager.
"""
from __future__ import annotations

import asyncio
import json
import threading
from pathlib import Path
from typing import Any, Iterator
from unittest.mock import MagicMock

import httpx
import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_config_service
from api.main import app
from api.routers import unity_dialogues
from services.configuration_service import ConfigurationService

DOCUMENT: dict[str, Any] = {
    "schemaVersion": "1.2.0",
    "title": "Le forgeron",
    "nodes": [{"id": "START", "speaker": "Grish", "line": "Bonjour."}],
}


def _on_event_loop() -> bool:
    """Vrai si l'appelant tourne sur la boucle, faux dans un thread de travail."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return False
    return True


@pytest.fixture
def dialogues_dir(tmp_path: Path) -> Path:
    """Dossier des scènes, avec une scène ``forgeron``."""
    directory = tmp_path / "Dialogue"
    directory.mkdir()
    (directory / "forgeron.json").write_text(json.dumps(DOCUMENT), encoding="utf-8")
    return directory


@pytest.fixture
def calls_on_loop(dialogues_dir: Path) -> Iterator[list[bool]]:
    """Pour chaque lecture du chemin des scènes par une route : était-elle sur la boucle ?"""
    calls: list[bool] = []

    def _noted(path: Path) -> Any:
        def read_path() -> Path:
            calls.append(_on_event_loop())
            return path

        return read_path

    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.side_effect = _noted(dialogues_dir)
    config.get_unity_layouts_path.side_effect = _noted(dialogues_dir.parent / "Layouts")
    config.get_unity_journal_path.side_effect = _noted(dialogues_dir.parent / "Journal")
    app.dependency_overrides[get_config_service] = lambda: config
    yield calls
    app.dependency_overrides.pop(get_config_service, None)


@pytest.mark.parametrize(
    ("method", "path", "body"),
    [
        ("GET", "/unity-dialogues", None),
        ("GET", "/unity-dialogues/search?q=bonjour", None),
        ("GET", "/unity-dialogues/forgeron", None),
        ("DELETE", "/unity-dialogues/forgeron", None),
        ("GET", "/documents/check-migration", None),
        ("GET", "/documents/forgeron", None),
        ("PUT", "/documents/forgeron", {"document": DOCUMENT, "revision": 1}),
        ("DELETE", "/documents/forgeron", None),
        ("POST", "/documents/forgeron/preview", {}),
        ("POST", "/documents/forgeron/validate-flag-references", {}),
        ("GET", "/documents/forgeron/layout", None),
        ("PUT", "/documents/forgeron/layout", {"layout": {"nodes": {}}, "revision": 1}),
        ("GET", "/documents/forgeron/journal", None),
        ("PUT", "/documents/forgeron/journal", {"journal": {"entries": {}}, "revision": 1}),
        ("GET", "/documents/forgeron/versions", None),
        ("GET", "/documents/forgeron/versions/v1", None),
        ("PATCH", "/documents/forgeron/versions/v1", {"name": "Essai"}),
    ],
)
def test_scene_routes_leave_the_event_loop_free(
    calls_on_loop: list[bool], method: str, path: str, body: dict[str, Any] | None
) -> None:
    """Chaque route travaille dans un thread, jamais sur la boucle partagée."""
    TestClient(app).request(method, f"/api/v1{path}", json=body)

    assert calls_on_loop, "la route n'a pas été atteinte"
    assert not any(calls_on_loop)


def test_schema_reference_leaves_the_event_loop_free(monkeypatch: pytest.MonkeyPatch) -> None:
    """Le schéma de référence se lit lui aussi hors de la boucle."""
    calls: list[bool] = []

    def noted_schema() -> None:
        calls.append(_on_event_loop())

    monkeypatch.setattr(unity_dialogues, "load_unity_schema", noted_schema)

    assert TestClient(app).get("/api/v1/unity-dialogues/schema").status_code == 200
    assert calls == [False]


async def test_two_overlapping_saves_at_the_same_revision_give_one_200_and_one_409(
    calls_on_loop: list[bool], dialogues_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Le second enregistrement arrive pendant l'écriture du premier : il est refusé."""
    service = app.state.container.get_document_persistence_service()
    second_arrived = threading.Event()
    arrivals: list[int] = []
    overlapped: list[bool] = []
    write_document = service.write_document
    replace_file = service._replace_file

    def arriving(*args: Any, **kwargs: Any) -> int:
        arrivals.append(1)
        if len(arrivals) == 2:
            second_arrived.set()
        return write_document(*args, **kwargs)

    def held_replace(path: Path, content: bytes) -> None:
        if path.name == "forgeron.json":
            overlapped.append(second_arrived.wait(timeout=5))
        replace_file(path, content)

    monkeypatch.setattr(service, "write_document", arriving)
    monkeypatch.setattr(service, "_replace_file", held_replace)

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        responses = await asyncio.gather(
            *(
                client.put(
                    "/api/v1/documents/forgeron",
                    json={"document": {**DOCUMENT, "title": title}, "revision": 1},
                )
                for title in ("Un", "Deux")
            )
        )

    assert overlapped == [True]
    assert sorted(response.status_code for response in responses) == [200, 409]
    winner = next(r for r in responses if r.status_code == 200)
    loser = next(r for r in responses if r.status_code == 409)
    assert winner.json()["revision"] == loser.json()["revision"] == 2
    on_disk = json.loads((dialogues_dir / "forgeron.json").read_text(encoding="utf-8"))
    assert loser.json()["document"]["title"] == on_disk["title"]
