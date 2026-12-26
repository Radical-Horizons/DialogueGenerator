"""Axes de caractère d'un PJ (vue Jouer, story 20.24 lot B) : GET /api/v1/gdd-fiches/trait-axes/{id}."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Iterator

import pytest
from fastapi.testclient import TestClient

from api.main import app
from api.routers.auth import get_current_user
from api.routers.gdd_fiches import get_gdd_fiches_root
from services.gdd_trait_axes_service import TRAIT_AXES_STEM, split_axis_name

PC_ID = "1996e4d2-1b45-80c4-9c73-ddac6322e9bd"
OTHER_PC_ID = "1996e4d2-1b45-80fa-97db-fe99255e6c0c"


def _axis(name: str, character: str, value: Any, page_id: str) -> dict[str, Any]:
    """Ligne de la base « Axes de caractère » telle que l'extraction l'écrit."""
    return {
        "Nom": name,
        "values": {"Personnage": character, "Statut": "À calibrer", "Valeur": value},
        "sections": {},
        "notion_page_id": page_id,
    }


@pytest.fixture
def gdd_root(tmp_path: Path) -> Path:
    """Dossier GDD avec le fichier des axes : deux PJ, le même axe pour les deux."""
    root = tmp_path / "GDD_categories"
    root.mkdir()
    rows = [
        _axis("Empathique ↔ Insensible", PC_ID, "20", "a1"),
        _axis("Empathique ↔ Insensible", OTHER_PC_ID, "-30", "a2"),
        _axis("Humble ↔ Orgueilleuse", PC_ID, "-40", "a3"),
        _axis("Sans pôles", PC_ID, "10", "a4"),
        _axis("Loyale ↔ Traîtresse", PC_ID, "", "a5"),
        _axis("Curieuse ↔ Indifférente", PC_ID, "NaN", "a6"),
        _axis("Brave ↔ Lâche", PC_ID, "250", "a7"),
    ]
    (root / f"{TRAIT_AXES_STEM}.json").write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    return root


@pytest.fixture
def client(gdd_root: Path) -> Iterator[TestClient]:
    """Client avec le dossier GDD de test, en session invitée (lecture ouverte à l'invité)."""
    app.dependency_overrides[get_gdd_fiches_root] = lambda: gdd_root
    app.dependency_overrides[get_current_user] = lambda: {
        "sub": "guest-sonde", "sid": "sonde", "role": "guest", "username": "invité",
    }
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.pop(get_gdd_fiches_root, None)
    app.dependency_overrides.pop(get_current_user, None)


def test_axes_of_a_character_split_on_the_arrow(client: TestClient) -> None:
    """Les axes du PJ demandé seulement, pôles coupés sur « ↔ », lignes invalides ou non finies
    ignorées, valeur bornée à ±100."""
    response = client.get(f"/api/v1/gdd-fiches/trait-axes/{PC_ID}")
    assert response.status_code == 200
    assert response.json() == {
        "entryId": PC_ID,
        "axes": [
            {"axis": "Empathique ↔ Insensible", "positive": "Empathique", "negative": "Insensible", "value": 20},
            {"axis": "Humble ↔ Orgueilleuse", "positive": "Humble", "negative": "Orgueilleuse", "value": -40},
            {"axis": "Brave ↔ Lâche", "positive": "Brave", "negative": "Lâche", "value": 100},
        ],
    }


def test_same_axis_of_another_character_keeps_its_own_value(client: TestClient) -> None:
    """Le même axe pour un autre PJ porte sa valeur ; l'id se compare sans tirets."""
    response = client.get(f"/api/v1/gdd-fiches/trait-axes/{OTHER_PC_ID.replace('-', '')}")
    assert [axis["value"] for axis in response.json()["axes"]] == [-30]


def test_unknown_character_or_missing_file_is_an_empty_list(client: TestClient, gdd_root: Path) -> None:
    """PJ absent de la base, puis fichier absent : 200 et liste vide (le front prend 0)."""
    assert client.get("/api/v1/gdd-fiches/trait-axes/inconnu").json()["axes"] == []
    (gdd_root / f"{TRAIT_AXES_STEM}.json").unlink()
    response = client.get(f"/api/v1/gdd-fiches/trait-axes/{PC_ID}")
    assert response.status_code == 200
    assert response.json() == {"entryId": PC_ID, "axes": []}


def test_a_base_split_into_one_file_per_row_keeps_its_axes(client: TestClient, gdd_root: Path) -> None:
    """Base découpée en dossier de fiches : mêmes axes que depuis le fichier d'un bloc."""
    url = f"/api/v1/gdd-fiches/trait-axes/{PC_ID}"
    before = client.get(url).json()["axes"]
    monolith = gdd_root / f"{TRAIT_AXES_STEM}.json"
    folder = gdd_root / TRAIT_AXES_STEM
    folder.mkdir()
    for row in json.loads(monolith.read_text(encoding="utf-8")):
        (folder / f"{row['notion_page_id']}.json").write_text(
            json.dumps(row, ensure_ascii=False), encoding="utf-8"
        )
    monolith.unlink()

    assert client.get(url).json()["axes"] == before != []


@pytest.mark.parametrize(
    ("name", "poles"),
    [("Empathique ↔ Insensible", ("Empathique", "Insensible")), ("Seul", None), ("↔ Vide", None)],
)
def test_split_axis_name(name: str, poles: tuple[str, str] | None) -> None:
    """Pôles d'un titre d'axe ; ``None`` sans séparateur ou avec un pôle vide."""
    assert split_axis_name(name) == poles
