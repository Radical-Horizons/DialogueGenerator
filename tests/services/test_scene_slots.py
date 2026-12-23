"""Emplacements de la scène, portées et exclusions du lot (story 20.12 lot A).

Les attendus du corpus (``tests/fixtures/scene_slot_scopes.json``) sont aussi relus par
``frontend/src/__tests__/sceneSlots.mirror.test.ts`` : l'énumérateur reste aligné sur
``listOpenSlots`` / ``scriptCounters`` / ``shortestScriptPaths`` du front.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List

import pytest

from services.scene_slots import (
    SlotFilters,
    enumerate_scene_slots,
    parent_levels,
    scope_counts,
    select_scene_slots,
    slot_key,
)
from services.unity_dialogue_search_fields import count_scene_aggregates

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"
INPUTS = FIXTURES / "unity_dialogues" / "inputs"
EXPECTED: Dict[str, Any] = json.loads(
    (FIXTURES / "scene_slot_scopes.json").read_text(encoding="utf-8")
)
AGGREGATES: Dict[str, Any] = json.loads(
    (FIXTURES / "scene_list_aggregates.json").read_text(encoding="utf-8")
)
CORPUS = sorted(path.name for path in INPUTS.glob("*.json"))


def _nodes(name: str) -> List[Any]:
    """Nœuds d'une entrée du corpus (tableau nu ou document ``{nodes}``)."""
    raw = json.loads((INPUTS / name).read_text(encoding="utf-8-sig"))
    return raw if isinstance(raw, list) else raw["nodes"]


def _tested(written: Dict[str, str] | None = None, text: str = "Tenter") -> Dict[str, Any]:
    """Réponse à test, issues écrites données par champ."""
    return {"text": text, "test": "Force:10", **(written or {})}


def test_chaque_entree_du_corpus_a_son_attendu() -> None:
    """Une entrée ajoutée au corpus sans attendu fait échouer le miroir."""
    assert CORPUS == sorted(key for key in EXPECTED if not key.startswith("_"))


@pytest.mark.parametrize("name", CORPUS)
def test_corpus_comptes_attendus(name: str) -> None:
    """Brut, atteignables, vides, jamais atteintes, chevauchement, par niveau."""
    assert scope_counts(enumerate_scene_slots(_nodes(name))) == EXPECTED[name]


@pytest.mark.parametrize("name", CORPUS)
def test_brut_egal_au_compte_du_listing(name: str) -> None:
    """Le brut de la scène est ``open_slot_count`` du listing (209 pour le forgeron)."""
    slots = enumerate_scene_slots(_nodes(name))
    assert len(slots) == AGGREGATES[name]["open_slot_count"]


def test_suite_directe_fin_voulue_et_cible_absente() -> None:
    """Attendus écrits à la main, partagés avec le miroir front."""
    case = json.loads((FIXTURES / "scene_slot_cases.json").read_text(encoding="utf-8"))
    assert scope_counts(enumerate_scene_slots(case["nodes"])) == case["expected"]
    assert count_scene_aggregates(case["nodes"]).open_slot_count == case["script_counter"]


def test_forgeron_defaut_du_board() -> None:
    """Scène, deux exclusions : brut 209, retraits seuls, ensemble et retenus cohérents."""
    slots = enumerate_scene_slots(_nodes("forgeron-itinerant.json"))
    counts = EXPECTED["forgeron-itinerant.json"]
    selection = select_scene_slots(slots, "scene", SlotFilters())

    assert selection.raw_count == AGGREGATES["forgeron-itinerant.json"]["open_slot_count"]
    assert selection.removed_empty == counts["empty"]
    assert selection.removed_unreached == counts["unreached"]
    assert selection.removed_both == counts["empty"] + counts["unreached"] - counts["overlap"]
    assert len(selection.slots) == selection.raw_count - selection.removed_both
    assert selection.removed_depth == 0
    assert all(s.level is not None and not s.empty_response for s in selection.slots)


def test_profondeur_zero_ne_garde_que_l_ouverture() -> None:
    """``max_depth=0`` sur la scène : seuls les emplacements de START."""
    slots = enumerate_scene_slots(_nodes("forgeron-itinerant.json"))
    selection = select_scene_slots(
        slots, "scene", SlotFilters(skip_empty_responses=False, max_depth=0)
    )
    assert selection.slots
    assert {s.parent_node_id for s in selection.slots} == {"START"}
    assert selection.removed_depth == len(slots) - selection.removed_unreached - len(selection.slots)


