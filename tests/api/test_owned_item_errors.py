"""Templates et profils d'auteur : mêmes refus, mêmes erreurs disque."""

from collections.abc import Iterator
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import (
    get_author_profile_service,
    get_item_access_service,
    get_template_service,
)
from core.errors import INTERNAL_ERROR_MESSAGE
from api.main import app
from api.routers.auth import get_current_user
from services.owned_item_access import ItemAccessForbiddenError

ROUTES = [
    ("/api/v1/templates", get_template_service, "template", "Template introuvable : il a été supprimé."),
    (
        "/api/v1/author-profiles",
        get_author_profile_service,
        "profile",
        "Voix introuvable : elle a été supprimée.",
    ),
]


@pytest.fixture(params=ROUTES, ids=["templates", "profils"])
def item_route(request: pytest.FixtureRequest) -> Iterator[tuple[TestClient, str, Mock, str, str]]:
    """Client, préfixe de route, service factice, nom de l'objet et message du 404."""
    prefix, dependency, noun, missing = request.param
    service = Mock()
    app.dependency_overrides[dependency] = lambda: service
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "writer-a", "username": "writer-a", "role": "writer", "is_active": True,
    }
    yield TestClient(app, raise_server_exceptions=False), prefix, service, noun, missing
    for key in (dependency, get_current_user, get_item_access_service):
        app.dependency_overrides.pop(key, None)


def test_a_disk_failure_carries_the_internal_error_code(
    item_route: tuple[TestClient, str, Mock, str, str], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Disque plein à la suppression : code structuré, et en production aucun chemin dans la réponse."""
    client, prefix, service, noun, _ = item_route
    monkeypatch.setenv("ENVIRONMENT", "production")
    getattr(service, f"get_{noun}").side_effect = PermissionError("[Errno 13] '/srv/app/data/x.json'")

    response = client.delete(f"{prefix}/item-1")

    error = response.json()["error"]
    assert (response.status_code, error["code"]) == (500, "INTERNAL_ERROR")
    assert (error["message"], error["details"]) == (INTERNAL_ERROR_MESSAGE, {})


def test_an_absent_item_says_so_without_details(
    item_route: tuple[TestClient, str, Mock, str, str],
) -> None:
    """L'interface recopie les ``details`` sous le message : un 404 n'en porte pas."""
    client, prefix, service, noun, missing = item_route
    getattr(service, f"get_{noun}").side_effect = FileNotFoundError("item-1")

    for response in (
        client.get(f"{prefix}/item-1"),
        client.put(f"{prefix}/item-1", json={"name": "Nouveau nom"}),
        client.delete(f"{prefix}/item-1"),
    ):
        error = response.json()["error"]
        assert (response.status_code, error["code"]) == (404, "NOT_FOUND")
        assert (error["message"], error["details"]) == (missing, {})


def test_a_refused_change_keeps_its_reason(
    item_route: tuple[TestClient, str, Mock, str, str],
) -> None:
    """Refus de modification : 403 avec la raison donnée par le service d'accès."""
    client, prefix, _, _, _ = item_route
    access = Mock()
    access.require_deletable.side_effect = ItemAccessForbiddenError("Lecture seule")
    app.dependency_overrides[get_item_access_service] = lambda: access

    response = client.delete(f"{prefix}/item-1")

    error = response.json()["error"]
    assert (response.status_code, error["code"], error["message"]) == (
        403, "AUTHORIZATION_ERROR", "Lecture seule",
    )
