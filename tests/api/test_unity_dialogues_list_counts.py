"""Comptage des nœuds et liens dans le listing Unity (écran 2e).

La liste de dialogues affiche la forme du dialogue (``N NŒUDS · M LIENS``) plutôt
que le poids du fichier : ces compteurs viennent du JSON déjà parsé pour le titre.
"""
from __future__ import annotations

import io
import json
import os
from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_config_service
from api.main import app
from api.routers.auth import get_current_user
from services.configuration_service import ConfigurationService
from services.unity_dialogue_search_fields import count_edges, count_nodes, count_replies


def test_compte_les_noeuds_et_les_choix_cibles() -> None:
    """Chaque choix pointant vers un nœud compte pour un lien."""
    data: list[dict[str, Any]] = [
        {
            "id": "START",
            "line": "Bonjour",
            "choices": [
                {"text": "a", "targetNode": "N2"},
                {"text": "b", "targetNode": "END"},
            ],
        },
        {"id": "N2", "line": "Suite", "choices": []},
    ]
    assert (count_nodes(data), count_edges(data)) == (2, 2)


def test_compte_les_branches_de_test_et_les_enchainements_directs() -> None:
    """Un test ouvre plusieurs arêtes ; ``nextNode`` en est une aussi."""
    data: list[dict[str, Any]] = [
        {
            "id": "START",
            "nextNode": "N2",
            "choices": [
                {
                    "text": "tenter",
                    "test": "Volonté+Sang-froid:12",
                    "testSuccessNode": "OK",
                    "testFailureNode": "KO",
                }
            ],
        }
    ]
    assert (count_nodes(data), count_edges(data)) == (1, 3)


def test_ignore_les_entrees_non_dict() -> None:
    """Un JSON partiellement corrompu ne doit pas faire échouer le listing."""
    data: list[Any] = [{"id": "A"}, "pas un nœud", None, 42]
    assert (count_nodes(data), count_edges(data)) == (1, 0)


def test_document_sans_noeud_compte_zero() -> None:
    """Un document vide a zéro nœud ; ce qui n'est pas un document n'a pas de compte."""
    assert count_nodes({"nodes": []}) == 0
    assert (count_nodes([]), count_edges([])) == (0, 0)
    assert count_nodes(42) is None


def test_choix_sans_cible_ne_compte_pas() -> None:
    """Un choix non relié n'est pas une arête du graphe."""
    data: list[dict[str, Any]] = [{"id": "A", "choices": [{"text": "orphelin"}]}]
    assert (count_nodes(data), count_edges(data)) == (1, 0)


def test_repliques_ecrites_seulement() -> None:
    """Une réplique vide, absente ou non textuelle n'est pas une réplique."""
    nodes: list[Any] = [
        {"id": "START", "line": "Bonjour"},
        {"id": "A", "line": ""},
        {"id": "B", "line": "  \t "},
        {"id": "C"},
        {"id": "D", "line": 42},
        "pas un nœud",
        {"id": "E", "line": "*Il se tait.*"},
    ]
    assert count_replies(nodes) == 2


# --- Accueil des scènes (story 20.26 lot A) : comptes, extrait et distribution au listing ---


@pytest.fixture
def dialogues_dir(tmp_path: Path) -> Iterator[Path]:
    """Dossier ``Dialogue`` servi par le listing ; les fiches vont dans ``../Scenes``."""
    directory = tmp_path / "Dialogue"
    directory.mkdir()
    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.return_value = str(directory)
    app.dependency_overrides[get_config_service] = lambda: config
    yield directory
    app.dependency_overrides.pop(get_config_service, None)


def _listed(name: str) -> dict[str, Any]:
    """Ligne du listing pour ce fichier."""
    response = TestClient(app).get("/api/v1/unity-dialogues")
    assert response.status_code == 200
    return next(d for d in response.json()["dialogues"] if d["filename"] == name)


