"""Inventaire : nulle route n'écrit, ne facture ni n'exporte la scène d'exemple, pour aucun compte.

Une route nouvelle qui porte l'identifiant d'une scène, ou qui écrit, fait échouer le garde tant
qu'elle n'est pas rangée ici. Les routes refusées sont jouées par l'administrateur, sans
authentification, par une autrice et par un invité, avec trois graphies de l'identifiant : une garde
qui le comparerait à la lettre laisserait passer les deux autres.
"""
from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock

import pytest
from fastapi.dependencies.models import Dependant
from httpx import Response

from api.config.security_config import get_security_config
from api.main import app
from api.routers import graph_expansion, graph_quality, templates
from api.utils.route_table import api_routes
from core.llm.llm_client import ILLMClient
from factories.llm_factory import LLMClientFactory
from services.dialogue_access import SAMPLE_SCENE_READ_ONLY, DialogueAccessDeniedError
from services.repositories.sqlite.connection import DatabaseConnection
from services.sample_scene import SAMPLE_SCENE_ID, is_sample_scene, read_sample_scene
from services.scene_files import SceneFiles
from tests.api.guest_support import Site
from tests.api.route_bodies import body_models

ID = "@ID@"
GRAPH = "/api/v1/unity-dialogues/graph"
DOCUMENT = "/api/v1/documents/{document_id}"
DIALOGUE = "/api/v1/dialogues"
USAGE = "/api/v1/llm-usage"

SPELLINGS = (SAMPLE_SCENE_ID, SAMPLE_SCENE_ID.upper(), f"{SAMPLE_SCENE_ID}.json")

REPLY = {"id": "START", "speaker": "Orvan Teil", "line": "Le gué est pris."}
CONTEXT = {"characters_full": ["Orvan Teil"], "locations_full": ["Le gué"]}
SPEC: dict[str, Any] = {
    "parent_node_id": "START",
    "parent_node_content": REPLY,
    "user_instructions": "Suite",
    "context_selections": CONTEXT,
}
NODE = {**SPEC, "target_choice_index": 0, "dialogue_id": ID}
REVIEW = {"dialogue_id": ID, "dialogue_nodes": [REPLY], "context_selections": CONTEXT}
REWRITE = {
    **REVIEW, "node_id": "START", "field": "line", "text": REPLY["line"], "start": 0, "end": 2,
}
OPENING = {"dialogue_id": ID, "user_instructions": "Ouverture", "context_selections": CONTEXT}
SUBJECT = {"subject": {"kind": "dialogue_node", "dialogue_id": ID, "node_id": "START"}}

REFUSED: dict[tuple[str, str], Any] = {
    ("PUT", DOCUMENT): {"document": {"schemaVersion": "1.2.0", "nodes": [REPLY]}, "revision": 1},
    ("DELETE", DOCUMENT): None,
    ("PUT", f"{DOCUMENT}/layout"): {"layout": {"nodes": {}}, "revision": 1},
    ("PUT", f"{DOCUMENT}/journal"): {"journal": {"entries": {}}, "revision": 1},
    ("PATCH", f"{DOCUMENT}/versions/{{version_id}}"): {"name": "sonde"},
    ("PUT", f"{DIALOGUE}/{{document_id}}/guest-visibility"): {"visible": True},
    ("POST", f"{DIALOGUE}/{{document_id}}/shares"): {"username": "autrice"},
    ("DELETE", f"{DIALOGUE}/{{document_id}}/shares/{{user_id}}"): None,
    ("GET", f"{DIALOGUE}/{{document_id}}/shares"): None,
    ("GET", f"{DIALOGUE}/{{document_id}}/preview-export"): None,
    ("GET", f"{DIALOGUE}/{{document_id}}/download"): None,
    ("POST", f"{DIALOGUE}/{{document_id}}/validate-schema"): {},
    ("POST", f"{DIALOGUE}/batch-export"): {"document_ids": [ID]},
    ("POST", f"{DIALOGUE}/batch-preview-export"): {"document_ids": [ID]},
    ("POST", f"{DIALOGUE}/batch-download"): {"filenames": [ID]},
    ("POST", f"{GRAPH}/generate-node"): NODE,
    ("POST", f"{GRAPH}/generate-node/jobs"): NODE,
    ("POST", f"{GRAPH}/opening/jobs"): OPENING,
    ("POST", f"{GRAPH}/batch-generate-from-nodes/jobs"): {"document_id": ID, "parents": [SPEC, {**SPEC, "parent_node_id": "N2"}]},
    ("POST", f"{GRAPH}/scene-lots"): {
        "dialogue_id": ID,
        "dialogue_nodes": [REPLY],
        "parent_defaults": {"context_selections": CONTEXT, "user_instructions": ""},
        "slot_keys": ["START|0|-"],
    },
    ("POST", f"{GRAPH}/expand-tree"): {
        "document_id": ID, "user_instructions": "Ouverture", "context_selections": CONTEXT,
        "max_depth": 1, "max_choices": 2, "persist": False,
    },
    ("POST", f"{GRAPH}/rewrite-span"): REWRITE,
    ("POST", f"{GRAPH}/rewrite-span/estimate"): REWRITE,
    ("POST", f"{GRAPH}/scene-review"): REVIEW,
    ("POST", f"{GRAPH}/scene-review/estimate"): REVIEW,
    ("POST", "/api/v1/context/select-context"): {**OPENING, "npcs": [], "brief": "x"},
    ("POST", "/api/v1/ai-conversations"): SUBJECT,
    ("POST", "/api/v1/ai-conversations/preview"): SUBJECT,
    ("POST", f"{USAGE}/nodes/{{node_id}}/mark-deleted"): None,
    ("POST", f"{USAGE}/nodes/{{node_id}}/restore-calls"): {"call_ids": ["c1"]},
}
"""Routes qui répondent 403 à tous, corps valide compris : Pydantic passe avant le refus."""

