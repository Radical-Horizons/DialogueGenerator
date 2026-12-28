"""Copier une scène : ce que la copie reprend, ce qu'elle laisse, et ce qu'elle ne touche pas."""
from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest

import services.scene_copy_service as scene_copy_service
from api.dependencies import get_llm_usage_service
from api.main import app
from models.llm_usage import LLMUsageRecord
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_service import LLMUsageService
from services.repositories.llm_usage_repository import FileLLMUsageRepository
from services.repositories.sqlite.connection import DatabaseConnection
from services.sample_scene import SAMPLE_SCENE_ID, read_sample_scene
from services.scene_copy_service import copy_title
from services.scene_files import scene_sheet_path
from tests.api.guest_support import DIALOGUES, DOCUMENTS, Site

NODE: dict[str, Any] = {
    "id": "START",
    "speaker": "Grish",
    "line": "Approchez.",
    "status": "accepted",
    "lastGenerationInstructions": "Plus sec.",
    "regenerationHistory": [{"line": "Approche."}],
}
SCENE: dict[str, Any] = {
    "brief": "Un guet.",
    "gddSearch": {"source": "Un guet.", "fiches": [], "costEur": 0.04},
}


@pytest.fixture
def scene(site: Site) -> Site:
    """« Le guet » de l'autrice : versions, positions, ouverture aux invités, partage au voisin."""
    site.write("guet", nodes=[NODE], scene=SCENE)
    url = f"{DOCUMENTS}/guet"
    document = site.ask("autrice", "GET", url).json()
    body = {"document": {**document["document"], "title": "Le guet"}, "revision": document["revision"]}
    assert site.ask("autrice", "PUT", url, json=body).status_code == 200
    layout = {"nodes": {"START": {"x": 40, "y": 80}}, "nodesLR": {"START": {"x": 5, "y": 6}}, "nodesLRDirection": "TB"}
    revision = site.ask("autrice", "GET", f"{url}/layout").json()["revision"]
    assert site.ask(
        "autrice", "PUT", f"{url}/layout", json={"layout": layout, "revision": revision}
    ).status_code == 200
    assert site.open_to_guests("guet").status_code == 200
    assert site.ask(
        "autrice", "POST", f"{DIALOGUES}/guet/shares", json={"username": "voisin"}
    ).status_code in (200, 201)
    return site


def _copy(site: Site, who: str, scene_id: str) -> dict[str, str]:
    response = site.ask(who, "POST", f"{DOCUMENTS}/{scene_id}/copy")
    assert response.status_code == 201, response.text
    return dict(response.json())


def _snapshot(site: Site) -> dict[Path, bytes]:
    return {path: path.read_bytes() for path in site.scenes.parent.rglob("*") if path.is_file()}


def test_copy_takes_dialogue_sheet_and_layouts(scene: Site) -> None:
    """Textes, identifiants, statuts, fiche et positions ; ni consignes de génération, ni coût."""
    before = _snapshot(scene)
    copied = _copy(scene, "autrice", "guet")
    assert copied["title"] == "Le guet (copie)"

    url = f"{DOCUMENTS}/{copied['documentId']}"
    body = scene.ask("autrice", "GET", url).json()
    assert body["revision"] == 1
    document = body["document"]
    assert document["title"] == "Le guet (copie)"
    [node] = document["nodes"]
    assert (node["id"], node["line"], node["status"]) == ("START", "Approchez.", "accepted")
    assert "lastGenerationInstructions" not in node and "regenerationHistory" not in node
    assert document["scene"]["brief"] == "Un guet."
    assert document["scene"]["gddSearch"] == {"source": "Un guet.", "fiches": []}
    original = scene.ask("autrice", "GET", f"{DOCUMENTS}/guet/layout").json()["layout"]
    assert scene.ask("autrice", "GET", f"{url}/layout").json()["layout"] == original
    after = _snapshot(scene)
    assert {path: after[path] for path in before} == before


