"""Un invité lit les scènes qu'on lui a ouvertes ; les autres n'existent pas pour lui.

Avant le 2026-12-26, tout visiteur du site public lisait toutes les scènes.
"""
from __future__ import annotations

import json
from typing import Any

import pytest

from tests.api.guest_support import DIALOGUES, DOCUMENTS, SCENES, Site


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
    (owned,) = site.listed("autrice")
    assert owned["owner_username"] == "autrice"
    assert owned["share_count"] == 1
    assert owned["guest_visible"] is True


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
