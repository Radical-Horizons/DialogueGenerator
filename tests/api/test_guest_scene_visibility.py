"""Un invité lit les scènes qu'on lui a ouvertes ; les autres n'existent pas pour lui.

Avant le 2026-12-26, tout visiteur du site public lisait toutes les scènes.
"""
from __future__ import annotations

import json
from io import BytesIO
from pathlib import Path
from typing import Any

import pytest
from PIL import Image

from api.main import app
from api.routers.gdd_fiches import get_gdd_fiches_root
from api.routers.gdd_images import get_gdd_image_service
from services.gdd_image_service import GddImageService
from services.gdd_trait_axes_service import TRAIT_AXES_STEM
from tests.api.guest_support import DIALOGUES, DOCUMENTS, SCENES, Site

AXES = "/api/v1/gdd-fiches/trait-axes"


def _png() -> bytes:
    buffer = BytesIO()
    Image.new("RGB", (400, 400), (120, 60, 30)).save(buffer, format="PNG")
    return buffer.getvalue()


def _answer(site: Site, path: str) -> tuple[int, dict[str, Any]]:
    """Réponse à l'invité, sans ce qui change à chaque requête."""
    response = site.ask("invite", "GET", path)
    body = response.json()
    body.get("error", {}).pop("request_id", None)
    body.get("error", {}).pop("timestamp", None)
    return response.status_code, body


def _found(site: Site, words: str) -> list[str]:
    body = site.ask("invite", "GET", f"{SCENES}/search", params={"q": words}).json()
    assert body["total"] == len(body["document_ids"])
    return list(body["document_ids"])


@pytest.mark.p0
def test_a_closed_scene_answers_like_one_that_does_not_exist(site: Site) -> None:
    """Même statut, même corps au nom près : ni contenu ni existence ne se devinent."""
    site.write("fermee", "Le secret du forgeron.")

    for suffix in ("", "/layout"):
        closed = _answer(site, f"{DOCUMENTS}/fermee{suffix}")
        missing = _answer(site, f"{DOCUMENTS}/absente{suffix}")
        assert closed[0] == 404
        assert json.dumps(closed).replace("fermee", "absente") == json.dumps(missing)
    assert site.listed() == []
    assert _found(site, "secret forgeron") == []


@pytest.mark.p0
def test_the_guest_reads_an_opened_scene_and_only_that_one(site: Site) -> None:
    """Document, positions, accueil et recherche s'ouvrent ensemble, et se referment ensemble."""
    site.write("fermee", "Le secret du forgeron.")
    site.write("ouverte", "Le secret du forgeron.")

    opened = site.open_to_guests("ouverte")

    assert opened.status_code == 200
    assert opened.json()["guest_visible"] is True
    document = site.ask("invite", "GET", f"{DOCUMENTS}/ouverte").json()
    assert document["document"]["title"] == "Titre de ouverte"
    assert document["capabilities"] == {
        "can_read": True, "can_edit": False, "can_delete": False, "is_owner": False,
    }
    assert site.ask("invite", "GET", f"{DOCUMENTS}/ouverte/layout").status_code == 200
    assert [scene["filename"] for scene in site.listed()] == ["ouverte.json"]
    assert _found(site, "secret forgeron") == ["ouverte"]

    site.open_to_guests("ouverte", False)
    assert site.ask("invite", "GET", f"{DOCUMENTS}/ouverte").status_code == 404
    assert site.listed() == []
    assert _found(site, "secret forgeron") == []


def test_the_guest_learns_nothing_of_the_team_from_the_home_screen(site: Site) -> None:
    """Un nom de compte sert à se connecter : il ne part pas à tout visiteur, ni le chemin du serveur."""
    site.write("ouverte")
    site.ask("autrice", "POST", f"{DIALOGUES}/ouverte/shares", json={"username": "voisin"})
    site.open_to_guests("ouverte")

    (scene,) = site.listed()

    assert "autrice" not in json.dumps(scene)
    assert str(site.scenes) not in json.dumps(scene)
    assert (scene["owner_id"], scene["last_modified_by"], scene["share_count"]) == (None, None, 0)
    assert scene["open_slot_count"] is None
    (owned,) = site.listed("autrice")
    assert owned["owner_username"] == "autrice"
    assert owned["share_count"] == 1
    assert owned["guest_visible"] is True


