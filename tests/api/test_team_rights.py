"""Une seule équipe : tout compte lit et écrit toutes les scènes, l'invité n'a que celles qu'on lui ouvre.

Supprimer une scène et l'ouvrir aux invités restent au propriétaire et à l'administrateur.
"""
from __future__ import annotations

import json
from typing import Any

import pytest

from services.repositories.sqlite.connection import DatabaseConnection
from tests.api.guest_support import DIALOGUES, DOCUMENTS, SCENES, Site

FORGE = f"{DOCUMENTS}/forge"
READS = (
    FORGE,
    f"{FORGE}/layout",
    f"{FORGE}/journal",
    f"{FORGE}/versions",
    f"{DIALOGUES}/forge/metadata",
    f"{DIALOGUES}/forge/permissions",
    f"{DIALOGUES}/forge/preview-export",
    f"{DIALOGUES}/forge/download",
)


def _document(line: str) -> dict[str, Any]:
    nodes = [{"id": "START", "speaker": "Grish", "line": line, "nextNode": "END"}]
    return {"schemaVersion": "1.2.0", "title": "La forge", "nodes": nodes}


def _save(site: Site, who: str, line: str, revision: int, scene_id: str = "forge") -> Any:
    body = {"document": _document(line), "revision": revision}
    return site.ask(who, "PUT", f"{DOCUMENTS}/{scene_id}", json=body)


def _revision(site: Site, scene_id: str = "forge") -> int:
    return int(site.ask("admin", "GET", f"{DOCUMENTS}/{scene_id}").json()["revision"])


@pytest.fixture
def forge(site: Site) -> Site:
    """« La forge », écrite par l'autrice, fermée aux invités."""
    site.write("forge", "Approchez.")
    return site


@pytest.fixture
def ownerless(site: Site) -> Site:
    """Scène d'avant l'index : un fichier, sans propriétaire connu."""
    text = json.dumps(_document("Le secret du forgeron."))
    (site.scenes / "historique.json").write_text(text, encoding="utf-8")
    return site


@pytest.mark.p0
@pytest.mark.parametrize("path", READS)
def test_every_account_reads_the_scene_and_the_guest_does_not(forge: Site, path: str) -> None:
    """La même scène pour l'autrice, son collègue et l'administrateur."""
    assert [forge.ask(who, "GET", path).status_code for who in ("autrice", "voisin", "admin")] == [200] * 3
    assert forge.ask("invite", "GET", path).status_code in (403, 404)


@pytest.mark.p0
def test_another_account_writes_the_scene_without_taking_it(forge: Site) -> None:
    """Texte, positions et journal s'écrivent ; l'autrice reste propriétaire, le collègue signe."""
    saved = _save(forge, "voisin", "Reculez.", _revision(forge))
    revision = forge.ask("voisin", "GET", f"{FORGE}/layout").json()["revision"]
    layout = {"layout": {"nodes": {"START": {"x": 1, "y": 2}}}, "revision": revision}
    journal = {"journal": {"entries": {}}, "revision": 1}

    assert saved.status_code == 200, saved.text
    assert forge.ask("voisin", "PUT", f"{FORGE}/layout", json=layout).status_code == 200
    assert forge.ask("voisin", "PUT", f"{FORGE}/journal", json=journal).status_code == 200
    (seen,) = forge.listed("autrice")
    assert (seen["owner_username"], seen["capabilities"]["is_owner"]) == ("autrice", True)
    metadata = forge.ask("autrice", "GET", f"{DIALOGUES}/forge/metadata").json()
    assert metadata["last_modified_by_username"] == "voisin"
    assert forge.ask("voisin", "GET", FORGE).json()["capabilities"] == {
        "can_read": True, "can_edit": True, "can_delete": False, "is_owner": False,
    }


def test_the_history_names_who_wrote_each_state(forge: Site) -> None:
    """L'état remplacé est signé de l'autrice, l'état présent du collègue."""
    assert _save(forge, "voisin", "Reculez.", _revision(forge)).status_code == 200

    history = forge.ask("autrice", "GET", f"{FORGE}/versions").json()

    assert history["current"]["by"] == "voisin"
    assert history["versions"][0]["by"] == "autrice"


def test_two_accounts_on_the_same_scene_meet_in_a_conflict(forge: Site) -> None:
    """La seconde écriture reçoit l'état présent, de quoi fusionner ; rien n'est écrasé."""
    revision = _revision(forge)
    assert _save(forge, "voisin", "Du collègue.", revision).status_code == 200

    refused = _save(forge, "autrice", "De l'autrice.", revision)

    assert refused.status_code == 409
    assert "Du collègue." in refused.text
    merged = _save(forge, "autrice", "Des deux.", _revision(forge))
    assert merged.status_code == 200
    assert forge.ask("voisin", "GET", FORGE).json()["document"]["nodes"][0]["line"] == "Des deux."