SCENE_DOCUMENT: dict[str, Any] = {
    "schemaVersion": "1.2.0",
    "title": "Le forgeron",
    "nodes": [
        {
            "id": "START",
            "speaker": "Grish T'vok",
            "status": "pending",
            "line": "*Il lève les yeux.* Ah, une présence.",
            "choices": [
                {"text": "", "targetNode": "n1"},
                {"text": "Partir"},
            ],
        },
        {"id": "n1", "speaker": "Uresaïr", "line": "Bonjour.", "status": "pending"},
    ],
}


def test_listing_comptes_extrait_et_distribution_de_la_fiche(dialogues_dir: Path) -> None:
    """Avec fiche : comptes, extrait d'ouverture et distribution PNJ puis PJ."""
    (dialogues_dir / "forgeron.json").write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")
    scenes = dialogues_dir.parent / "Scenes"
    scenes.mkdir()
    (scenes / "forgeron.scene.json").write_text(
        json.dumps({"pc": {"entryId": None, "name": "Uresaïr"}, "npcs": [{"entryId": "g", "name": "Grish T'vok"}]}),
        encoding="utf-8",
    )

    item = _listed("forgeron.json")

    assert item["pending_count"] == 2
    assert item["open_slot_count"] == 1
    assert item["empty_choice_count"] == 1
    assert item["excerpt"] == "*Il lève les yeux.* Ah, une présence."
    # Story 20.20 lot B : l'id de la fiche GDD, pour les portraits de l'accueil.
    assert item["cast"] == [
        {"name": "Grish T'vok", "role": "npc", "entry_id": "g"},
        {"name": "Uresaïr", "role": "pc", "entry_id": None},
    ]


def test_listing_lieu_et_teinte_de_la_fiche(dialogues_dir: Path) -> None:
    """Story 20.20 : le listing porte le lieu et la teinte de la fiche, pour le point du classeur."""
    for name, place in (
        ("teinte", {"entryId": None, "name": "Caravane-atelier", "tint": "ardoise"}),
        ("lieu", {"entryId": "p", "name": "La Forge"}),
        ("vide", None),
    ):
        (dialogues_dir / f"{name}.json").write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")
        scenes = dialogues_dir.parent / "Scenes"
        scenes.mkdir(exist_ok=True)
        (scenes / f"{name}.scene.json").write_text(json.dumps({"npcs": [], "pc": None, "place": place}), encoding="utf-8")

    assert (_listed("teinte.json")["place_name"], _listed("teinte.json")["place_tint"]) == ("Caravane-atelier", "ardoise")
    assert (_listed("lieu.json")["place_name"], _listed("lieu.json")["place_tint"]) == ("La Forge", None)
    assert (_listed("vide.json")["place_name"], _listed("vide.json")["place_tint"]) == (None, None)


def test_listing_fiches_du_lieu_et_de_la_scene(dialogues_dir: Path) -> None:
    """Story 20.20 lot C : ids des fiches du lieu et de la Scène liée, pour la couverture de l'accueil."""
    (dialogues_dir / "couverte.json").write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")
    scenes = dialogues_dir.parent / "Scenes"
    scenes.mkdir()
    (scenes / "couverte.scene.json").write_text(
        json.dumps(
            {
                "npcs": [],
                "pc": None,
                "place": {"entryId": "lieu-1", "name": "Plis d'ossements"},
                "linkedEntries": [
                    {"category": "characters", "name": "Grish", "mode": "full", "entryId": "g"},
                    {"category": "scenes", "name": "Rencontre", "entryId": "scene-1"},
                ],
            }
        ),
        encoding="utf-8",
    )

    item = _listed("couverte.json")

    assert (item["place_entry_id"], item["scene_entry_id"]) == ("lieu-1", "scene-1")


def test_listing_sans_fiche_distribution_nulle(dialogues_dir: Path) -> None:
    """Sans fiche : comptes présents, ``cast`` à null (le front retombe sur ``speakers``)."""
    (dialogues_dir / "nu.json").write_text(json.dumps(SCENE_DOCUMENT["nodes"]), encoding="utf-8")

    item = _listed("nu.json")

    assert item["cast"] is None
    assert item["place_name"] is None
    assert item["place_tint"] is None
    assert item["place_entry_id"] is None
    assert item["scene_entry_id"] is None
    assert item["open_slot_count"] == 1
    assert item["speakers"] == ["Grish T'vok", "Uresaïr"]


