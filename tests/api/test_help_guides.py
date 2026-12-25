"""Guides d'auteur (story 20.22) : ``GET /api/v1/help/guides`` et ``/guides/{id}``."""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Iterator

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from api.main import app
from api.routers.auth import get_current_user
from api.routers.help import get_help_guides_dir
from services.help_guides import GUIDE_ORDER, default_guides_dir, read_all_guides

REPO_ROOT = Path(__file__).resolve().parents[2]
PUBLISHED_ANCHORS = REPO_ROOT / "tests" / "fixtures" / "help_published_anchors.json"
HELP_IMAGES_DIR = REPO_ROOT / "frontend" / "src" / "components" / "help" / "images"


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
    assert response.json()["guides"][0]["sections"][1] == {
        "id": "choisir",
        "title": "Choisir",
        "text": "Les touches 1 à 9.",
    }


@pytest.mark.parametrize("guide_id", ["SECURITY", "..%2FSECURITY", "absent", "Jouer"])
def test_guide_outside_whitelist_is_404(client: TestClient, guide_id: str) -> None:
    """Tout identifiant hors liste blanche répond 404, jamais le fichier."""
    response = client.get(f"/api/v1/help/guides/{guide_id}")
    assert response.status_code == 404
    assert "secret" not in response.text


def test_shipped_guides_parse_in_reading_order() -> None:
    """Les guides livrés sont ceux de l'ordre de lecture, avec au moins deux sections non vides."""
    guides = read_all_guides(default_guides_dir())
    assert tuple(g.id for g in guides) == GUIDE_ORDER
    assert all(len(g.sections) >= 2 for g in guides)
    assert [f"{g.id}#{s.id}" for g in guides for s in g.sections if not s.text] == []


def test_published_anchors_still_lead_to_a_section() -> None:
    """Les liens gardés par d'anciennes conversations trouvent toujours leur section."""
    published = json.loads(PUBLISHED_ANCHORS.read_text(encoding="utf-8"))
    anchors = {g.id: {s.id for s in g.sections} for g in read_all_guides(default_guides_dir())}
    missing = [f"{gid}#{a}" for gid, ids in published.items() for a in ids if a not in anchors.get(gid, set())]
    assert missing == []


def test_shipped_guides_links_and_images_lead_somewhere() -> None:
    """Un lien vise un guide et une ancre livrés ; une image existe dans les deux thèmes."""
    guides = read_all_guides(default_guides_dir())
    anchors = {g.id: {s.id for s in g.sections} for g in guides}
    broken: list[str] = []
    links = images = 0
    for guide in guides:
        for section in guide.sections:
            for bang, text, target in re.findall(r"(!?)\[([^\]]*)\]\(([^)]*)\)", section.text):
                where = f"{guide.id}#{section.id} : {target}"
                if bang:
                    images += 1
                    name = target.split(" ")[0]
                    files = [HELP_IMAGES_DIR / f"{name}-{theme}.webp" for theme in ("nuit", "papier")]
                    if not text or not all(path.is_file() for path in files):
                        broken.append(where)
                    continue
                links += 1
                match = re.fullmatch(r"(?:([a-z0-9-]+)\.md)?(?:#([a-z0-9-]+))?", target)
                target_id = (match[1] or guide.id) if match and target else ""
                if target_id not in anchors or (match and match[2] and match[2] not in anchors[target_id]):
                    broken.append(where)
    assert broken == []
    assert links > 0 and images > 0


def test_displayed_help_images_match_the_guides_and_the_files() -> None:
    """La table du front, seule à décider de l'affichage, connaît chaque image citée et sa taille."""
    table = (HELP_IMAGES_DIR.parent / "helpImages.ts").read_text(encoding="utf-8")
    declared = {
        name: (int(width), int(height))
        for name, width, height in re.findall(r"^  '?([a-z-]+)'?: \{ width: (\d+), height: (\d+)", table, re.MULTILINE)
    }
    cited = {
        match.split(" ")[0]
        for guide in read_all_guides(default_guides_dir())
        for section in guide.sections
        for match in re.findall(r"!\[[^\]]*\]\(([^)]*)\)", section.text)
    }
    assert cited == set(declared)
    for name, size in declared.items():
        for theme in ("nuit", "papier"):
            with Image.open(HELP_IMAGES_DIR / f"{name}-{theme}.webp") as image:
                assert image.size == size, f"{name}-{theme}"


def test_shipped_help_images_stay_light() -> None:
    """Images des guides : une par thème, 960 px de large et 80 Ko au plus, mêmes dimensions."""
    names = {path.name.rsplit("-", 1)[0] for path in HELP_IMAGES_DIR.glob("*.webp")}
    assert names
    for name in names:
        sizes = set()
        for theme in ("nuit", "papier"):
            path = HELP_IMAGES_DIR / f"{name}-{theme}.webp"
            assert path.stat().st_size <= 80 * 1024, path.name
            with Image.open(path) as image:
                sizes.add(image.size)
        assert len(sizes) == 1 and next(iter(sizes))[0] <= 960, name