def test_profondeur_retire_les_jamais_atteintes_meme_sans_le_filtre() -> None:
    """Une réplique jamais atteinte n'a pas de niveau : la profondeur la retire."""
    nodes = [
        {"id": "START", "choices": [{"text": "A"}]},
        {"id": "orphan", "choices": [{"text": "B"}]},
    ]
    selection = select_scene_slots(
        enumerate_scene_slots(nodes), "scene", SlotFilters(skip_unreached=False, max_depth=2)
    )
    assert [s.parent_node_id for s in selection.slots] == ["START"]
    assert selection.removed_depth == 1


def test_portee_reponse_testee_une_issue_par_emplacement_vide() -> None:
    """Réponse à 4 issues dont une écrite : 3 emplacements, un par issue vide."""
    nodes = [
        {"id": "START", "choices": [{"text": "Bonjour", "targetNode": "A"}, _tested({"testSuccessNode": "A"})]},
        {"id": "A", "line": "Suite"},
    ]
    slots = enumerate_scene_slots(nodes)
    selection = select_scene_slots(
        slots, "choice", SlotFilters(), parent_node_id="START", choice_index=1
    )
    assert [s.key for s in selection.slots] == ["START|1|0", "START|1|1", "START|1|3"]
    assert [s.outcome for s in selection.slots] == ["critical-failure", "failure", "critical-success"]

    closed = select_scene_slots(slots, "choice", SlotFilters(), parent_node_id="START", choice_index=0)
    assert closed.slots == [] and closed.raw_count == 0


def test_portees_reponse_replique_niveau() -> None:
    """``node`` = toutes les réponses du parent ; ``level`` = parents de niveau 1 seulement."""
    nodes = [
        {"id": "START", "choices": [{"text": "a", "targetNode": "A"}, {"text": "b"}]},
        {"id": "A", "choices": [{"text": "c", "targetNode": "B"}, {"text": "d"}]},
        {"id": "B", "choices": [{"text": "e"}]},
    ]
    slots = enumerate_scene_slots(nodes)
    assert [s.key for s in slots] == ["START|1|-", "A|1|-", "B|0|-"]
    assert [s.level for s in slots] == [0, 1, 2]
    node = select_scene_slots(slots, "node", SlotFilters(), parent_node_id="A")
    assert [s.key for s in node.slots] == ["A|1|-"]
    level = select_scene_slots(slots, "level", SlotFilters())
    assert [s.key for s in level.slots] == ["A|1|-"]


def test_regles_d_ouverture() -> None:
    """END et vide ouverts, fin voulue exclue, cible absente ouverte (comme ``listOpenSlots``)."""
    nodes = [
        {
            "id": "START",
            "choices": [
                {"text": "fin", "targetNode": "END"},
                {"text": "fin voulue", "intendedEnd": True},
                {"text": "fantôme", "targetNode": "nulle-part"},
                {"text": "écrit", "targetNode": "A"},
                "pas une réponse",
                {"text": "", "targetNode": None},
            ],
        },
        {"id": "A", "line": "x"},
    ]
    slots = enumerate_scene_slots(nodes)
    assert [s.key for s in slots] == ["START|0|-", "START|2|-", "START|5|-"]
    assert [s.empty_response for s in slots] == [False, False, True]
    assert slot_key("START", 5, None) == "START|5|-"


def test_niveau_suit_next_node_sans_etape() -> None:
    """Une réplique sans réponses mène à son ``nextNode`` au même niveau."""
    nodes = [
        {"id": "START", "choices": [{"text": "a", "targetNode": "A"}]},
        {"id": "A", "nextNode": "B"},
        {"id": "B", "choices": [{"text": "b"}]},
    ]
    assert parent_levels(nodes) == {"START": 0, "A": 1, "B": 1}


def test_sans_start_le_premier_noeud_ouvre() -> None:
    """Sans ``START``, l'ouverture est le premier nœud lu."""
    nodes = [{"id": "X", "choices": [{"text": "a"}]}, {"id": "Y", "choices": [{"text": "b"}]}]
    slots = enumerate_scene_slots(nodes)
    assert [(s.parent_node_id, s.level) for s in slots] == [("X", 0), ("Y", None)]
