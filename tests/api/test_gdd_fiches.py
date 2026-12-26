"""Écran « Fiches du GDD » (story 20.25, lot B) : GET /api/v1/gdd-fiches et détail."""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any, Iterator
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_config_service, get_document_persistence_service
from api.main import app
from api.routers.auth import get_current_user
from api.routers.gdd_fiches import get_gdd_fiches_root
from services import gdd_fiches_service
from services.configuration_service import ConfigurationService
from services.gdd_notion_sync_dates import SYNC_DATES_FILE, record_synced

SPECIES_ID = "1a16e4d2-1b45-8062-aaa7-f39bb07d72f8"
COMMUNITY_ID = "1dd6e4d2-1b45-8074-9a3b-c0eca157003c"
PLACE_ID = "1b46e4d2-1b45-802a-8cc1-d19eea05d87d"
LANGUAGE_ID = "3281eb7f-6c69-431b-9258-ff09a8356ce7"
UNKNOWN_ID = "99999999-0000-0000-0000-000000000000"
NPC_ID = "1b46e4d2-1b45-8081-992e-febbfed44a5d"
PC_ID = "2b46e4d2-1b45-8081-992e-febbfed44a5d"
LONELY_ID = "3b46e4d2-1b45-8081-992e-febbfed44a5d"


def _fiche(name: str, page_id: str, values: dict[str, Any], sections: dict[str, str] | None = None,
           titles: dict[str, str] | None = None) -> dict[str, Any]:
    """Fiche GDD au format des shards."""
    return {
        "Nom": name,
        "values": values,
        "sections": sections or {},
        "section_titles": titles or {},
        "notion_page_id": page_id,
    }


def _write(folder: Path, record: dict[str, Any]) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{record['Nom'].replace(' ', '_')}_{record['notion_page_id']}.json").write_text(
        json.dumps(record, ensure_ascii=False), encoding="utf-8"
    )


@pytest.fixture
def gdd_root(tmp_path: Path) -> Path:
    """GDD minimal : les cinq dossiers et un monolithe (langues) pour les relations."""
    root = tmp_path / "GDD_categories"
    _write(root / "personnages", _fiche(
        "Forgeron Test",
        NPC_ID,
        {
            "Type": "PNJ secondaire",
            "Épithète": "La Forge ambulante",
            "Occupation": "Forge itinérante",
            "État": "A relire",
            "Dernière modification": "2026-07-22T20:27:00.000Z",
            "Espèce": SPECIES_ID,
            "Âge ou Nuées depuis la naissance": "47",
            "Pronoms (pour dialogues)": "il/lui",
            "Communautés": f"{COMMUNITY_ID}, {UNKNOWN_ID}",
            "Lieux de vie": f"{PLACE_ID}; ",
            "Alias": "Le Forgeron Vivant",
        },
        sections={
            "resume": "Un artisan.",
            "vide": "  ",
            "guides": '<pdf src="file://guide.pdf"></pdf>',
            "voix": f'Direct.<br>Vit à <mention-page url="https://app.notion.com/p/{PLACE_ID.replace("-", "")}"/>.',
        },
        titles={
            "resume": "Résumé de la fiche",
            "vide": "Vide",
            "guides": "Guides",
            "voix": "Voix et présence",
        },
    ))
    _write(root / "personnages", _fiche("Héroïne Test", PC_ID, {"Type": "PJ", "État": "Implémenté"}))
    _write(root / "personnages", _fiche("Solitaire", LONELY_ID, {"Type": "PNJ tertiaire"}))
    _write(root / "lieux", _fiche("Atelier Test", PLACE_ID, {"Type": "Lieu secondaire"}))
    _write(root / "especes", _fiche("Moribandons", SPECIES_ID, {"Type": "Espèce civilisée"}))
    _write(root / "communautes", _fiche(
        "Artisans", COMMUNITY_ID, {"Type": "Faction mineure", "Langues": LANGUAGE_ID}
    ))
    (root / "objets").mkdir()
    (root / "Langues.json").write_text(
        json.dumps([_fiche("Langue des forges", LANGUAGE_ID, {})], ensure_ascii=False),
        encoding="utf-8",
    )
    return root


