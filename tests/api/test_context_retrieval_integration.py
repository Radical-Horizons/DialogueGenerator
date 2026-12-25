"""Intégration : une fiche lue dans une liste du GDD arrive dans le prompt."""
import re

import pytest
from fastapi.testclient import TestClient

CATEGORIES = ("characters", "locations", "items")


def _names(client: TestClient, category: str, count: int) -> list[str]:
    """Premiers noms de la liste d'une catégorie, telle que la lit un sélecteur de fiches."""
    response = client.get(f"/api/v1/context/{category}")
    assert response.status_code == 200
    return [fiche["name"] for fiche in response.json()[category][:count]]


def _context(client: TestClient, selections: dict[str, list[str]]) -> str:
    """Bloc contexte du prompt construit avec ces fiches."""
    response = client.post(
        "/api/v1/dialogues/preview-prompt",
        json={
            "context_selections": selections,
            "user_instructions": "Scène de test",
            "max_context_tokens": 50_000,
        },
    )
    assert response.status_code == 200, response.text
    found = re.search(r"<context>.*</context>", response.json()["raw_prompt"], re.S)
    assert found, "le prompt n'a pas de bloc contexte"
    return found.group(0)


@pytest.mark.parametrize("counts", [(1, 1, 1), (0, 1, 0), (2, 1, 1)], ids=["une-de-chaque", "un-lieu", "plusieurs"])
def test_listed_fiches_reach_the_prompt(client: TestClient, counts: tuple[int, int, int]) -> None:
    """Chaque fiche choisie est dans le contexte envoyé, quelle que soit sa catégorie."""
    selections = {
        f"{category}_full": names
        for category, count in zip(CATEGORIES, counts)
        if count and (names := _names(client, category, count))
    }
    assert selections, "aucune fiche dans le GDD"

    context = _context(client, selections)

    missing = [name for names in selections.values() for name in names if name not in context]
    assert not missing


def test_listed_character_opens_by_name(client: TestClient) -> None:
    """Le nom rendu par la liste ouvre la fiche entière."""
    [name] = _names(client, "characters", 1)

    response = client.get(f"/api/v1/context/characters/{name}")

    assert response.status_code == 200
    assert response.json()["name"] == name
    assert response.json()["data"]
