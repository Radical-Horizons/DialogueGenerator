"""Scène qui porte une recherche dans le GDD : mini-GDD, sélection et recherche (story 15.4)."""
from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence

from core.context.context_builder import ContextBuilder
from tests.fixtures.mini_gdd import AMBRE, BRUME, CORAIL_ESPECE, GUILDE, PORT, REPUTATION, fiche, flag_id
from tests.fixtures.scripted_selection import build_selection_gdd

URESAIR = "20000000-0000-4000-8000-000000000021"
COTE = "10000000-0000-4000-8000-000000000021"

ARCHIVES = {"Archives du Phare": "40000000-0000-4000-8000-000000000021",
            "Archives du Puits": "40000000-0000-4000-8000-000000000022"}
"""Deux communautés de plus de 10 000 tokens chacune, pour un budget serré."""

USUAL = ["Nom", "values.Occupation"]
"""Extrait habituel d'un personnage dans le mini-GDD."""


def build_scene_gdd(root: Path, characters: Sequence[Dict[str, Any]] = ()) -> ContextBuilder:
    """Mini-GDD avec un PJ et une région qui contient Port-Gris, plus ces personnages."""
    builder, pages = build_selection_gdd(root, {
        "personnages": [
            fiche("Uresaïr", URESAIR, {"Occupation": "Errant"}, {"biographie": "Uresaïr marche seul."}), *characters,
        ],
        "lieux": [fiche("Côte des Brisants", COTE, {"Type": "Région", "Contient": PORT}, {
            "ambiance": "Une côte battue par le vent.", "histoire": "Trois naufrages par lune.",
        })],
        "communautes": [
            fiche(name, page_id, {}, {"registre": "Le gardien note chaque navire et chaque dette. " * 1200})
            for name, page_id in ARCHIVES.items()
        ],
    })
    builder.system_pages = pages
    return builder


def chosen(
    page_id: str, mode: str = "excerpt", include: Optional[List[str]] = None, reason: str = "deduction"
) -> Dict[str, Any]:
    """Une fiche de la recherche, telle que le front la renvoie."""
    return {
        "id": page_id,
        "mode": mode,
        "section_filters": {"include": include} if include else None,
        "justification": {"reason": reason, "proof": "passage"},
    }


def scene_search() -> Dict[str, Any]:
    """Ambre (PNJ) et Uresaïr (PJ) imposés, Guilde, espèce, région et deux pages système choisies."""
    return {"selected_elements": {
        "characters": {
            "Ambre du Quai": chosen(AMBRE, include=[*USUAL, "sections.biographie"], reason="hint_explicit"),
            "Uresaïr": chosen(URESAIR, include=USUAL, reason="hint_explicit"),
        },
        "communities": {"Guilde des Prêteurs": chosen(GUILDE, include=["Nom", "sections.but"])},
        "species": {"Corail": chosen(CORAIL_ESPECE, include=["Nom", "sections.physiologie"])},
        "flags": {"Flag_003": chosen(flag_id(3), "full", reason="system_rule")},
        "game_systems": {"Réputation": chosen(REPUTATION, "full", reason="system_rule")},
    }}


def scene_selections(search: Optional[Dict[str, Any]] = None, **lists: List[str]) -> Dict[str, Any]:
    """``context_selections`` de ``buildSceneGeneration`` pour Ambre et Uresaïr au Port-Gris."""
    selections: Dict[str, Any] = {
        "characters_full": ["Ambre du Quai"],
        "characters_excerpt": ["Uresaïr"],
        "locations_full": ["Port-Gris"],
        "scene_protagonists": {"personnage_a": "Uresaïr", "personnage_b": "Ambre du Quai"},
        "scene_location": {"lieu": "Port-Gris"},
        **lists,
    }
    return selections if search is None else {**selections, "gdd_search": search}


__all__ = ["AMBRE", "ARCHIVES", "BRUME", "COTE", "URESAIR", "USUAL", "build_scene_gdd", "chosen", "scene_search", "scene_selections"]
