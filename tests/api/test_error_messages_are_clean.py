"""Aucun message d'erreur affiché ne montre l'intérieur du programme (story 11.3)."""

from __future__ import annotations

import json
import re
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from httpx import Response

from api.dependencies import get_batch_validation_service, get_cd_rules_service, get_config_service
from api.main import app
from api.routers.auth import get_current_user
from services.batch_validation_service import BatchValidationService
from services.configuration_service import ConfigurationService
from services.context_dropping_rules_service import ContextDroppingRulesService

SCENE = "port-brumeux"
START = f"node-{'a' * 32}"
LATER = f"node-{'b' * 32}"

INTERNALS = {
    "chemin de fichier": re.compile(r"[A-Za-z]:[\\/]|\\\\|/\w+/\w+|\.json\b"),
    "clé JSON": re.compile(
        r"\b(nodes?|choices?|\w+Node|flagId|choiceId|choiceEffects|visibilityConditions|dialogueFlags"
        r"|schemaVersion|\w+_(?:id|ids|path|index|tokens|name|outcome))\b"
    ),
    "identifiant de scène ou de réplique": re.compile(rf"{SCENE}|node-|[0-9a-f]{{8}}-[0-9a-f]{{4}}"),
    "classe d'exception": re.compile(r"\b\w+(Error|Exception)\b"),
    "texte anglais": re.compile(
        r"\b(is|not|does|should|must|required|Expecting|Extra data|Input|Field|value|found|line \d)\b"
    ),
}


@dataclass
class Site:
    """Application servie sur un dossier de scènes temporaire."""

    client: TestClient
    scenes: Path
    config: MagicMock

    def store(self, content: Any, document_id: str = SCENE) -> None:
        """Pose un fichier de scène ; une chaîne est écrite telle quelle."""
        text = content if isinstance(content, str) else json.dumps(content, ensure_ascii=False)
        (self.scenes / f"{document_id}.json").write_text(text, encoding="utf-8")


@pytest.fixture
def site(tmp_path: Path) -> Iterator[Site]:
    """Client administrateur, dossier de scènes et règles de contexte à soi."""
    scenes = tmp_path / "Dialogue"
    scenes.mkdir()
    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.return_value = scenes
    config.get_unity_layouts_path.return_value = tmp_path / "Layouts"
    config.get_unity_journal_path.return_value = tmp_path / "Journal"
    rules = tmp_path / "regles.json"
    rules.write_text("{ abîmé", encoding="utf-8")
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_batch_validation_service] = lambda: BatchValidationService(config_service=config)
    app.dependency_overrides[get_cd_rules_service] = lambda: ContextDroppingRulesService(rules)
    yield Site(TestClient(app, raise_server_exceptions=False), scenes, config)
    app.dependency_overrides.clear()


def _faulty_scene() -> dict[str, Any]:
    """Scène refusée par plusieurs règles différentes du schéma."""
    return {
        "schemaVersion": "1.2.0",
        "nodes": [
            {
                "id": START,
                "speaker": "Passeuse",
                "line": "Bonsoir.",
                "choices": [
                    {"choiceId": "c0", "targetNode": LATER},
                    {"choiceId": "c1", "text": "Payer", "condition": "??", "influenceThreshold": -5},
                    {"choiceId": "c2", "text": "Fuir", "choiceEffects": [{"kind": "x"}]},
                ],
            },
            {"id": LATER, "line": "Montez.", "nextNode": 4},
        ],
    }


def _unreachable_folder(site: Site) -> Response:
    site.config.get_unity_dialogues_path.return_value = None
    return site.client.get(f"/api/v1/documents/{SCENE}")


def _damaged(site: Site) -> Response:
    site.store("{ abîmé")
    return site.client.get(f"/api/v1/documents/{SCENE}")


def _damaged_export(site: Site) -> Response:
    site.store("{ abîmé")
    return site.client.get(f"/api/v1/dialogues/{SCENE}/download")


def _refused_export(site: Site) -> Response:
    site.store(_faulty_scene())
    return site.client.get(f"/api/v1/dialogues/{SCENE}/download")


def _refused_archive(site: Site) -> Response:
    site.store(_faulty_scene())
    return site.client.post("/api/v1/dialogues/batch-download", json={"filenames": [f"{SCENE}.json"]})


def _batch_export(site: Site) -> Response:
    site.store(_faulty_scene())
    site.store("{ abîmé", "quai-nord")
    return site.client.post(
        "/api/v1/dialogues/batch-export", json={"document_ids": [SCENE, "quai-nord", "absente"]}
    )


def _batch_validate(site: Site) -> Response:
    site.store("{ abîmé")
    return site.client.post("/api/v1/dialogues/batch-validate", json={"document_ids": [SCENE]})


def _batch_validate_links(site: Site) -> Response:
    """Lien cassé, réplique jamais atteinte, boucle, réplique vide."""
    site.store(
        {
            "schemaVersion": "1.2.0",
            "nodes": [
                {"id": START, "title": "Le quai", "line": "Bonsoir.", "nextNode": f"node-{'c' * 32}"},
                {"id": LATER, "title": "La rive", "line": "Montez.", "nextNode": f"node-{'d' * 32}"},
                {"id": f"node-{'d' * 32}", "nextNode": LATER},
            ],
        }
    )
    return site.client.post("/api/v1/dialogues/batch-validate", json={"document_ids": [SCENE]})


def _save(site: Site, document: dict[str, Any], mode: str = "draft") -> Response:
    return site.client.put(
        f"/api/v1/documents/{SCENE}",
        json={"document": document, "revision": 1, "validationMode": mode},
    )