SERVED_READS = {
    ("GET", DOCUMENT): "l'exemple",
    ("GET", f"{DOCUMENT}/layout"): "ses positions",
    ("GET", f"{DOCUMENT}/journal"): "journal vide",
    ("GET", f"{DOCUMENT}/versions"): "aucune version",
}

COPIED = {("POST", f"{DOCUMENT}/copy"): "seul geste permis à un compte : tests/api/test_scene_copy.py"}

WITHOUT_EFFECT = {
    ("GET", f"{DOCUMENT}/versions/{{version_id}}"): "404 : l'exemple n'a pas de version",
    ("GET", f"{DIALOGUE}/{{document_id}}/permissions"): "404 : hors de l'index",
    ("GET", f"{DIALOGUE}/{{document_id}}/metadata"): "404 : hors de l'index",
    ("GET", f"{USAGE}/dialogue/{{dialogue_id}}/costs"): "aucun appel ne peut porter son id",
    ("GET", f"{USAGE}/dialogue/{{dialogue_id}}/generation-logs"): "idem",
    ("GET", f"{USAGE}/dialogue/{{dialogue_id}}/context-relevance-history"): "idem",
    ("GET", f"{USAGE}/dialogue/{{dialogue_id}}/nodes/{{node_id}}/context-relevance"): "idem",
    ("GET", f"{USAGE}/dialogue/{{dialogue_id}}/nodes/{{node_id}}/context-usage"): "idem",
    ("GET", "/api/v1/ai-conversations"): "conversations du demandeur ; aucune ne peut y naître",
    ("GET", f"{GRAPH}/prompt"): "404 : aucun prompt gardé, l'exemple n'est pas dans le dossier",
    ("GET", f"{GRAPH}/scene-lots"): "lot du demandeur ; aucun ne peut y naître",
    ("POST", f"{USAGE}/calls/{{call_id}}/option-kept"): "404 : aucun appel de l'exemple",
    ("POST", "/api/v1/collections/{collection_id}/dialogues"): "404 : hors de l'index",
    ("POST", f"{DIALOGUE}/batch-validate"): "élément refusé, ci-dessous",
    ("POST", f"{DIALOGUE}/batch-validate/jobs"): "même contrôle que batch-validate, en tâche",
    ("POST", "/api/v1/mechanics/rename/preview"): "lit le dossier des scènes, où l'exemple n'est pas",
    ("POST", "/api/v1/mechanics/rename"): "idem",
    ("POST", "/api/v1/scene-backups/{archive_id}/scenes/{document_id}/recover"): "refus du service, ci-dessous",
    ("POST", f"{GRAPH}/opening/estimate-cost"): "id reçu mais jamais lu ; ne facture rien",
}

CONTENT_WITHOUT_ID = {
    ("POST", f"{GRAPH}/{name}")
    for name in (
        "detect-ai-slop", "detect-context-dropping", "estimate-cost", "evaluate-dialogue-quality",
        "prompt-preview", "scene-lots/preview", "simulate-flow", "validate", "validate-lore-explicit",
    )
} | {
    ("POST", f"/api/v1/context/{name}")
    for name in ("gdd-content-fingerprint", "optimize", "select-context/status", "suggestions")
} | {
    ("POST", "/api/v1/config/context-fields/preview"),
    ("POST", "/api/v1/config/context-fields/suggestions"),
}
"""Répliques sans nom de scène : le serveur ne peut pas savoir d'où elles viennent. L'écran seul les
retient ; ``evaluate-dialogue-quality`` est payante (``sampleSceneReadOnly.test.tsx``)."""

