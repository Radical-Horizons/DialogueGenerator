"""Guides d'auteur (story 20.22) : ``GET /api/v1/help/guides`` et ``/guides/{id}``."""
from __future__ import annotations

from pathlib import Path
from typing import Iterator

import pytest
from fastapi.testclient import TestClient

from api.main import app
from api.routers.auth import get_current_user
from api.routers.help import get_help_guides_dir


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    """Un guide dans la liste blanche, un document sensible à côté ; utilisateur invité."""
    folder = tmp_path / "auteur"
    folder.mkdir()
    (folder / "jouer.md").write_text(
        "# Jouer une scène\n\nEn bref.\n\n## Choisir\n\nLes touches 1 à 9.\n", encoding="utf-8"
    )
    (tmp_path / "SECURITY.md").write_text("# Sécurité\n\nsecret", encoding="utf-8")
    app.dependency_overrides[get_help_guides_dir] = lambda: folder
    app.dependency_overrides[get_current_user] = lambda: {
        "id": "guest-1",
        "username": "guest",
        "role": "guest",
        "is_active": True,
    }
    try:
        yield TestClient(app)
    finally:
        app.dependency_overrides.clear()


def test_guide_is_served_by_sections_to_guests(client: TestClient) -> None:
    """Un invité lit un guide : titre et sections avec leur ancre."""
    response = client.get("/api/v1/help/guides/jouer")
    assert response.status_code == 200, response.text
    assert response.json() == {
        "id": "jouer",
        "title": "Jouer une scène",
        "sections": [
            {"id": "en-bref", "title": "En bref", "text": "En bref."},
            {"id": "choisir", "title": "Choisir", "text": "Les touches 1 à 9."},
        ],
    }


def test_guide_list_shows_only_whitelist(client: TestClient) -> None:
    """La liste ne montre que les guides du dossier."""
    response = client.get("/api/v1/help/guides")
    assert response.status_code == 200
    assert [g["id"] for g in response.json()["guides"]] == ["jouer"]
    assert response.json()["guides"][0]["sections"][1] == {"id": "choisir", "title": "Choisir"}


@pytest.mark.parametrize("guide_id", ["SECURITY", "..%2FSECURITY", "absent", "Jouer"])
def test_guide_outside_whitelist_is_404(client: TestClient, guide_id: str) -> None:
    """Tout identifiant hors liste blanche répond 404, jamais le fichier."""
    response = client.get(f"/api/v1/help/guides/{guide_id}")
    assert response.status_code == 404
    assert "secret" not in response.text


def test_shipped_guides_parse() -> None:
    """Les guides livrés se lisent tous, avec au moins deux sections."""
    from services.help_guides import default_guides_dir, read_all_guides

    guides = read_all_guides(default_guides_dir())
    assert {g.id for g in guides} >= {
        "scene-et-vues",
        "ecrire-et-generer",
        "lot-et-revue",
        "jouer",
        "fiches-et-contexte",
        "reglages-et-profils",
        "ecrans",
    }
    assert all(len(g.sections) >= 2 for g in guides)