@pytest.fixture
def dialogue_dir(tmp_path: Path) -> Path:
    """Dossier des dialogues ; les fiches de scène vont dans ``tmp_path/Scenes``."""
    path = tmp_path / "Dialogue"
    path.mkdir()
    (tmp_path / "Scenes").mkdir()
    return path


def _scene(dialogue_dir: Path, scene_id: str, sheet: dict[str, Any], replies: int,
           title: str | None = None) -> None:
    nodes = [{"id": f"N{i}", "speaker": "NPC", "line": f"Réplique {i}"} for i in range(replies)]
    nodes.append({"id": "VIDE", "speaker": "NPC", "line": "  "})
    document: dict[str, Any] = {"schemaVersion": "1.1.0", "nodes": nodes}
    if title:
        document["title"] = title
    (dialogue_dir / f"{scene_id}.json").write_text(json.dumps(document), encoding="utf-8")
    (dialogue_dir.parent / "Scenes" / f"{scene_id}.scene.json").write_text(
        json.dumps(sheet, ensure_ascii=False), encoding="utf-8"
    )


@pytest.fixture
def persistence() -> MagicMock:
    """Droit de lister : tout sauf les dialogues ``prive_*``."""
    service = MagicMock()
    service.access.can_list.side_effect = lambda document_id, _user, _path: not document_id.startswith("prive")
    return service


@pytest.fixture
def client(gdd_root: Path, dialogue_dir: Path, persistence: MagicMock) -> Iterator[TestClient]:
    """Client dont le GDD et les dialogues sont temporaires."""
    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.return_value = dialogue_dir
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_gdd_fiches_root] = lambda: gdd_root
    app.dependency_overrides[get_document_persistence_service] = lambda: persistence
    yield TestClient(app)
    for dep in (get_config_service, get_gdd_fiches_root, get_document_persistence_service):
        app.dependency_overrides.pop(dep, None)


def _category(payload: dict[str, Any], key: str) -> dict[str, Any]:
    return next(c for c in payload["categories"] if c["key"] == key)


def _by_name(category: dict[str, Any], name: str) -> dict[str, Any]:
    return next(f for f in category["fiches"] if f["name"] == name)


def test_list_counts_the_five_categories_in_board_order(client: TestClient) -> None:
    """Les cinq catégories dans l'ordre du board, comptées sur disque ; total cumulé."""
    payload = client.get("/api/v1/gdd-fiches").json()

    assert [c["key"] for c in payload["categories"]] == [
        "personnages", "lieux", "objets", "especes", "communautes",
    ]
    assert [c["count"] for c in payload["categories"]] == [3, 1, 0, 1, 1]
    assert payload["total"] == 6
    assert _category(payload, "especes")["category_file"] == "Espèces.json"


def test_list_summary_carries_notion_state_and_sync_date(client: TestClient, gdd_root: Path) -> None:
    """Résumé : id Notion, type, épithète, état, dernière modification et date posée par la synchro."""
    record_synced(gdd_root, "Personnages.json")
    record_synced(gdd_root, "Personnages.json", [PC_ID])
    payload = client.get("/api/v1/gdd-fiches").json()
    fiche = _by_name(_category(payload, "personnages"), "Forgeron Test")

    assert fiche["id"] == NPC_ID
    assert fiche["type"] == "PNJ secondaire"
    assert fiche["epithet"] == "La Forge ambulante"
    assert fiche["notion_state"] == "A relire"
    assert fiche["notion_modified_at"] == "2026-07-22T20:27:00.000Z"
    assert fiche["synced_at"] == client.get(f"/api/v1/gdd-fiches/personnages/{NPC_ID}").json()["synced_at"]
    assert datetime.fromisoformat(fiche["synced_at"]).tzinfo
    assert _by_name(_category(payload, "lieux"), "Atelier Test")["synced_at"] is None
    assert fiche["uses"] == []