def _unknown_flag(site: Site) -> Response:
    condition = {
        "combinator": "AND",
        "items": [{"kind": "flag_bool", "flagId": "FLAG_INVENTE", "equals": True}],
    }
    scene = _faulty_scene()
    scene["nodes"][1] = {"id": LATER, "line": "Montez.", "visibilityConditions": condition}
    return _save(site, scene, "export")


def _stranger_deletes(site: Site) -> Response:
    site.store({"schemaVersion": "1.2.0", "nodes": [{"id": START, "line": "Bonsoir."}]})
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "autrice-b", "username": "autrice-b", "role": "writer", "is_active": True,
    }
    return site.client.delete(f"/api/v1/documents/{SCENE}")


CASES: dict[str, tuple[Callable[[Site], Response], int, str | None]] = {
    "scène absente": (lambda s: s.client.get(f"/api/v1/documents/{SCENE}"), 404, "Scène introuvable."),
    "dossier inaccessible": (_unreachable_folder, 503, None),
    "fichier abîmé": (_damaged, 422, None),
    "fichier abîmé à l'export": (_damaged_export, 422, None),
    "demande mal formée": (
        lambda s: s.client.post("/api/v1/dialogues/batch-export", json={"document_ids": 3}),
        422,
        "Demande refusée : une valeur n'est pas acceptée.",
    ),
    "export refusé": (_refused_export, 422, "Export refusé : 5 erreurs à corriger."),
    "archive refusée": (_refused_archive, 422, "Archive refusée : 1 scène à corriger."),
    "export en lot": (_batch_export, 200, None),
    "validation en lot": (_batch_validate, 200, None),
    "validation en lot, liens cassés": (_batch_validate_links, 200, None),
    "ancien format enregistré": (lambda s: _save(s, {"nodes": [], "edges": []}), 400, None),
    "fiche de scène invalide": (
        lambda s: _save(s, {"schemaVersion": "1.2.0", "nodes": [], "scene": "x"}), 400, None,
    ),
    "flag hors catalogue": (_unknown_flag, 422, None),
    "suppression par un tiers": (_stranger_deletes, 403, None),
    "règles illisibles": (
        lambda s: s.client.get("/api/v1/validation/rules/context-dropping"),
        422,
        "Règles illisibles sur le serveur. Prévenir l'administrateur.",
    ),
    "template absent": (
        lambda s: s.client.get("/api/v1/templates/0b0c4d5e-0000-4000-8000-000000000000"), 404, None,
    ),
    "voix absente": (
        lambda s: s.client.get("/api/v1/author-profiles/0b0c4d5e-0000-4000-8000-000000000000"), 404, None,
    ),
    "lot absent": (lambda s: s.client.get("/api/v1/unity-dialogues/graph/scene-lots/absent"), 404, "Lot introuvable."),
}


def _visible_texts(body: Any) -> Iterator[str]:
    """Textes que l'interface montre : messages et listes d'erreurs, jamais les champs machine."""
    if isinstance(body, dict):
        for key, value in body.items():
            if key == "message" and isinstance(value, str):
                yield value
            elif key in ("errors", "validation_errors") and all(isinstance(item, str) for item in value):
                yield from value
            else:
                yield from _visible_texts(value)
    elif isinstance(body, list):
        for item in body:
            yield from _visible_texts(item)


@pytest.mark.parametrize("case", CASES)
def test_a_visible_message_shows_no_internals(site: Site, case: str) -> None:
    """Chemin, clé du fichier, identifiant, classe Python, anglais : rien de cela à l'écran."""
    ask, status_code, message = CASES[case]

    response = ask(site)

    assert response.status_code == status_code, response.text
    body = response.json()
    if status_code >= 400:
        body["error"]["details"].pop("detail", None)
        if message is not None:
            assert body["error"]["message"] == message
    texts = list(_visible_texts(body))
    if case == "demande mal formée":
        # Le détail par champ garde le texte de Pydantic : les formulaires le lisent.
        texts = [body["error"]["message"]]
    assert texts
    for text in texts:
        assert str(site.scenes) not in text
        for name, pattern in INTERNALS.items():
            assert pattern.search(text) is None, f"{name} dans : {text}"


def test_a_refused_export_points_to_each_reply(site: Site) -> None:
    """Le chemin et l'identifiant restent disponibles, dans les champs que lit la machine."""
    details = _refused_export(site).json()["error"]["details"]

    structured = details["structured_errors"]
    assert [found["message"] for found in structured] == details["validation_errors"]
    assert {found["document_id"] for found in structured} == {SCENE}
    assert {found["node_id"] for found in structured} == {START, LATER}
    assert all(found["path"].startswith("nodes.") for found in structured)


def test_a_link_diagnostic_names_the_reply(site: Site) -> None:
    """Un constat de structure nomme la réplique par son titre ; son identifiant reste un champ machine."""
    issues = _batch_validate_links(site).json()["items"][0]["issues"]
    unreached = next(i for i in issues if i["type"] == "unreachable_node" and i["node_id"] == LATER)
    loop = next(i for i in issues if i["type"] == "cycle_detected")

    assert unreached["message"] == "« La rive » : jamais atteinte depuis l'ouverture."
    assert loop["message"].startswith("Boucle : ")
    assert "La rive" in loop["message"]


def test_a_colleague_learns_who_can_delete(site: Site) -> None:
    """La suppression refusée a son code : l'accès à la scène, lui, n'est pas en cause."""
    error = _stranger_deletes(site).json()["error"]

    assert error["code"] == "DIALOGUE_DELETE_DENIED"
    assert error["message"] == "Seul le propriétaire de la scène ou un administrateur peut la supprimer."
