"""Tests résolution noms canoniques et lieu parent."""
from __future__ import annotations

from pathlib import Path
from typing import Dict, List, Optional
from unittest.mock import MagicMock

import pytest

from constants import PlayableCharacters
from models.context_selection import ContextSelection
from services.scene_dramatis import (
    enrich_context_selections_for_scene,
    infer_parent_location_for_scene,
    resolve_canonical_name_from_catalog,
    resolve_scene_dramatis,
    SceneDramatis,
)
from tests.fixtures.mini_gdd import PORT
from tests.fixtures.scene_search import build_scene_gdd


def test_resolve_canonical_name_accent_insensitive() -> None:
    """Uresair sans accent résout vers Uresaïr."""
    catalog = [PlayableCharacters.URESAIR, "Voknir Esh'Maradel"]
    assert resolve_canonical_name_from_catalog("Uresair", catalog) == PlayableCharacters.URESAIR


def test_resolve_scene_dramatis_canonicalizes_player() -> None:
    """resolve_scene_dramatis normalise le PJ vers le nom GDD."""
    catalog = [PlayableCharacters.URESAIR, "Voknir Esh'Maradel"]
    dramatis = resolve_scene_dramatis(
        player_character_id="Uresair",
        npc_speaker_id="Voknir Esh'Maradel",
        character_catalog=catalog,
    )
    assert dramatis.player_character_id == PlayableCharacters.URESAIR


def test_enrich_infers_parent_location_from_npc_context() -> None:
    """Sous-lieu seul → lieu parent déduit de la fiche PNJ."""
    cb = MagicMock()
    cb.get_locations_names.return_value = ["Plis d'ossements", "Merid"]
    cb.get_character_details_by_name.return_value = {
        "sections": {
            "contexte": "Voknir vit en exil dans les Plis d'ossements.",
        }
    }
    context = ContextSelection(
        characters_full=["Uresaïr", "Voknir Esh'Maradel"],
        scene_location={"sous_lieu": "Atelier de Voknir"},
    )
    dramatis = SceneDramatis(
        player_character_id=PlayableCharacters.URESAIR,
        npc_speaker_id="Voknir Esh'Maradel",
    )
    enriched = enrich_context_selections_for_scene(
        context,
        dramatis,
        context_builder=cb,
    )
    assert enriched.scene_location is not None
    assert enriched.scene_location.get("lieu") == "Plis d'ossements"
    assert "Plis d'ossements" in (enriched.locations_full or [])


def test_infer_parent_location_matches_substring_in_npc_haystack() -> None:
    """infer_parent_location_for_scene lit contexte / rencontre_initiale."""
    cb = MagicMock()
    cb.get_locations_names.return_value = ["Plis d'ossements"]
    cb.get_character_details_by_name.return_value = {
        "sections": {"rencontre_initiale": "habitat dans les Plis d'ossements"}
    }
    loc = infer_parent_location_for_scene("Atelier", "Voknir Esh'Maradel", cb)
    assert loc == "Plis d'ossements"


@pytest.mark.parametrize(
    ("scene_location", "placed", "full"),
    [
        ({"lieu": "PÔRT-GRIS"}, {"lieu": "Port-Gris"}, ["Port-Gris"]),
        ({"lieu": PORT}, {"lieu": "Port-Gris"}, ["Port-Gris"]),
        (
            {"lieu": "Côte des Brisants", "sous_lieu": "Port-Gris"},
            {"lieu": "Côte des Brisants", "sous_lieu": "Port-Gris"},
            ["Port-Gris"],
        ),
        (
            {"lieu": "Port-Gris", "sous_lieu": "Le grenier"},
            {"lieu": "Port-Gris", "sous_lieu": "Le grenier"},
            ["Port-Gris"],
        ),
        ({"sous_lieu": "port-gris"}, {"lieu": "Port-Gris", "sous_lieu": "Port-Gris"}, ["Port-Gris"]),
        ({"lieu": "Hors du GDD"}, {"lieu": "Hors du GDD"}, ["Hors du GDD"]),
        ({"sous_lieu": "Hors du GDD"}, {"sous_lieu": "Hors du GDD"}, []),
    ],
    ids=["accents-et-casse", "id-notion", "region-en-extrait", "sous-lieu-libre", "sous-lieu-seul", "lieu-libre", "sous-lieu-seul-libre"],
)
def test_scene_place_brings_its_fiches(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    scene_location: Dict[str, str],
    placed: Dict[str, str],
    full: List[str],
) -> None:
    """Le lieu prend son nom du GDD et sa fiche complète, sauf si l'auteur l'a déjà en extrait."""
    monkeypatch.setenv("GDD_DISK_CACHE", "false")

    enriched = enrich_context_selections_for_scene(
        {"scene_location": scene_location, "locations_excerpt": ["Côte des Brisants"]},
        SceneDramatis(player_character_id="Uresaïr", npc_speaker_id="Ambre du Quai"),
        context_builder=build_scene_gdd(tmp_path / "gdd"),
    )

    assert enriched.scene_location == placed
    assert enriched.locations_full == full
    assert enriched.locations_excerpt == ["Côte des Brisants"]


@pytest.mark.parametrize("scene_location", [{"lieu": "PÔRT-GRIS"}, {"lieu": "Côte des Brisants", "sous_lieu": "pôrt-gris"}])
def test_place_already_excerpted_is_not_sent_whole(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, scene_location: Dict[str, str]
) -> None:
    """Une fiche de lieu choisie en extrait le reste, même si la scène l'écrit avec d'autres accents."""
    monkeypatch.setenv("GDD_DISK_CACHE", "false")

    enriched = enrich_context_selections_for_scene(
        {"scene_location": scene_location, "locations_excerpt": ["Port-gris", "Cote des Brisants"]},
        SceneDramatis(player_character_id="Uresaïr", npc_speaker_id="Ambre du Quai"),
        context_builder=build_scene_gdd(tmp_path / "gdd"),
    )

    assert enriched.locations_full == []


@pytest.mark.parametrize(
    ("sous_lieu", "full"), [("Le grenier", ["Le grenier"]), (None, ["Port-Gris"])], ids=["sous-lieu", "lieu"]
)
def test_without_gdd_only_the_closest_place_is_added(sous_lieu: Optional[str], full: List[str]) -> None:
    """Graphe : le lieu arrive déjà rangé, seul le plus précis des deux part en entier."""
    enriched = enrich_context_selections_for_scene(
        {"scene_location": {"lieu": "Port-Gris", "sous_lieu": sous_lieu}},
        SceneDramatis(player_character_id="Uresaïr", npc_speaker_id="PNJ"),
    )

    assert enriched.locations_full == full
    assert enriched.scene_location == {"lieu": "Port-Gris", "sous_lieu": sous_lieu}
    assert (enriched.characters_full, enriched.characters_excerpt) == ([], ["Uresaïr"])


def test_enrichment_leaves_the_request_untouched() -> None:
    """La sélection reçue sert encore à l'empreinte et à la provenance : elle ne change pas."""
    selection = ContextSelection(locations_full=["Port-Gris"], scene_location={"lieu": "Le grenier"})
    before = selection.model_dump()

    enrich_context_selections_for_scene(
        selection, SceneDramatis(player_character_id="Uresaïr", npc_speaker_id="Ambre du Quai")
    )

    assert selection.model_dump() == before