def test_listing_fiche_illisible_distribution_nulle(dialogues_dir: Path) -> None:
    """Fiche ``Scenes/{id}.scene.json`` corrompue : ``cast`` à null, le document reste listé avec ses comptes."""
    (dialogues_dir / "abime.json").write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")
    scenes = dialogues_dir.parent / "Scenes"
    scenes.mkdir()
    (scenes / "abime.scene.json").write_text("{pas du json", encoding="utf-8")

    item = _listed("abime.json")

    assert item["cast"] is None
    assert item["pending_count"] == 2
    assert item["open_slot_count"] == 1
    assert item["empty_choice_count"] == 1


def test_listing_json_illisible_comptes_nuls(dialogues_dir: Path) -> None:
    """JSON illisible : agrégats et extrait null, la ligne reste listée."""
    (dialogues_dir / "casse.json").write_text("pas du json", encoding="utf-8")

    item = _listed("casse.json")

    for field in ("excerpt", "pending_count", "open_slot_count", "empty_choice_count"):
        assert item[field] is None


def test_listing_survit_a_un_fichier_mal_encode(
    dialogues_dir: Path, caplog: pytest.LogCaptureFixture
) -> None:
    """Un fichier enregistré en cp1252 n'est pas lu (signalé au journal) ; les autres scènes restent listées."""
    (dialogues_dir / "saine.json").write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")
    (dialogues_dir / "cp1252.json").write_bytes(
        json.dumps(SCENE_DOCUMENT, ensure_ascii=False).encode("cp1252")
    )

    broken = _listed("cp1252.json")

    assert broken["title"] is None and broken["node_count"] is None and broken["search_text"] is None
    assert _listed("saine.json")["title"] == "Le forgeron"
    assert "cp1252.json" in caplog.text


@pytest.mark.parametrize(
    "nodes",
    [
        [{"id": "START", "line": 3, "speaker": ["x"], "choices": 5}],
        [{"id": "START", "line": "Bonjour.", "choices": [None, {"text": 4, "targetNode": {"a": 1}}]}],
    ],
)
def test_listing_survit_a_un_json_de_forme_inattendue(dialogues_dir: Path, nodes: list[Any]) -> None:
    """JSON valide mais de forme inattendue : la liste s'affiche."""
    (dialogues_dir / "bizarre.json").write_text(json.dumps({"nodes": nodes}), encoding="utf-8")
    (dialogues_dir / "saine.json").write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")

    assert _listed("bizarre.json")["filename"] == "bizarre.json"
    assert _listed("saine.json")["title"] == "Le forgeron"


@pytest.mark.parametrize("field", ["title", "speaker", "line"])
def test_listing_survit_a_un_demi_caractere_isole(
    dialogues_dir: Path, caplog: pytest.LogCaptureFixture, field: str
) -> None:
    """``"\\ud83d"`` seul est du JSON valide, mais la réponse ne pourrait pas l'encoder : ce texte est ignoré."""
    node = {"id": "START", "speaker": "Uresaïr", "line": "Salut."}
    document: dict[str, Any] = {"title": "Coupée", "nodes": [node]}
    (document if field == "title" else node)[field] = "Salut \ud83d"
    (dialogues_dir / "coupee.json").write_text(json.dumps(document), encoding="utf-8")
    (dialogues_dir / "saine.json").write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")

    broken = _listed("coupee.json")

    assert broken["node_count"] == 1
    assert broken["title"] == (None if field == "title" else "Coupée")
    assert broken["speakers"] == (None if field == "speaker" else ["Uresaïr"])
    assert broken["excerpt"] == (None if field == "line" else "Salut.")
    assert _listed("saine.json")["title"] == "Le forgeron"
    assert "coupee.json" in caplog.text


