"""Scène d'exemple : ce que chacun en voit, et ce qu'elle contient."""
from __future__ import annotations

import re
from io import BytesIO
from pathlib import Path
from typing import Any

import pytest
from PIL import Image

from api.main import app
from api.routers.gdd_images import get_gdd_image_service
from services.flag_catalog_service import FlagCatalogService
from services.gdd_image_service import GddImageService
from services.sample_scene import SAMPLE_SCENE_ID, read_sample_scene
from services.sample_scene_summary import sample_scene_entry_ids
from services.skill_check_catalog import load_attribute_entries, load_skill_entries
from services.unity_export_validation_service import validate_unity_export_document
from tests.api.guest_support import DOCUMENTS, SCENES, Site

EVERYONE = ("admin", "autrice", "invite")
OUTCOMES = ("testCriticalFailureNode", "testFailureNode", "testSuccessNode", "testCriticalSuccessNode")


def _nodes() -> list[dict[str, Any]]:
    nodes = read_sample_scene().document["nodes"]
    assert isinstance(nodes, list)
    return nodes


@pytest.mark.p0
@pytest.mark.parametrize("who", EVERYONE)
def test_everyone_reads_the_sample_and_none_may_write_it(site: Site, who: str) -> None:
    """Dialogue, fiche et positions pour tous, invité compris ; aucun droit d'écrire."""
    url = f"{DOCUMENTS}/{SAMPLE_SCENE_ID}"
    body = site.ask(who, "GET", url)
    assert body.status_code == 200
    assert body.json()["document"]["nodes"][0]["line"] == _nodes()[0]["line"]
    assert body.json()["document"]["scene"]["place"]
    layout = site.ask(who, "GET", f"{url}/layout")
    assert layout.status_code == 200
    assert set(layout.json()["layout"]["nodesLR"]) == {node["id"] for node in _nodes()}
    if who != "invite":
        served = body.json()["capabilities"]
        assert (served["can_read"], served["can_edit"], served["can_delete"]) == (True, False, False)
        assert site.ask(who, "GET", f"{url}/versions").json()["versions"] == []


@pytest.mark.parametrize("who", EVERYONE)
def test_the_sample_is_beside_the_scenes(site: Site, who: str) -> None:
    """Donnée à part : ni dans la liste, ni dans le total, ni dans la recherche."""
    site.write("guet")
    site.open_to_guests("guet")
    body = site.ask(who, "GET", SCENES).json()
    assert [item["filename"] for item in body["dialogues"]] == ["guet.json"]
    assert body["total"] == 1
    sample = body["sample"]
    assert sample["document_id"] == SAMPLE_SCENE_ID
    assert (sample["reply_count"], sample["ending_count"]) == (11, 17)
    assert sample["excerpt"] in _nodes()[0]["line"]
    assert not set("*«»") & set(sample["excerpt"])
    assert [member["name"] for member in sample["cast"]]
    found = site.ask(who, "GET", f"{SCENES}/search", params={"q": sample["title"]})
    assert SAMPLE_SCENE_ID not in found.text


def test_a_stray_file_with_the_reserved_id_is_not_listed(site: Site) -> None:
    """Un fichier posé à la main sous l'identifiant réservé ne s'affiche ni ne s'ouvre."""
    site.write("guet")
    stray = site.scenes / f"{SAMPLE_SCENE_ID}.json"
    stray.write_text((site.scenes / "guet.json").read_text(encoding="utf-8"), encoding="utf-8")
    assert [item["filename"] for item in site.listed("admin")] == ["guet.json"]
    opened = site.ask("admin", "GET", f"{DOCUMENTS}/{SAMPLE_SCENE_ID}").json()
    assert opened["document"]["title"] == read_sample_scene().document["title"]


def test_a_guest_still_reads_no_closed_scene(site: Site) -> None:
    """L'exemple n'ouvre aucune autre scène."""
    site.write("guet")
    assert site.ask("invite", "GET", f"{DOCUMENTS}/guet").status_code == 404
    assert site.listed("invite") == []


