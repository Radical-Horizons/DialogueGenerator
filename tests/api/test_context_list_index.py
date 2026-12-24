"""Listes du GDD en index (``?fields=index``) et lectures hors de la boucle d'événements.

La scène ouvre les cinq catalogues pour des noms, des ids Notion et des alias : la fiche
entière (12,9 Mo pour les cinq listes) ne part plus que sur demande.
"""
from __future__ import annotations

import asyncio
from typing import Any, Iterator
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_context_builder
from api.main import app
from core.context.context_builder import ContextBuilder

RECORDS: list[dict[str, Any]] = [
    {
        "Nom": "Uresaïr",
        "notion_page_id": "page-uresair",
        "values": {"Alias": "Seigneuresse, l'Exégète", "Occupation": "Exégète"},
        "sections": {"resume": "Un long texte."},
        "section_titles": {"resume": "Résumé"},
    },
    {"Nom": "Korga", "values": {"Occupation": "Garde"}, "sections": {}},
]

INDEXED: list[dict[str, Any]] = [
    {
        "name": "Uresaïr",
        "data": {
            "Nom": "Uresaïr",
            "notion_page_id": "page-uresair",
            "values": {"Alias": "Seigneuresse, l'Exégète"},
        },
    },
    {"name": "Korga", "data": {"Nom": "Korga"}},
]

LISTS = ["characters", "locations", "items", "species", "communities"]


@pytest.fixture
def client() -> Iterator[TestClient]:
    """Client dont chaque catégorie du GDD porte les mêmes fiches."""
    builder = MagicMock(spec=ContextBuilder)
    for category in LISTS:
        setattr(builder, category, RECORDS)
    app.dependency_overrides[get_context_builder] = lambda: builder
    yield TestClient(app)
    app.dependency_overrides.pop(get_context_builder, None)


@pytest.mark.parametrize("category", LISTS)
def test_index_keeps_only_what_resolves_a_record(client: TestClient, category: str) -> None:
    """Nom, id Notion et alias, rien d'autre ; une clé absente de la fiche le reste."""
    body = client.get(f"/api/v1/context/{category}?fields=index").json()

    assert body[category] == INDEXED
    assert body["total"] == 2


@pytest.mark.parametrize("category", LISTS)
def test_default_response_still_carries_the_whole_records(client: TestClient, category: str) -> None:
    """Sans le paramètre, la réponse est celle d'avant, dans le même ordre que l'index."""
    body = client.get(f"/api/v1/context/{category}").json()

    assert body[category] == [{"name": record["Nom"], "data": record} for record in RECORDS]


@pytest.mark.parametrize("category", [name for name in LISTS if name != "species"])
def test_index_follows_pagination(client: TestClient, category: str) -> None:
    """La page demandée se découpe dans l'index comme dans la liste complète."""
    body = client.get(f"/api/v1/context/{category}?fields=index&page=2&page_size=1").json()

    assert body[category] == [INDEXED[1]]
    assert (body["total"], body["total_pages"]) == (2, 2)


@pytest.mark.parametrize("category", LISTS)
def test_unknown_projection_is_refused(client: TestClient, category: str) -> None:
    """Une projection inconnue se dit, au lieu de rendre la liste entière."""
    assert client.get(f"/api/v1/context/{category}?fields=noms").status_code == 422


def _on_event_loop() -> bool:
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return False
    return True


class _LoopProbe:
    """GDD vide qui note, à chaque lecture, si elle se fait sur la boucle d'événements."""

    def __init__(self) -> None:
        self.reads: list[bool] = []

    def __getattr__(self, name: str) -> Any:
        self.reads.append(_on_event_loop())
        if not name.startswith("get_"):
            return []
        return lambda *_args: {} if name.endswith("_by_name") else []


@pytest.mark.parametrize(
    "path",
    [
        *LISTS,
        *(f"{category}/Uresaïr" for category in LISTS),
        "narrative-contexts",
        "locations/regions",
        "locations/regions/Forge/sub-locations",
        "locations/scene/regions",
        "locations/scene/sub-locations/Forge",
    ],
)
def test_gdd_reads_leave_the_event_loop_free(path: str) -> None:
    """Un seul worker sert tous les auteurs : lire le GDD ne doit pas arrêter leurs flux."""
    probe = _LoopProbe()
    app.dependency_overrides[get_context_builder] = lambda: probe
    try:
        response = TestClient(app).get(f"/api/v1/context/{path}")
    finally:
        app.dependency_overrides.pop(get_context_builder, None)

    assert response.status_code == 200, response.text
    assert probe.reads and not any(probe.reads)