def test_listing_survit_a_des_fichiers_compagnons_abimes(dialogues_dir: Path) -> None:
    """Lieu de la fiche au demi-caractère isolé, ``.meta`` en cp1252 : la scène reste listée, sans eux."""
    (dialogues_dir / "forgeron.json").write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")
    (dialogues_dir / "forgeron.meta").write_bytes('{"created_at": "é"}'.encode("cp1252"))
    scenes = dialogues_dir.parent / "Scenes"
    scenes.mkdir()
    (scenes / "forgeron.scene.json").write_text(
        json.dumps({"npcs": [{"entryId": "g", "name": "Grish"}], "place": {"entryId": None, "name": "Forge \ud83d"}}),
        encoding="utf-8",
    )

    item = _listed("forgeron.json")

    assert (item["title"], item["place_name"]) == ("Le forgeron", None)
    assert [member["name"] for member in item["cast"]] == ["Grish"]
    assert datetime.fromisoformat(item["created_at"]).tzinfo is not None


def test_date_de_modification_avec_fuseau(dialogues_dir: Path) -> None:
    """``modified_time`` porte son décalage UTC, au listing comme à la lecture : le navigateur
    prendrait une date sans fuseau pour son heure locale."""
    path = dialogues_dir / "datee.json"
    path.write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")
    os.utime(path, (1_766_000_000, 1_766_000_000))
    read = TestClient(app).get("/api/v1/unity-dialogues/datee.json").json()

    for value in (_listed("datee.json")["modified_time"], read["modified_time"]):
        assert datetime.fromisoformat(value) == datetime.fromtimestamp(1_766_000_000, tz=timezone.utc)
        assert datetime.fromisoformat(value).utcoffset() == timedelta(0)


def test_listing_suit_l_enregistrement(dialogues_dir: Path) -> None:
    """Les comptes sont recalculés à chaque listing : un fichier réécrit se relit à jour."""
    path = dialogues_dir / "suite.json"
    path.write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")
    assert _listed("suite.json")["open_slot_count"] == 1

    written = json.loads(json.dumps(SCENE_DOCUMENT))
    written["nodes"][0]["choices"][1]["targetNode"] = "n1"
    path.write_text(json.dumps(written), encoding="utf-8")
    assert _listed("suite.json")["open_slot_count"] == 0


def test_listing_accepte_le_document_persiste_et_le_tableau_nu(dialogues_dir: Path) -> None:
    """Deux formes circulent : tableau de la génération, document du disque."""
    nodes = [{"id": "A", "choices": [{"text": "x", "targetNode": "B"}]}, {"id": "B"}]
    (dialogues_dir / "tableau.json").write_text(json.dumps(nodes), encoding="utf-8")
    (dialogues_dir / "document.json").write_text(
        json.dumps({"schemaVersion": "1.2.0", "nodes": nodes}), encoding="utf-8"
    )

    for name in ("tableau.json", "document.json"):
        row = _listed(name)
        assert (row["node_count"], row["edge_count"]) == (2, 1)


# --- Coût d'un listing : ce qui se lit une seule fois ---