def test_the_sample_is_a_tree_with_a_four_way_test() -> None:
    """Chaque réplique a une seule arrivée ; un test a quatre issues ; aucune branche ne reste ouverte."""
    nodes = _nodes()
    ids = {node["id"] for node in nodes}
    targets = []
    tested = 0
    for node in nodes:
        assert node["choices"], node["id"]
        assert "nextNode" not in node
        for choice in node["choices"]:
            if "test" in choice:
                tested += 1
                assert "targetNode" not in choice
                targets += [choice[outcome] for outcome in OUTCOMES]
            else:
                targets.append(choice["targetNode"])
    inner = [target for target in targets if target != "END"]
    assert tested == 1
    assert sorted(inner) == sorted(ids - {"START"})


def test_the_sample_exports_without_a_remark() -> None:
    """Schéma Unity : ni erreur, ni avertissement."""
    result = validate_unity_export_document(read_sample_scene().document)
    assert (result.is_valid, result.errors, result.warnings) == (True, [], [])


@pytest.mark.p0
def test_the_catalogues_know_every_mechanic_of_the_sample(site: Site) -> None:
    """La copie s'enregistre telle quelle : le serveur y contrôle flags, tests, conditions et effets."""
    copied = site.ask("autrice", "POST", f"{DOCUMENTS}/{SAMPLE_SCENE_ID}/copy").json()
    url = f"{DOCUMENTS}/{copied['documentId']}"
    document = site.ask("autrice", "GET", url).json()["document"]
    saved = site.ask(
        "autrice", "PUT", url, json={"document": document, "revision": 1, "validationMode": "export"}
    )
    assert saved.status_code == 200, saved.text
    assert not saved.json().get("validationReport"), saved.text


def test_the_flag_and_the_skill_test_are_in_the_catalogues() -> None:
    """Un flag de réplique ou une compétence hors catalogue s'enregistre sans remarque : les comparer ici."""
    flags = {definition["id"] for definition in FlagCatalogService().load_definitions()}
    attributes = {entry.id for entry in load_attribute_entries()}
    skills = {entry.id for entry in load_skill_entries()}
    used_flags = {node["consequences"]["flag"] for node in _nodes() if "consequences" in node}
    assert used_flags and used_flags <= flags
    [test] = [choice["test"] for node in _nodes() for choice in node["choices"] if "test" in choice]
    attribute, skill, difficulty = re.split(r"[+:]", test)
    assert attribute in attributes and skill in skills and int(difficulty) > 0


def test_a_guest_sees_the_portrait_of_the_sample(site: Site, tmp_path: Path) -> None:
    """Le portrait de l'exemple s'ouvre sans une scène ouverte ; celui d'une autre fiche, non."""
    service = GddImageService(tmp_path / "images")
    picture = BytesIO()
    Image.new("RGB", (400, 400), "gray").save(picture, "PNG")
    [shown] = sample_scene_entry_ids()
    hidden = "0" * 32
    for entry_id in (shown, hidden):
        service.save(entry_id, picture.getvalue())
    app.dependency_overrides[get_gdd_image_service] = lambda: service
    try:
        statuses = [
            site.ask("invite", "GET", f"/api/v1/gdd-images/{entry_id}/portrait").status_code
            for entry_id in (shown, hidden)
        ]
    finally:
        app.dependency_overrides.pop(get_gdd_image_service, None)
    assert statuses == [200, 404]


def test_the_interface_knows_the_same_identifier() -> None:
    """Une constante par langage : différentes, l'écran ne reconnaîtrait plus l'exemple."""
    constant = Path(__file__).resolve().parents[2] / "frontend" / "src" / "utils" / "sampleScene.ts"
    match = re.search(r"SAMPLE_SCENE_ID = '([^']+)'", constant.read_text(encoding="utf-8"))
    assert match is not None
    assert match.group(1) == SAMPLE_SCENE_ID