UNRELATED_PREFIXES = (
    "/api/narrative-guides/", "/api/vocabulary/", "/api/v1/admin/", "/api/v1/auth/",
    "/api/v1/author-profiles", "/api/v1/collections", "/api/v1/config/llm",
    "/api/v1/config/context-fields/invalidate-cache", "/api/v1/context/rules", "/api/v1/costs/",
    "/api/v1/gdd-images/", "/api/v1/gdd-notion-sync/", "/api/v1/logs/", "/api/v1/templates",
    "/api/v1/users", "/api/v1/validation/rules/",
)
"""Écritures qui ne portent ni scène ni réplique."""

UNRELATED = {
    ("POST", "/api/v1/scene-backups"): "archive le dossier des scènes, où l'exemple n'est pas",
    # Tâches et conversations déjà nées : leur naissance est refusée.
    ("POST", "/api/v1/ai-conversations/{conversation_id}/estimate"): "",
    ("POST", "/api/v1/ai-conversations/{conversation_id}/messages"): "",
    ("POST", "/api/v1/context/select-context/{search_id}/cancel"): "",
    ("POST", f"{DIALOGUE}/batch-validate/jobs/{{job_id}}/cancel"): "",
    ("POST", f"{GRAPH}/batch-generate-from-nodes/jobs/{{job_id}}/cancel"): "",
    ("POST", f"{GRAPH}/generate-node/jobs/{{job_id}}/cancel"): "",
    ("POST", f"{GRAPH}/scene-lots/{{job_id}}/abandon"): "",
    ("POST", f"{GRAPH}/scene-lots/{{job_id}}/applied"): "",
    ("POST", f"{GRAPH}/scene-lots/{{job_id}}/cancel"): "",
}

SCENE_FIELDS = {
    "dialogue_id", "document_id", "document_ids", "exclude_document_id", "filenames", "revisions",
}


def _query_names(dependant: Dependant) -> set[str]:
    """Paramètres d'URL de la route et de ses dépendances (``Depends(readable_dialogue_id)``)."""
    names = {param.name for param in dependant.query_params}
    return names.union(*(_query_names(child) for child in dependant.dependencies))


def _routes() -> tuple[set[tuple[str, str]], set[tuple[str, str]]]:
    """Routes qui portent l'identifiant d'une scène, et autres routes qui ne sont pas des lectures."""
    with_scene: set[tuple[str, str]] = set()
    others: set[tuple[str, str]] = set()
    for route in api_routes(app):
        names = _query_names(route.dependant)
        names |= {name for model in body_models(route) for name in model.model_fields}
        carries = "{document_id}" in route.path or "{dialogue_id}" in route.path or names & SCENE_FIELDS
        for method in route.methods:
            if carries:
                with_scene.add((method, route.path))
            elif method not in ("GET", "HEAD", "OPTIONS"):
                others.add((method, route.path))
    return with_scene, others


def test_every_route_that_carries_a_scene_is_listed() -> None:
    """Garde : une route nouvelle se range ci-dessus, une route retirée en sort."""
    with_scene, _ = _routes()
    assert with_scene == {*REFUSED, *SERVED_READS, *COPIED, *WITHOUT_EFFECT}


def test_every_other_write_is_listed() -> None:
    """Garde : une écriture sans identifiant de scène dit pourquoi l'exemple n'y passe pas."""
    _, others = _routes()
    unknown = {
        route for route in others - CONTENT_WITHOUT_ID - UNRELATED.keys()
        if not route[1].startswith(UNRELATED_PREFIXES)
    }
    assert unknown == set()
    assert CONTENT_WITHOUT_ID | UNRELATED.keys() <= others


def _filled(value: Any, scene_id: str) -> Any:
    """Corps où ``ID`` est remplacé par une graphie de l'identifiant."""
    return json.loads(json.dumps(value).replace(ID, scene_id))


def _url(path: str, scene_id: str) -> str:
    url = path.replace("{document_id}", scene_id).replace("{dialogue_id}", scene_id)
    for name in ("version_id", "user_id", "node_id"):
        url = url.replace(f"{{{name}}}", "START")
    return f"{url}?dialogue_id={scene_id}" if url.endswith(("/mark-deleted", "/restore-calls")) else url


@pytest.fixture
def llm_client(monkeypatch: pytest.MonkeyPatch) -> MagicMock:
    """Client de modèle espion : une requête refusée ne lui demande rien.

    Sa seule création ne prouve rien : une dépendance de route la fait avant tout contrôle.
    """
    client = MagicMock(spec=ILLMClient)
    factory = MagicMock(return_value=client)
    for module in (graph_expansion, graph_quality, templates):
        monkeypatch.setattr(module, "create_llm_client_for_router", factory)
    monkeypatch.setattr(LLMClientFactory, "create_client", factory)
    monkeypatch.setattr(LLMClientFactory, "create_client_with_fallback", factory)
    return client