@pytest.mark.p0
def test_opening_a_scene_does_not_publish_the_notes_behind_it(site: Site) -> None:
    """Brief, fiches choisies pour l'IA, consignes et anciens textes vivent dans les mêmes fichiers."""
    node = {
        "id": "START", "speaker": "Grish", "line": "Approchez.", "status": "pending",
        "lastGenerationInstructions": "SECRET consigne",
        "regenerationHistory": [{"line": "SECRET ancien texte"}],
        "gddContextSelectionsSnapshot": {"characters_full": ["SECRET personnage"]},
        "contextGddHash": "SECRET empreinte",
        "choices": [{"text": "Partir", "targetNode": "END", "choiceId": "c1"}],
    }
    sheet = {
        "npcs": [{"name": "Grish", "entryId": None}], "pc": None,
        "place": {"name": "La forge", "entryId": None, "tint": "braise"},
        "brief": "SECRET brief", "linkedEntries": [{"category": "chapters", "name": "SECRET chapitre"}],
        "gddSearch": {"selected_elements": "SECRET passage"}, "authorProfileId": "SECRET profil",
    }
    site.write("forge", nodes=[node], scene=sheet)
    site.open_to_guests("forge")

    response = site.ask("invite", "GET", f"{DOCUMENTS}/forge")

    assert "SECRET" not in response.text
    document = response.json()["document"]
    assert document["scene"] == {key: sheet[key] for key in ("npcs", "pc", "place")}
    (read,) = document["nodes"]
    assert (read["line"], read["choices"][0]["text"]) == ("Approchez.", "Partir")
    assert "SECRET" not in json.dumps(site.listed())
    assert _found(site, "SECRET") == []
    assert site.ask("autrice", "GET", f"{DOCUMENTS}/forge").text.count("SECRET") == 8


@pytest.mark.p0
def test_the_guest_sees_the_images_of_opened_scenes_only(site: Site, tmp_path: Path) -> None:
    """L'index des images nommerait sinon toutes les fiches illustrées du GDD, portraits à l'appui."""
    npc, place, hidden = (f"{digit}" * 32 for digit in "123")
    images = GddImageService(tmp_path / "gdd_images")
    for entry_id in (npc, place, hidden):
        images.save(entry_id, _png())
    app.dependency_overrides[get_gdd_image_service] = lambda: images
    sheet = {"npcs": [{"name": "Grish", "entryId": npc}], "place": {"name": "La forge", "entryId": place}}
    site.write("ouverte", scene=sheet)
    site.write("fermee", scene={"npcs": [{"name": "Traître", "entryId": hidden}]})

    def shown(who: str) -> tuple[set[str], list[int]]:
        index = site.ask(who, "GET", "/api/v1/gdd-images").json()["images"]
        portraits = [
            site.ask(who, "GET", f"/api/v1/gdd-images/{entry_id}/portrait").status_code
            for entry_id in (npc, place, hidden)
        ]
        return set(index), portraits

    try:
        assert shown("invite") == (set(), [404, 404, 404])
        site.open_to_guests("ouverte")
        assert shown("invite") == ({npc, place}, [200, 200, 404])
        assert shown("autrice") == ({npc, place, hidden}, [200, 200, 200])
    finally:
        app.dependency_overrides.pop(get_gdd_image_service, None)


def test_the_guest_plays_with_the_traits_of_the_opened_scene_only(site: Site, tmp_path: Path) -> None:
    """La vue Jouer part du caractère du PJ ; celui des autres personnages reste dans le GDD."""
    played, other = "a" * 32, "b" * 32
    rows = [
        {
            "Nom": "Brave ↔ Lâche",
            "values": {"Personnage": pc, "Valeur": "40"},
            "sections": {},
            "notion_page_id": f"axe-{pc[0]}",
        }
        for pc in (played, other)
    ]
    (tmp_path / f"{TRAIT_AXES_STEM}.json").write_text(json.dumps(rows), encoding="utf-8")
    app.dependency_overrides[get_gdd_fiches_root] = lambda: tmp_path
    site.write("ouverte", scene={"npcs": [], "pc": {"name": "Seigneuresse", "entryId": played}})
    site.open_to_guests("ouverte")

    def values(who: str) -> list[list[float]]:
        return [
            [axis["value"] for axis in site.ask(who, "GET", f"{AXES}/{pc}").json()["axes"]]
            for pc in (played, other)
        ]

    try:
        assert values("autrice") == [[40], [40]]
        assert values("invite") == [[40], []]
    finally:
        app.dependency_overrides.pop(get_gdd_fiches_root, None)


