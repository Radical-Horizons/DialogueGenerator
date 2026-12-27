"""Les réglages communs à tous : un auteur les lit, seul l'administrateur les change."""
from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi import APIRouter
from fastapi.routing import APIRoute

from api.main import app
from api.routers import context_rules, gdd_notion_sync, narrative_guides, validation_rules, vocabulary
from api.utils.route_table import api_routes
from tests.api.guest_support import Site

SHARED_ROUTERS: tuple[APIRouter, ...] = (
    context_rules.router,
    gdd_notion_sync.router,
    narrative_guides.router,
    validation_rules.router,
    vocabulary.router,
)

# Relire une fiche depuis son écran n'est pas un réglage : un auteur le garde.
OPEN_TO_AUTHORS = {("POST", "/api/v1/gdd-notion-sync/sync-entity")}


def _shared_routes() -> Iterator[tuple[str, str]]:
    """Méthode et adresse servie de chaque route des réglages communs."""
    endpoints = {
        route.endpoint for router in SHARED_ROUTERS for route in router.routes if isinstance(route, APIRoute)
    }
    for route in api_routes(app):
        if route.endpoint in endpoints:
            for method in sorted(route.methods):
                yield method, route.path


WRITES = sorted(route for route in _shared_routes() if route[0] != "GET")


def test_the_inventory_reads_the_served_routes() -> None:
    """Un inventaire vide laisserait passer tous les tests de ce fichier."""
    assert OPEN_TO_AUTHORS < set(WRITES)
    assert ("PUT", "/api/v1/gdd-notion-sync/config") in WRITES
    assert len({path.split("/")[3] for _, path in WRITES}) >= 4


@pytest.mark.parametrize(("method", "path"), [route for route in WRITES if route not in OPEN_TO_AUTHORS])
def test_only_the_administrator_changes_a_shared_setting(site: Site, method: str, path: str) -> None:
    """Le refus tombe avant la lecture du corps : rien n'est lancé ni écrit."""
    url = path.replace("{rule_id}", "regle").replace("{archive_id}", "archive")
    for who in ("invite", "autrice"):
        assert site.ask(who, method, url, json={}).status_code == 403, who


def test_an_author_still_refreshes_one_fiche(site: Site) -> None:
    """Corps vide : l'auteur dépasse la garde et n'est arrêté que par la validation."""
    url = "/api/v1/gdd-notion-sync/sync-entity"
    assert site.ask("autrice", "POST", url, json={}).status_code == 422
    assert site.ask("invite", "POST", url, json={}).status_code == 403


@pytest.mark.parametrize(
    "path",
    [
        "/api/v1/context/rules/by-dialogue-type/salutation",
        "/api/v1/validation/rules/context-dropping",
        "/api/v1/gdd-notion-sync/config",
        "/api/v1/gdd-notion-sync/status",
        "/api/v1/gdd-notion-sync/archives",
    ],
)
def test_an_author_reads_the_shared_settings(site: Site, path: str) -> None:
    """Un auteur voit les règles qui s'appliquent à ses scènes."""
    assert site.ask("autrice", "GET", path).status_code == 200


def test_the_administrator_passes_the_guard(site: Site) -> None:
    """Corps vide : l'administrateur dépasse la garde, la validation seule l'arrête."""
    assert site.ask("admin", "POST", "/api/v1/context/rules", json={}).status_code == 422
