"""Comptes et extrait de l'Accueil des scènes (story 20.26 lot A).

Les attendus du corpus (``tests/fixtures/scene_list_aggregates.json``) sont aussi lus par
``frontend/src/__tests__/sceneListAggregates.mirror.test.ts`` : serveur et front comptent pareil.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from services.unity_dialogue_search_fields import (
    EXCERPT_MAX_CHARS,
    count_scene_aggregates,
    extract_excerpt,
    extract_scene_cast,
    extract_scene_entry_id,
    extract_scene_place,
)

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
INPUTS = FIXTURES / "unity_dialogues" / "inputs"
EXPECTED: dict[str, Any] = json.loads(
    (FIXTURES / "scene_list_aggregates.json").read_text(encoding="utf-8")
)


def _nodes(path: Path) -> list[Any]:
    """Nœuds d'une entrée du corpus (tableau nu ou document ``{nodes}``)."""
    raw = json.loads(path.read_text(encoding="utf-8-sig"))
    return raw if isinstance(raw, list) else raw["nodes"]


def test_chaque_entree_du_corpus_a_son_attendu() -> None:
    """Une entrée ajoutée au corpus sans attendu fait échouer le miroir."""
    inputs = sorted(path.name for path in INPUTS.glob("*.json"))
    assert inputs == sorted(key for key in EXPECTED if not key.startswith("_"))


@pytest.mark.parametrize("name", sorted(path.name for path in INPUTS.glob("*.json")))
def test_corpus_comptes_attendus(name: str) -> None:
    """Le serveur rend les comptes figés pour chaque entrée du corpus."""
    aggregates = count_scene_aggregates(_nodes(INPUTS / name))
    assert {
        "pending_count": aggregates.pending_count,
        "open_slot_count": aggregates.open_slot_count,
        "empty_choice_count": aggregates.empty_choice_count,
    } == EXPECTED[name]


def test_comptes_suivent_les_definitions_du_front() -> None:
    """À valider, suites (fin voulue exclue, issues de test) et réponses vides."""
    nodes: list[Any] = [
        {
            "id": "START",
            "status": "pending",
            "choices": [
                {"text": "  ", "targetNode": "A"},
                {"text": "Partir", "targetNode": "END", "intendedEnd": True},
                {"text": "Rester"},
                {"text": "Tenter", "test": "Force:10", "testSuccessNode": "A"},
                "pas une réponse",
            ],
        },
        {"id": "A", "status": "pending", "line": "Bien."},
        {"id": "B", "status": "accepted", "choices": [{"targetNode": "END"}]},
        {"status": "pending"},
        "pas un nœud",
    ]
    aggregates = count_scene_aggregates(nodes)
    assert aggregates.pending_count == 2
    assert aggregates.open_slot_count == 1 + 3 + 1
    assert aggregates.empty_choice_count == 2


def test_extrait_ouverture_puis_premier_noeud() -> None:
    """L'extrait vient de START, sinon du premier nœud ; vide → None."""
    assert extract_excerpt([{"id": "A", "line": "A"}, {"id": "START", "line": " Salut "}]) == "Salut"
    assert extract_excerpt([{"id": "A", "line": "Premier"}, {"id": "B", "line": "Second"}]) == "Premier"
    assert extract_excerpt([{"id": "START", "line": "   "}]) is None
    assert extract_excerpt([]) is None


def test_extrait_borne() -> None:
    """Au-delà de 280 caractères, coupe et « … »."""
    excerpt = extract_excerpt([{"id": "START", "line": "mot " * 200}])
    assert excerpt is not None
    assert len(excerpt) <= EXCERPT_MAX_CHARS
    assert excerpt.endswith("…")


def test_distribution_de_la_fiche() -> None:
    """PNJ puis PJ, noms vides ignorés ; sans fiche → None."""
    sheet = {
        "npcs": [{"entryId": "x", "name": "Grish T'vok"}, {"name": "  "}, "bruit"],
        "pc": {"entryId": None, "name": "Uresaïr"},
    }
    assert extract_scene_cast(sheet) == [
        {"name": "Grish T'vok", "role": "npc", "entry_id": "x"},
        {"name": "Uresaïr", "role": "pc", "entry_id": None},
    ]
    assert extract_scene_cast({"npcs": [], "pc": None}) == []
    assert extract_scene_cast(None) is None


def test_lieu_et_teinte_de_la_fiche() -> None:
    """Lieu, teinte telle qu'écrite et fiche du lieu (story 20.20) ; sans lieu, ni teinte ni fiche."""
    assert extract_scene_place({"place": {"entryId": "p", "name": " La Forge ", "tint": "braise"}}) == (
        "La Forge",
        "braise",
        "p",
    )
    # Teinte inconnue rendue telle quelle : le front retombe sur celle du nom.
    assert extract_scene_place({"place": {"name": "La Forge", "tint": "turquoise"}}) == (
        "La Forge",
        "turquoise",
        None,
    )
    assert extract_scene_place({"place": {"entryId": None, "name": "La Forge"}}) == ("La Forge", None, None)
    assert extract_scene_place({"place": {"entryId": " ", "name": "La Forge", "tint": 3}}) == ("La Forge", None, None)
    assert extract_scene_place({"place": {"entryId": "p", "name": "  ", "tint": "braise"}}) == (None, None, None)
    assert extract_scene_place({"place": None}) == (None, None, None)
    assert extract_scene_place(None) == (None, None, None)


def test_fiche_scene_liee() -> None:
    """Story 20.20 lot C : première fiche Scène liée qui a un id ; autres catégories ignorées."""
    sheet = {
        "linkedEntries": [
            {"category": "locations", "name": "La Forge", "entryId": "lieu"},
            {"category": "scenes", "name": "Sans id", "entryId": None},
            {"category": "scenes", "name": "Rencontre", "entryId": " s1 "},
            {"category": "scenes", "name": "Autre", "entryId": "s2"},
            "bruit",
        ]
    }
    assert extract_scene_entry_id(sheet) == "s1"
    assert extract_scene_entry_id({"linkedEntries": [{"category": "chapters", "name": "I", "entryId": "c"}]}) is None
    assert extract_scene_entry_id({"linkedEntries": "pas une liste"}) is None
    assert extract_scene_entry_id({}) is None
    assert extract_scene_entry_id(None) is None