def test_a_second_visit_reads_only_what_changed(
    client: TestClient, dialogue_dir: Path, gdd_root: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Fiches et scènes ne sont relues que si leur fichier change ; une fiche ouverte relit la sienne."""
    cited = {"npcs": [{"name": "Solitaire", "entryId": LONELY_ID}]}
    _scene(dialogue_dir, "acte_1", cited, 2)
    _scene(dialogue_dir, "acte_2", cited, 2)
    read: list[str] = []
    read_json = gdd_fiches_service._read_json

    def spy(path: Path) -> Any:
        read.append(path.name)
        return read_json(path)

    monkeypatch.setattr(gdd_fiches_service, "_read_json", spy)
    client.get("/api/v1/gdd-fiches")
    client.get(f"/api/v1/gdd-fiches/personnages/{NPC_ID}")
    read.clear()

    client.get("/api/v1/gdd-fiches")
    assert read == []
    client.get(f"/api/v1/gdd-fiches/personnages/{NPC_ID}")
    assert read == [f"Forgeron_Test_{NPC_ID}.json"]

    read.clear()
    _scene(dialogue_dir, "acte_2", {"npcs": []}, 2)
    renamed = _fiche("Solitaire", LONELY_ID, {"Type": "PNJ majeur"})
    _write(gdd_root / "personnages", renamed)
    fiche = _by_name(_category(client.get("/api/v1/gdd-fiches").json(), "personnages"), "Solitaire")
    assert sorted(read) == [f"Solitaire_{LONELY_ID}.json", "acte_2.scene.json"]
    assert (fiche["type"], [use["scene_id"] for use in fiche["uses"]]) == ("PNJ majeur", ["acte_1"])


@pytest.mark.parametrize(
    "held", [f"Solitaire_{LONELY_ID}.json", "acte_1.scene.json", "acte_1.json", SYNC_DATES_FILE]
)
def test_a_file_held_for_an_instant_is_back_on_the_next_visit(
    client: TestClient, dialogue_dir: Path, gdd_root: Path, monkeypatch: pytest.MonkeyPatch, held: str
) -> None:
    """Ouverture refusée (antivirus, autre processus sous Windows) : l'échec n'est pas gardé en cache."""
    _scene(dialogue_dir, "acte_1", {"npcs": [{"name": "Solitaire", "entryId": LONELY_ID}]}, 2)
    record_synced(gdd_root, "Personnages.json")
    refusals = [held]
    read_text = Path.read_text

    def read(path: Path, *args: Any, **kwargs: Any) -> str:
        if path.name in refusals:
            refusals.remove(path.name)
            raise PermissionError(13, "Fichier tenu par un autre processus")
        return read_text(path, *args, **kwargs)

    monkeypatch.setattr(Path, "read_text", read)
    assert client.get("/api/v1/gdd-fiches").status_code == 200
    assert refusals == []

    fiche = _by_name(_category(client.get("/api/v1/gdd-fiches").json(), "personnages"), "Solitaire")
    assert [(use["scene_id"], use["reply_count"]) for use in fiche["uses"]] == [("acte_1", 2)]
    assert fiche["synced_at"]


def test_detail_resolves_relations_and_drops_unknown_ids(client: TestClient) -> None:
    """Faits : relations en noms, id inconnu omis, âge en Nuées, champ vide omis."""
    response = client.get(f"/api/v1/gdd-fiches/personnages/{NPC_ID}")

    assert response.status_code == 200
    detail = response.json()
    assert detail["facts"] == [
        {"label": "ESPÈCE", "value": "Moribandons"},
        {"label": "OCCUPATION", "value": "Forge itinérante"},
        {"label": "ÂGE", "value": "47 Nuées"},
        {"label": "PRONOMS", "value": "il/lui"},
        {"label": "COMMUNAUTÉS", "value": "Artisans"},
        {"label": "LIEUX DE VIE", "value": "Atelier Test"},
    ]
    assert detail["aliases"] == "Le Forgeron Vivant"
    assert detail["category_file"] == "Personnages.json"


def test_detail_resolves_relations_from_root_monoliths(client: TestClient) -> None:
    """Une relation vers une base hors des cinq dossiers (monolithe racine) se résout aussi."""
    detail = client.get(f"/api/v1/gdd-fiches/communautes/{COMMUNITY_ID}").json()

    assert {"label": "LANGUES", "value": "Langue des forges"} in detail["facts"]


def test_detail_sections_follow_titles_order_and_skip_empty(client: TestClient) -> None:
    """Sections dans l'ordre de ``section_titles`` ; mentions résolues, pièces jointes retirées, vides omises."""
    detail = client.get(f"/api/v1/gdd-fiches/personnages/{NPC_ID}").json()

    assert detail["sections"] == [
        {"title": "Résumé de la fiche", "text": "Un artisan."},
        {"title": "Voix et présence", "text": "Direct.\nVit à Atelier Test."},
    ]


@pytest.mark.parametrize("path", [
    f"/api/v1/gdd-fiches/personnages/{UNKNOWN_ID}",
    f"/api/v1/gdd-fiches/dialogues/{NPC_ID}",
    f"/api/v1/gdd-fiches/lieux/{NPC_ID}",
])
def test_unknown_fiche_or_category_is_404(client: TestClient, path: str) -> None:
    """Fiche absente, catégorie hors board ou mauvaise catégorie : 404."""
    assert client.get(path).status_code == 404


def test_usage_by_entry_id_name_and_role(client: TestClient, dialogue_dir: Path) -> None:
    """Une scène cite une fiche par ``entryId``, sinon par nom et catégorie ; rôle et répliques."""
    _scene(dialogue_dir, "rencontre", {
        "npcs": [{"entryId": NPC_ID, "name": "Autre nom"}],
        "pc": {"entryId": None, "name": "héroïne test"},
        "place": {"entryId": None, "name": "Atelier Test"},
        "linkedEntries": [{"category": "species", "name": "Moribandons", "entryId": SPECIES_ID}],
    }, replies=19, title="Rencontre avec le forgeron")
    _scene(dialogue_dir, "sans_titre", {"npcs": [], "pc": {"entryId": PC_ID, "name": "x"}}, replies=2)

    payload = client.get("/api/v1/gdd-fiches").json()
    persos = _category(payload, "personnages")

    assert _by_name(persos, "Forgeron Test")["uses"] == [
        {"scene_id": "rencontre", "title": "Rencontre avec le forgeron", "role": "PNJ", "reply_count": 19},
    ]
    assert [(u["scene_id"], u["role"], u["title"]) for u in _by_name(persos, "Héroïne Test")["uses"]] == [
        ("rencontre", "PJ", "Rencontre avec le forgeron"),
        ("sans_titre", "PJ", "Sans titre"),
    ]
    assert _by_name(_category(payload, "lieux"), "Atelier Test")["uses"][0]["role"] == "LIEU"
    assert _by_name(_category(payload, "especes"), "Moribandons")["uses"][0]["role"] == "FICHE LIÉE"
    assert _by_name(persos, "Solitaire")["uses"] == []
    detail = client.get(f"/api/v1/gdd-fiches/personnages/{NPC_ID}").json()
    assert detail["uses"][0]["reply_count"] == 19


def test_usage_hides_scenes_the_user_cannot_list(client: TestClient, dialogue_dir: Path) -> None:
    """Une scène que l'utilisateur ne peut pas lister n'apparaît pas."""
    _scene(dialogue_dir, "prive_autre", {"npcs": [{"entryId": NPC_ID, "name": "x"}]}, replies=3)

    detail = client.get(f"/api/v1/gdd-fiches/personnages/{NPC_ID}").json()

    assert detail["uses"] == []


def test_dialogue_without_scene_sheet_is_not_a_use(client: TestClient, dialogue_dir: Path) -> None:
    """Un dialogue sans fiche de scène (import ancien) n'est pas compté."""
    (dialogue_dir / "ancien.json").write_text(
        json.dumps({"nodes": [{"id": "START", "speaker": "Forgeron Test", "line": "Salut"}]}),
        encoding="utf-8",
    )

    assert client.get(f"/api/v1/gdd-fiches/personnages/{NPC_ID}").json()["uses"] == []


@pytest.fixture
def as_guest() -> Iterator[None]:
    """Session invitée."""
    app.dependency_overrides[get_current_user] = lambda: {
        "sub": "guest-sonde", "sid": "sonde", "role": "guest", "username": "invité",
    }
    yield
    app.dependency_overrides.pop(get_current_user, None)


def test_guest_reads_fiches(client: TestClient, as_guest: None) -> None:
    """L'invité lit la liste et le détail."""
    assert client.get("/api/v1/gdd-fiches").status_code == 200
    assert client.get(f"/api/v1/gdd-fiches/personnages/{NPC_ID}").status_code == 200


@pytest.mark.p0
def test_guest_cannot_sync_an_entity(client: TestClient, as_guest: None) -> None:
    """``sync-entity`` écrit le GDD : refusé à l'invité (corps valide, garde sur le rôle)."""
    response = client.post(
        "/api/v1/gdd-notion-sync/sync-entity",
        json={"name": "Forgeron Test", "category_file": "Personnages.json"},
    )

    assert response.status_code == 403


@pytest.fixture
def as_writer() -> Iterator[dict[str, Any]]:
    """Session d'un compte auteur."""
    user: dict[str, Any] = {"sub": "auteur", "role": "writer", "username": "auteur"}
    app.dependency_overrides[get_current_user] = lambda: user
    yield user
    app.dependency_overrides.pop(get_current_user, None)


def test_writer_sync_entity_is_not_refused(client: TestClient, as_writer: dict[str, Any]) -> None:
    """Un compte non invité passe la garde : le service de synchro est appelé."""
    from api.dependencies import get_gdd_notion_sync_service

    svc = MagicMock()
    svc.sync_entity_by_name = AsyncMock(return_value={
        "success": True, "message": "ok", "query_name": "Forgeron Test",
        "resolved_name": "Forgeron Test", "notion_page_id": NPC_ID,
    })
    app.dependency_overrides[get_gdd_notion_sync_service] = lambda: svc
    try:
        response = client.post(
            "/api/v1/gdd-notion-sync/sync-entity",
            json={"name": "Forgeron Test", "category_file": "Personnages.json"},
        )
    finally:
        app.dependency_overrides.pop(get_gdd_notion_sync_service, None)

    assert response.status_code == 200
    assert response.json()["notion_page_id"] == NPC_ID
    svc.sync_entity_by_name.assert_awaited_once()
    assert svc.sync_entity_by_name.await_args.kwargs["name"] == "Forgeron Test"


def test_usage_asks_can_list_with_id_user_and_path(
    client: TestClient, dialogue_dir: Path, persistence: MagicMock, as_writer: dict[str, Any]
) -> None:
    """Le droit de lister est demandé avec (id du dialogue, utilisateur courant, chemin du fichier)."""
    _scene(dialogue_dir, "rencontre", {"npcs": [{"entryId": NPC_ID, "name": "x"}]}, replies=1)

    client.get(f"/api/v1/gdd-fiches/personnages/{NPC_ID}")

    persistence.access.can_list.assert_any_call("rencontre", as_writer, dialogue_dir / "rencontre.json")
    document_id, user, path = persistence.access.can_list.call_args.args
    assert isinstance(path, Path)
    assert user is as_writer


def test_clean_notion_markup_tables_images_and_unknown_mentions() -> None:
    """Tableau : une ligne par rangée ; image markdown retirée ; mention inconnue : texte gardé."""
    from services.gdd_fiches_service import clean_notion_markup

    table = "<table>\n<tr><td>Force</td><td>12</td></tr>\n<tr><td>Ruse</td><td>4</td></tr>\n</table>"
    assert clean_notion_markup(table, {}) == "Force · 12\nRuse · 4"
    assert clean_notion_markup("Avant ![carte](https://x/carte.png) après", {}) == "Avant  après"
    mention = f'Voir <mention-page url="https://app.notion.com/p/{UNKNOWN_ID.replace("-", "")}">la Forge</mention-page>.'
    assert clean_notion_markup(mention, {}) == "Voir la Forge."


def test_fiche_without_notion_page_id_is_not_listed(client: TestClient, gdd_root: Path) -> None:
    """Une fiche sans ``notion_page_id`` n'a pas d'adresse : elle n'est pas listée."""
    record = _fiche("Sans Id", "", {"Type": "PNJ"})
    (gdd_root / "personnages" / "Sans_Id.json").write_text(json.dumps(record), encoding="utf-8")

    persos = _category(client.get("/api/v1/gdd-fiches").json(), "personnages")

    assert "Sans Id" not in [f["name"] for f in persos["fiches"]]
    assert persos["count"] == 3


# --- Recherche plein texte (story 20.25, lot C : palette CTRL+K) ---------------------------


@pytest.fixture
def search_root(gdd_root: Path) -> Path:
    """Fiches où « cicatrice » apparaît un nombre connu de fois, avec et sans accents."""
    _write(gdd_root / "communautes", _fiche(
        "Symbiotes", "4b46e4d2-1b45-8081-992e-febbfed44a5d", {"Type": "Faction"},
        sections={"a": "Les CICATRICES servent de preuve. Une cicatrice, deux cicatrices, trois Cicatrices."},
        titles={"a": "Rites"},
    ))
    _write(gdd_root / "personnages", _fiche(
        "Saigneuse", "5b46e4d2-1b45-8081-992e-febbfed44a5d", {"Épithète": "La Main sûre"},
        sections={"a": "Incisions laissées ouvertes le temps de leur cicatrisation. Une cicatrice suffit."},
        titles={"a": "Résumé"},
    ))
    _write(gdd_root / "lieux", _fiche(
        "Mont Cicatrice", "6b46e4d2-1b45-8081-992e-febbfed44a5d",
        {"Type": "Lieu majeur", "Épithète": "Le Pic balafré"},
    ))
    _write(gdd_root / "objets", _fiche(
        "Lame", "7b46e4d2-1b45-8081-992e-febbfed44a5d", {"Épithète": "Celle qui laisse une cicatrice"},
    ))
    return gdd_root


def _search(client: TestClient, q: str, **params: Any) -> dict[str, Any]:
    response = client.get("/api/v1/gdd-fiches/search", params={"q": q, **params})
    assert response.status_code == 200, response.text
    return response.json()


def test_search_sorts_by_occurrences_and_counts_total(client: TestClient, search_root: Path) -> None:
    """Nom correspondant d'abord, puis occurrences (nom, épithète, texte) ; ``limit`` coupe.

    « Mont Cicatrice » n'a qu'une occurrence mais passe devant les fiches qui citent plus
    souvent le mot : sinon une fiche cherchée par son nom sortait des trois premières.
    """
    payload = _search(client, "cicat", limit=3)

    assert payload["total"] == 4
    assert [(r["name"], r["hits"], r["in_name"]) for r in payload["results"]] == [
        ("Mont Cicatrice", 1, True), ("Symbiotes", 4, False), ("Saigneuse", 2, False),
    ]
    assert payload["results"][1]["category"] == "communautes"
    assert payload["results"][1]["category_label"] == "Communautés"
    assert len(_search(client, "cicat", limit=10)["results"]) == 4


def test_search_ignores_accents_and_case(client: TestClient, search_root: Path) -> None:
    """« SÛRE » trouve « sûre », « cicatrisation » se trouve en tapant « CICATRISATION »."""
    assert [r["name"] for r in _search(client, "SURE")["results"]] == ["Saigneuse"]
    assert [r["name"] for r in _search(client, "CICATRISATION")["results"]] == ["Saigneuse"]


def test_search_in_name_returns_the_epithet(client: TestClient, search_root: Path) -> None:
    """Le nom correspond : ``in_name`` et l'épithète en guise d'extrait."""
    hit = next(r for r in _search(client, "mont cic")["results"] if r["name"] == "Mont Cicatrice")

    assert hit["in_name"] is True
    assert hit["excerpt"] == "Le Pic balafré"


def test_search_excerpt_is_centered_on_the_match(client: TestClient, search_root: Path) -> None:
    """Hors du nom : extrait d'une ligne autour de la première occurrence, coupé par « … »."""
    hit = next(r for r in _search(client, "cicatrisation")["results"])

    assert hit["in_name"] is False
    assert "cicatrisation" in hit["excerpt"]
    assert hit["excerpt"].startswith("…")
    assert "\n" not in hit["excerpt"]


def test_search_reads_text_values_not_relation_ids(client: TestClient, search_root: Path) -> None:
    """Les valeurs texte comptent ; une relation (ids Notion) ne se cherche pas."""
    assert [r["name"] for r in _search(client, "PNJ secondaire")["results"]] == ["Forgeron Test"]
    assert _search(client, SPECIES_ID[:8])["total"] == 0


@pytest.mark.parametrize("params", [{"q": "a"}, {"q": ""}, {}, {"q": "cicat", "limit": 0}])
def test_search_rejects_short_query_or_bad_limit(client: TestClient, params: dict[str, Any]) -> None:
    """q de moins de 2 caractères, absent, ou limite hors bornes : 422."""
    assert client.get("/api/v1/gdd-fiches/search", params=params).status_code == 422


def test_search_cache_follows_file_changes(client: TestClient, search_root: Path) -> None:
    """Le corpus est mis en cache, mais une fiche ajoutée sur disque est trouvée au prochain appel."""
    assert _search(client, "zorglub")["total"] == 0
    _write(search_root / "especes", _fiche("Zorglub", "8b46e4d2-1b45-8081-992e-febbfed44a5d", {}))

    assert [r["name"] for r in _search(client, "zorglub")["results"]] == ["Zorglub"]


@pytest.mark.parametrize(
    ("held", "url", "seen"),
    [
        # Index des noms.
        ("Atelier_Test", f"personnages/{NPC_ID}", "Atelier Test"),
        # Corpus de la recherche.
        ("Forgeron_Test", "search?q=forgeron", NPC_ID),
    ],
)
def test_an_index_built_without_a_held_file_is_not_kept(
    client: TestClient, search_root: Path, monkeypatch: pytest.MonkeyPatch,
    held: str, url: str, seen: str,
) -> None:
    """Fichier tenu un instant par un autre processus : la demande suivante le retrouve."""
    read_text = Path.read_text

    def read(path: Path, *args: Any, **kwargs: Any) -> str:
        if path.name.startswith(held):
            raise PermissionError(13, "Fichier tenu par un autre processus")
        return read_text(path, *args, **kwargs)

    with monkeypatch.context() as patch:
        patch.setattr(Path, "read_text", read)
        assert seen not in client.get(f"/api/v1/gdd-fiches/{url}").text

    assert seen in client.get(f"/api/v1/gdd-fiches/{url}").text


def test_guest_searches_fiches(client: TestClient, search_root: Path, as_guest: None) -> None:
    """L'invité cherche dans les fiches (lecture seule)."""
    assert _search(client, "cicat")["total"] == 4


@pytest.mark.parametrize(
    ("text", "folded"),
    [
        ("L’Éthérée", "l'etheree"),
        ("ÇA‘Œ", "ca'œ"),
        ("Zéphyrite", "zephyrite"),
    ],
)
def test_fold_search_text_drops_accents_and_keeps_length(text: str, folded: str) -> None:
    """Le surligneur du front réutilise les positions : la longueur ne bouge jamais."""
    from utils.text_folding import fold_search_text

    assert fold_search_text(text) == folded
    assert len(fold_search_text(text)) == len(text)


def test_search_excerpt_cuts_at_a_word_with_ellipses() -> None:
    """L'extrait commence sur un mot entier et porte « … » à chaque coupe."""
    from services.gdd_fiches_service import search_excerpt
    from utils.text_folding import fold_search_text

    text = (
        "Un très long préambule qui ne sert à rien du tout avant le mot Zéphyrite, "
        "puis une suite de texte qui continue encore longtemps après la mention."
    )
    excerpt = search_excerpt(text, fold_search_text(text), "zephyrite")
    assert excerpt == (
        "…sert à rien du tout avant le mot Zéphyrite, "
        "puis une suite de texte qui continue encore longtemps après la menti…"
    )


def test_search_excerpt_keeps_short_text_whole() -> None:
    from services.gdd_fiches_service import search_excerpt
    from utils.text_folding import fold_search_text

    assert search_excerpt("Une lame d’Éther", fold_search_text("Une lame d’Éther"), "d'ether") == "Une lame d’Éther"


def test_fingerprint_skips_file_deleted_after_listing(tmp_path: Path) -> None:
    """Un fichier supprimé par une sync entre listage et ``stat`` n'est pas une 500."""
    from services.gdd_fiches_service import _gdd_fingerprint

    kept = tmp_path / "kept.json"
    kept.write_text("{}", encoding="utf-8")
    fingerprint = _gdd_fingerprint([kept, tmp_path / "gone.json"])
    assert [entry[0] for entry in fingerprint] == [str(kept)]