def _assert_no_paid_call(client: MagicMock) -> None:
    client.generate_variants.assert_not_called()
    client.run_tool_turn.assert_not_called()


def _files(scenes: Path) -> list[Path]:
    return [path for path in scenes.parent.rglob("*") if path.is_file()]


@pytest.mark.p0
@pytest.mark.parametrize("who", ["admin", "autrice", "invite", "sans-authentification"])
def test_the_sample_scene_refuses_every_write(
    site: Site,
    llm_client: MagicMock,
    isolated_app_database: DatabaseConnection,
    monkeypatch: pytest.MonkeyPatch,
    who: str,
) -> None:
    """403 partout, sans appel au modèle, sans fichier ni ligne d'index."""
    ask: Callable[..., Response] = lambda method, url, **kwargs: site.ask(who, method, url, **kwargs)  # noqa: E731
    if who == "sans-authentification":
        monkeypatch.setattr(get_security_config(), "disable_auth", True)
        ask = site.client.request
    wrong = []
    for (method, path), body in REFUSED.items():
        for scene_id in SPELLINGS:
            response = ask(method, _url(path, scene_id), json=_filled(body, scene_id))
            if response.status_code != 403:
                wrong.append(f"{method} {path} {scene_id} -> {response.status_code} {response.text[:200]}")
    assert wrong == []
    _assert_no_paid_call(llm_client)
    assert _files(site.scenes) == []
    assert isolated_app_database.execute_scalar("SELECT COUNT(*) FROM dialogues_index") == 0


def test_the_refusal_says_what_to_do(site: Site) -> None:
    """Le message vaut pour un onglet ancien qui tenterait d'écrire."""
    body = REFUSED[("PUT", DOCUMENT)]
    response = site.ask("admin", "PUT", f"/api/v1/documents/{SAMPLE_SCENE_ID}", json=body)
    assert SAMPLE_SCENE_READ_ONLY in response.text


def test_batch_validation_denies_the_sample(site: Site) -> None:
    """Un lot garde ses autres scènes ; l'exemple y est refusé."""
    response = site.ask(
        "admin", "POST", f"{DIALOGUE}/batch-validate", json={"document_ids": [SAMPLE_SCENE_ID.upper()]}
    )
    assert [item["status"] for item in response.json()["items"]] == ["denied"]


def test_routes_without_effect_leave_nothing(site: Site) -> None:
    """Collection, renommage : l'exemple y est une scène absente."""
    collection = site.ask("autrice", "POST", "/api/v1/collections", json={"name": "Essai"}).json()
    added = site.ask(
        "autrice", "POST", f"/api/v1/collections/{collection['id']}/dialogues",
        json={"document_ids": [SAMPLE_SCENE_ID]},
    )
    assert added.status_code == 404
    preview = site.ask(
        "admin", "POST", "/api/v1/mechanics/rename/preview",
        json={"kind": "flag", "from": "CADRAN_EMPORTE", "to": "CADRAN_EMPORTE_2", "scope": "all"},
    )
    assert SAMPLE_SCENE_ID not in preview.text


@pytest.mark.parametrize("scene_id", [SAMPLE_SCENE_ID, SAMPLE_SCENE_ID.upper()])
def test_an_archive_cannot_create_the_sample(site: Site, scene_id: str) -> None:
    """Une archive qui porterait l'identifiant réservé ne recrée rien."""
    persistence = app.state.container.get_document_persistence_service()
    sample = read_sample_scene()
    archived = SceneFiles(
        document_id=scene_id,
        files={f"Dialogue/{scene_id}.json": json.dumps(sample.document).encode()},
        owner_id=None,
        created_at="2026-12-01T00:00:00+00:00",
        updated_at="2026-12-01T00:00:00+00:00",
    )
    with pytest.raises(DialogueAccessDeniedError):
        persistence.recovery.recover(
            site.scenes, archived, "Sauvegarde", {"id": "1", "role": "admin", "is_active": True}
        )
    assert _files(site.scenes) == []


@pytest.mark.parametrize(
    ("scene_id", "expected"),
    [*((spelling, True) for spelling in SPELLINGS), (f" {SAMPLE_SCENE_ID} ", True),
     ("exemple-passeur-du-gue", False), ("scene_7c1f4e2a", False), ("", False), ("a/b", False)],
)
def test_sample_scene_is_recognised_whatever_its_spelling(scene_id: str, expected: bool) -> None:
    """Une seule reconnaissance, plus large que l'égalité, jamais au point d'attraper une autre scène."""
    assert is_sample_scene(scene_id) is expected
