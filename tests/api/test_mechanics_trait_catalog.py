"""API du catalogue des traits avec alias de genre (story 20.19, R21)."""
from __future__ import annotations

import unicodedata
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_trait_catalog_service
from api.main import app
from services.trait_catalog_service import TraitCatalogService

URL = "/api/v1/mechanics/systems/trait-catalog"


def _fold(text: str) -> str:
    """Casse et accents ignorés, comme la résolution du front (`normalizeForSearch`)."""
    decomposed = unicodedata.normalize("NFD", text.casefold())
    return "".join(char for char in decomposed if not unicodedata.combining(char))


def test_trait_catalog_lists_both_poles_with_aliases(client: TestClient) -> None:
    """Les 60 libellés du CSV, chacun avec son axe, son pôle et ses alias."""
    response = client.get(URL)

    assert response.status_code == 200
    traits = response.json()["traits"]
    assert len(traits) == 60
    by_label = {trait["label"]: trait for trait in traits}
    assert by_label["Loyale"] == {
        "label": "Loyale",
        "aliases": ["Loyal"],
        "axis": "Loyale_Traîtresse",
        "sphere": "Caractère",
        "pole": "positive",
    }
    assert by_label["Provocatrice"]["aliases"] == ["Provocateur"]
    assert by_label["Provocatrice"]["pole"] == "negative"
    assert by_label["Empathique"]["aliases"] == []
    labels = {_fold(trait["label"]) for trait in traits}
    aliases = [_fold(alias) for trait in traits for alias in trait["aliases"]]
    assert not labels.intersection(aliases)


@pytest.fixture
def missing_catalog(tmp_path: Path) -> Iterator[None]:
    """Catalogue introuvable : le service rend une liste vide."""
    service = TraitCatalogService(csv_path=tmp_path / "absent.csv")
    app.dependency_overrides[get_trait_catalog_service] = lambda: service
    yield
    app.dependency_overrides.pop(get_trait_catalog_service, None)


def test_trait_catalog_without_csv_is_empty(client: TestClient, missing_catalog: None) -> None:
    """Sans CSV, la liste est vide : le front repasse en saisie libre."""
    response = client.get(URL)

    assert response.status_code == 200
    assert response.json() == {"traits": []}