def test_only_the_owner_or_an_administrator_opens_a_scene(site: Site) -> None:
    """Un co-éditeur écrit la scène, il ne décide pas de la publier."""
    site.write("fermee")
    assert site.open_to_guests("fermee", who="invite").status_code == 403
    assert site.open_to_guests("fermee", who="voisin").status_code == 403
    site.ask("autrice", "POST", f"{DIALOGUES}/fermee/shares", json={"username": "voisin"})
    assert site.open_to_guests("fermee", who="voisin").status_code == 403
    assert site.listed() == []

    assert site.open_to_guests("fermee", who="admin").status_code == 200
    assert len(site.listed()) == 1
    assert site.open_to_guests("absente", who="admin").status_code == 404


def test_every_account_that_reads_the_scene_sees_whether_it_is_open(site: Site) -> None:
    """Le co-éditeur doit savoir que ce qu'il écrit est public."""
    site.write("ouverte")
    site.ask("autrice", "POST", f"{DIALOGUES}/ouverte/shares", json={"username": "voisin"})
    before = site.ask("voisin", "GET", f"{DIALOGUES}/ouverte/permissions").json()
    site.open_to_guests("ouverte")
    after = site.ask("voisin", "GET", f"{DIALOGUES}/ouverte/permissions").json()
    assert (before["guest_visible"], after["guest_visible"]) == (False, True)


def test_a_scene_older_than_the_index_opens_without_any_preparation(site: Site) -> None:
    """Seul l'administrateur la voit ; il l'ouvre, sans devenir son propriétaire ni changer sa date."""
    path = site.scenes / "historique.json"
    path.write_text(json.dumps({"schemaVersion": "1.2.0", "nodes": []}), encoding="utf-8")
    (before,) = site.listed("admin")

    permissions = site.ask("admin", "GET", f"{DIALOGUES}/historique/permissions")
    assert permissions.status_code == 200
    assert permissions.json()["can_manage"] is True
    assert permissions.json()["guest_visible"] is False
    assert site.open_to_guests("historique", who="autrice").status_code == 403

    assert site.open_to_guests("historique", who="admin").json()["owner"]["user_id"] == "unknown"

    (after,) = site.listed("admin")
    assert after["owner_id"] is None
    assert after["created_at"][:19] == before["created_at"][:19]
    assert [scene["filename"] for scene in site.listed()] == ["historique.json"]
    assert site.listed("autrice") == []


def test_a_scene_older_than_the_index_can_be_shared_too(site: Site) -> None:
    """La même fenêtre partage et ouvre : l'un n'échoue pas là où l'autre passe."""
    path = site.scenes / "historique.json"
    path.write_text(json.dumps({"schemaVersion": "1.2.0", "nodes": []}), encoding="utf-8")

    shared = site.ask(
        "admin", "POST", f"{DIALOGUES}/historique/shares", json={"username": "voisin"}
    )

    assert shared.status_code == 201
    assert [scene["filename"] for scene in site.listed("voisin")] == ["historique.json"]
    assert site.listed() == []


def test_a_deleted_scene_written_again_is_closed(site: Site) -> None:
    """Le nom ne garde pas l'ouverture : c'est une autre scène."""
    site.write("forge")
    site.open_to_guests("forge")
    assert site.ask("autrice", "DELETE", f"{DOCUMENTS}/forge").status_code == 204
    site.write("forge", "Tout autre chose.")

    assert site.ask("invite", "GET", f"{DOCUMENTS}/forge").status_code == 404
    assert site.listed() == []


def test_opening_and_closing_are_in_the_audit_log(site: Site) -> None:
    """Une ligne par changement ; redemander l'état présent n'en ajoute pas."""
    site.write("forge")
    for visible in (True, True, False, False):
        assert site.open_to_guests("forge", visible).json()["guest_visible"] is visible

    logs = site.ask("admin", "GET", "/api/v1/audit-logs").json()["items"]
    guests = [entry for entry in logs if entry["action"].startswith("dialogue.guests")]
    assert sorted((entry["action"], entry["target_id"]) for entry in guests) == [
        ("dialogue.guests.closed", "forge"), ("dialogue.guests.opened", "forge"),
    ]
    assert {entry["actor_username"] for entry in guests} == {"autrice"}