def test_listing_parcourt_les_personnages_une_seule_fois(
    dialogues_dir: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """L'index des locuteurs sert à toutes les scènes d'une liste."""
    characters = tmp_path / "gdd" / "personnages"
    characters.mkdir(parents=True)
    page_id = "1bc6e4d2-1b45-8013-831b-e5a42c40dd2f"
    (characters / "uresair.json").write_text(
        json.dumps({"Nom": "Uresaïr", "notion_page_id": page_id}), encoding="utf-8"
    )
    monkeypatch.setenv("GDD_CATEGORIES_PATH", str(tmp_path / "gdd"))
    names = ["a.json", "b.json", "c.json"]
    for name in names:
        (dialogues_dir / name).write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")
    scans: list[Path] = []
    real_glob = Path.glob

    def counted_glob(self: Path, *args: Any, **kwargs: Any) -> Iterator[Path]:
        if self == characters:
            scans.append(self)
        return real_glob(self, *args, **kwargs)

    monkeypatch.setattr(Path, "glob", counted_glob)

    dialogues = TestClient(app).get("/api/v1/unity-dialogues").json()["dialogues"]

    expected = {"Uresaïr": page_id.replace("-", "")}
    assert {d["filename"]: d["speaker_entries"] for d in dialogues} == dict.fromkeys(names, expected)
    assert len(scans) == 1


def test_listing_sort_quand_une_fiche_personnage_disparait(
    dialogues_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Une synchro du GDD pendant le listing coûte les portraits, jamais la liste."""
    (dialogues_dir / "forgeron.json").write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")

    def vanished(_gdd_root: Path) -> list[tuple[str, str]]:
        raise FileNotFoundError("personnages/uresair.json")

    monkeypatch.setattr("services.dialogue_listing_service.character_index", vanished)

    row = _listed("forgeron.json")
    assert row["speakers"]
    assert row["speaker_entries"] == {}


def test_listing_calcule_les_droits_une_fois_par_scene(
    dialogues_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Le même calcul des droits filtre la scène et remplit sa ligne."""
    for name in ("a", "b"):
        (dialogues_dir / f"{name}.json").write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")
    access = app.state.container.get_document_persistence_service().access
    computed: list[str] = []
    real_capabilities = access.capabilities

    def counted_capabilities(document_id: str, *args: Any) -> Any:
        computed.append(document_id)
        return real_capabilities(document_id, *args)

    monkeypatch.setattr(access, "capabilities", counted_capabilities)

    dialogues = TestClient(app).get("/api/v1/unity-dialogues").json()["dialogues"]

    assert all(d["capabilities"]["can_edit"] for d in dialogues)
    assert sorted(computed) == ["a", "b"]


def test_listing_ne_relit_que_la_scene_modifiee(
    dialogues_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Une scène inchangée n'est pas rouverte ; une scène réécrite se relit, elle seule."""
    for name in ("a.json", "b.json"):
        (dialogues_dir / name).write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")
    opened: list[str] = []
    real_open = io.open

    def counted_open(file: Any, *args: Any, **kwargs: Any) -> Any:
        if isinstance(file, (str, Path)) and Path(file).parent == dialogues_dir:
            opened.append(Path(file).name)
        return real_open(file, *args, **kwargs)

    monkeypatch.setattr(io, "open", counted_open)
    monkeypatch.setattr("builtins.open", counted_open)

    assert _listed("a.json")["title"] == "Le forgeron"
    assert sorted(opened) == ["a.json", "b.json"]
    opened.clear()
    assert _listed("a.json")["title"] == "Le forgeron"
    assert opened == []

    (dialogues_dir / "a.json").write_text(
        json.dumps({**SCENE_DOCUMENT, "title": "La forge éteinte"}), encoding="utf-8"
    )
    opened.clear()
    assert _listed("a.json")["title"] == "La forge éteinte"
    assert opened == ["a.json"]


def test_listing_suit_la_fiche_de_scene_quand_la_scene_ne_change_pas(dialogues_dir: Path) -> None:
    """La fiche vit dans son propre fichier : la modifier seule se voit au listing suivant."""
    (dialogues_dir / "forgeron.json").write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")
    sheet = dialogues_dir.parent / "Scenes" / "forgeron.scene.json"
    sheet.parent.mkdir()

    for place in ("La forge", "Le port"):
        sheet.write_text(json.dumps({"place": {"name": place}}), encoding="utf-8")
        assert _listed("forgeron.json")["place_name"] == place


def test_listing_ne_garde_jamais_les_droits(dialogues_dir: Path) -> None:
    """Une scène déjà lue pour un compte reste invisible à celui qui n'y a pas droit."""
    (dialogues_dir / "forgeron.json").write_text(json.dumps(SCENE_DOCUMENT), encoding="utf-8")
    client = TestClient(app)

    def listed_as(role: str) -> list[dict[str, Any]]:
        user = {"id": role, "username": role, "role": role, "is_active": True}
        app.dependency_overrides[get_current_user] = lambda: user
        try:
            return client.get("/api/v1/unity-dialogues").json()["dialogues"]
        finally:
            app.dependency_overrides.pop(get_current_user, None)

    assert [d["capabilities"]["can_edit"] for d in listed_as("admin")] == [True]
    assert listed_as("writer") == []
    assert [d["capabilities"]["can_edit"] for d in listed_as("guest")] == [False]