def test_copy_leaves_history_shares_and_visibility(scene: Site) -> None:
    """La copie n'a ni version, ni journal, ni partage, ni ouverture, et rien ne la suit."""
    scene_id = _copy(scene, "voisin", "guet")["documentId"]
    url = f"{DOCUMENTS}/{scene_id}"
    assert scene.ask("voisin", "GET", f"{url}/versions").json()["versions"] == []
    assert not (scene.scenes.parent / "Journal" / f"{scene_id}.journal.json").exists()
    assert scene.ask("voisin", "GET", f"{DIALOGUES}/{scene_id}/shares").json() == []
    # L'autrice de l'original n'y a aucun droit : la copie est au voisin.
    assert scene.ask("autrice", "GET", url).status_code == 403
    assert scene.ask("invite", "GET", url).status_code == 404
    assert [item["filename"] for item in scene.listed("invite")] == ["guet.json"]


def test_usage_of_the_original_stays_with_it(scene: Site, tmp_path: Path) -> None:
    """Mêmes identifiants de répliques des deux côtés : les coûts restent rangés par scène."""
    repository = FileLLMUsageRepository(storage_dir=str(tmp_path / "usage"))
    repository.save(
        LLMUsageRecord(
            request_id="r1", call_id="c1", timestamp=datetime(2026, 12, 10, tzinfo=UTC), model_name="modele",
            prompt_tokens=90, completion_tokens=10, total_tokens=100, estimated_cost=0.01, duration_ms=10,
            success=True, endpoint="generate-node", action="continuation", dialogue_id="guet", node_id="START",
        )
    )
    app.dependency_overrides[get_llm_usage_service] = lambda: LLMUsageService(repository, LLMPricingService())
    try:
        scene_id = _copy(scene, "autrice", "guet")["documentId"]
        counts = [
            scene.ask("autrice", "GET", f"/api/v1/llm-usage/dialogue/{owned}/costs").json()["node_count"]
            for owned in ("guet", scene_id)
        ]
    finally:
        app.dependency_overrides.pop(get_llm_usage_service, None)
    assert counts == [1, 0]


def test_writing_the_copy_leaves_the_original(scene: Site) -> None:
    """Écrire dans la copie ne touche ni le fichier ni le journal de l'original."""
    before = _snapshot(scene)
    scene_id = _copy(scene, "autrice", "guet")["documentId"]
    url = f"{DOCUMENTS}/{scene_id}"
    document = scene.ask("autrice", "GET", url).json()["document"]
    document["nodes"][0]["line"] = "Reculez."
    assert scene.ask("autrice", "PUT", url, json={"document": document, "revision": 1}).status_code == 200
    after = _snapshot(scene)
    assert {path: after[path] for path in before} == before


@pytest.mark.parametrize("who", ["invite", "voisin"])
def test_copy_needs_an_account_and_the_right_to_write(site: Site, who: str) -> None:
    """Ni l'invité, ni un compte sans droit sur la scène."""
    site.write("guet")
    before = _snapshot(site)
    assert site.ask(who, "POST", f"{DOCUMENTS}/guet/copy").status_code == 403
    assert _snapshot(site) == before


def test_copy_of_a_missing_scene(site: Site) -> None:
    """404 pour une scène absente."""
    assert site.ask("admin", "POST", f"{DOCUMENTS}/absente/copy").status_code == 404


def test_copy_of_a_damaged_scene_writes_nothing(scene: Site) -> None:
    """Une fiche illisible refuse la copie, qui passerait sinon pour entière."""
    sheet = scene_sheet_path(scene.scenes, "guet")
    assert sheet.exists()
    sheet.write_text("{", encoding="utf-8")
    before = _snapshot(scene)
    assert scene.ask("autrice", "POST", f"{DOCUMENTS}/guet/copy").status_code == 422
    assert _snapshot(scene) == before