@pytest.mark.p0
def test_only_the_owner_or_an_administrator_deletes(forge: Site) -> None:
    """Le refus porte sur la suppression, et le dit."""
    refused = forge.ask("voisin", "DELETE", FORGE)

    assert (refused.status_code, refused.json()["error"]["code"]) == (403, "DIALOGUE_DELETE_DENIED")
    assert forge.ask("invite", "DELETE", FORGE).status_code == 403
    assert forge.ask("autrice", "DELETE", FORGE).status_code == 204


@pytest.mark.p0
def test_an_ownerless_scene_belongs_to_the_whole_team(ownerless: Site) -> None:
    """Visible, cherchée et écrite par chacun ; elle ne prend pas pour propriétaire qui l'enregistre."""
    url = f"{DOCUMENTS}/historique"
    for who in ("autrice", "voisin"):
        (seen,) = ownerless.listed(who)
        assert seen["capabilities"] == {
            "can_read": True, "can_edit": True, "can_delete": False, "is_owner": False,
        }
    assert ownerless.listed("invite") == []
    assert ownerless.ask("invite", "GET", url).status_code == 404

    assert _save(ownerless, "voisin", "Le forgeron parle.", 1, "historique").status_code == 200

    found = ownerless.ask("autrice", "GET", f"{SCENES}/search", params={"q": "forgeron parle"}).json()
    assert found["document_ids"] == ["historique"]
    metadata = ownerless.ask("autrice", "GET", f"{DIALOGUES}/historique/metadata").json()
    assert (metadata["owner_id"], metadata["last_modified_by_username"]) == (None, "voisin")
    assert ownerless.ask("autrice", "GET", f"{url}/versions").json()["current"]["by"] == "voisin"
    assert ownerless.ask("voisin", "DELETE", url).status_code == 403
    assert ownerless.ask("admin", "DELETE", url).status_code == 204


def test_an_ownerless_scene_enters_a_collection(ownerless: Site) -> None:
    """L'Accueil la montre à tous : la ranger ne répond pas qu'elle n'existe plus."""
    created = ownerless.ask("voisin", "POST", "/api/v1/collections", json={"name": "Quête"}).json()
    url = f"/api/v1/collections/{created['id']}/dialogues"

    added = ownerless.ask("voisin", "POST", url, json={"document_ids": ["historique"]})
    unknown = ownerless.ask("voisin", "POST", url, json={"document_ids": ["absente"]})

    assert (added.status_code, added.json()["dialogue_ids"]) == (200, ["historique"])
    assert unknown.status_code == 404
    assert ownerless.listed("autrice")[0]["owner_id"] is None


def test_who_can_open_the_scene_to_guests(forge: Site) -> None:
    """Tout compte sait si la scène est publique ; le propriétaire et l'administrateur le décident."""
    url = f"{DIALOGUES}/forge/permissions"
    seen = {who: forge.ask(who, "GET", url).json() for who in ("autrice", "voisin", "admin")}

    assert seen == {
        "autrice": {"can_manage": True, "guest_visible": False},
        "voisin": {"can_manage": False, "guest_visible": False},
        "admin": {"can_manage": True, "guest_visible": False},
    }
    refused = forge.open_to_guests("forge", who="voisin")
    assert refused.status_code == 403
    assert "propriétaire de la scène ou un administrateur" in refused.text
    assert forge.ask("invite", "GET", url).status_code == 403
    assert forge.ask("voisin", "GET", f"{DIALOGUES}/absente/permissions").status_code == 404


def test_a_share_from_before_changes_nothing(
    forge: Site, isolated_app_database: DatabaseConnection
) -> None:
    """Les lignes restent en base ; personne n'y gagne ni n'y perd un droit, et leur route a disparu."""
    before = forge.ask("voisin", "GET", FORGE).json()["capabilities"]
    isolated_app_database.execute(
        "INSERT INTO dialogue_shares(document_id, user_id, permission, created_at)"
        " SELECT 'forge', id, 'writer', datetime('now') FROM users WHERE username = 'voisin'"
    )

    assert forge.ask("voisin", "GET", FORGE).json()["capabilities"] == before
    assert forge.ask("voisin", "DELETE", FORGE).status_code == 403
    assert forge.ask("autrice", "GET", f"{DIALOGUES}/forge/shares").status_code == 404
    assert _save(forge, "autrice", "Encore.", _revision(forge)).status_code == 200
    assert isolated_app_database.execute_scalar("SELECT COUNT(*) FROM dialogue_shares") == 1