def test_a_failure_leaves_no_half_scene(
    scene: Site, isolated_app_database: DatabaseConnection, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Disque plein au dernier fichier : aucun fichier de la copie, aucune ligne d'index."""
    before = _snapshot(scene)
    rows = isolated_app_database.execute_scalar("SELECT COUNT(*) FROM dialogues_index")
    real = scene_copy_service.replace_file
    calls = []

    def full_disk(path: Path, content: bytes) -> None:
        calls.append(path)
        if len(calls) == 4:
            raise OSError("Disque plein")
        real(path, content)

    monkeypatch.setattr(scene_copy_service, "replace_file", full_disk)
    with pytest.raises(OSError, match="Disque plein"):
        scene.ask("autrice", "POST", f"{DOCUMENTS}/guet/copy")
    assert len(calls) == 4
    assert _snapshot(scene) == before
    assert isolated_app_database.execute_scalar("SELECT COUNT(*) FROM dialogues_index") == rows


def test_copies_launched_together_differ(scene: Site) -> None:
    """Ni le même identifiant, ni le même titre."""
    with ThreadPoolExecutor(max_workers=6) as pool:
        copies = list(pool.map(lambda _: _copy(scene, "autrice", "guet"), range(6)))
    assert len({copy["documentId"] for copy in copies}) == 6
    assert sorted(copy["title"] for copy in copies) == sorted(
        ["Le guet (copie)", *(f"Le guet (copie {rank})" for rank in range(2, 7))]
    )


@pytest.mark.parametrize(
    ("title", "taken", "expected"),
    [
        ("Le guet", set(), "Le guet (copie)"),
        ("Le guet", {"le guet (copie)"}, "Le guet (copie 2)"),
        ("Le guet (copie)", {"le guet (copie)"}, "Le guet (copie 2)"),
        ("Le guet (copie 2)", {"le guet (copie)", "le guet (copie 2)"}, "Le guet (copie 3)"),
    ],
)
def test_copy_title(title: str, taken: set[str], expected: str) -> None:
    """Le rang suit les titres déjà portés, sans empiler les suffixes."""
    assert copy_title(title, taken) == expected


@pytest.mark.p0
def test_copy_of_an_untitled_scene_takes_the_shown_name(site: Site) -> None:
    """Sans titre écrit, l'écran montre le nom du fichier mis en forme : la copie le reprend."""
    document = {"schemaVersion": "1.2.0", "nodes": [NODE]}
    created = site.ask("autrice", "PUT", f"{DOCUMENTS}/voknir_rencontre", json={"document": document, "revision": 1})
    assert created.status_code == 200, created.text
    assert _copy(site, "autrice", "voknir_rencontre")["title"] == "Voknir rencontre (copie)"


def test_the_sample_is_copied_written_and_exported(site: Site) -> None:
    """Une copie de l'exemple est une scène comme une autre ; l'exemple ne bouge pas."""
    sample = read_sample_scene()
    copied = _copy(site, "autrice", SAMPLE_SCENE_ID)
    assert copied["title"] == f"{sample.document['title']} (copie)"
    url = f"{DOCUMENTS}/{copied['documentId']}"
    body = site.ask("autrice", "GET", url).json()
    assert [node["line"] for node in body["document"]["nodes"]] == [
        node["line"] for node in sample.document["nodes"]
    ]
    assert site.ask("autrice", "GET", f"{url}/layout").json()["layout"]["nodesLR"] == sample.layout["nodesLR"]
    assert [item["title"] for item in site.listed("autrice")] == [copied["title"]]

    body["document"]["nodes"][0]["line"] = "Autre réplique."
    saved = site.ask("autrice", "PUT", url, json={"document": body["document"], "revision": 1})
    assert saved.status_code == 200, saved.text
    exported = site.ask("autrice", "GET", f"{DIALOGUES}/{copied['documentId']}/download")
    assert exported.status_code == 200 and "Autre réplique." in exported.text
    assert "Autre réplique." not in site.ask("autrice", "GET", f"{DOCUMENTS}/{SAMPLE_SCENE_ID}").text
    assert json.dumps(read_sample_scene().document) == json.dumps(sample.document)
