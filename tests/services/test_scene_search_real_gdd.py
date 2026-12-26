"""Taille des deux PJ sous une recherche, sur le vrai GDD et sans modèle (story 15.4)."""
from __future__ import annotations

from typing import Dict

import pytest

from api.container import ServiceContainer
from models.context_selection import SelectedElement, SelectionJustification
from models.context_selection import GddSearch
from models.context_selection import ContextSelection
from services.scene_search_context import build_scene_context
from services.selected_context_service import _settle_excerpts

HEROES = ("Uresaïr", "L'Éthérée")


@pytest.mark.slow
def test_two_imposed_heroes_stay_under_the_selection_target() -> None:
    """Uresaïr et L'Éthérée imposées : moins de 15 000 tokens, loin des fiches entières."""
    container = ServiceContainer()
    builder = container.get_context_builder()
    group: Dict[str, SelectedElement] = {}
    for name in HEROES:
        fiche = builder.element_resolver.resolve_element_data("characters", name)
        if not fiche:
            pytest.skip(f"Fiche absente du GDD local : {name}")
        group[name] = SelectedElement(
            id=fiche["notion_page_id"], mode="excerpt",
            justification=SelectionJustification(reason="hint_explicit"),
        )
    _settle_excerpts({"characters": group}, builder, container.get_gdd_system_pages())

    def tokens(selection: ContextSelection) -> int:
        """Tokens du contexte d'une génération."""
        return build_scene_context(
            builder, selection, scene_instruction="", organization_mode="narrative", max_tokens=200000
        ).metadata.totalTokens

    scene = {"characters_full": list(HEROES)}
    whole = tokens(ContextSelection.model_validate(scene))
    searched = tokens(ContextSelection.model_validate(
        {**scene, "gdd_search": GddSearch(selected_elements={"characters": group}).model_dump()}
    ))
    print(f"entières {whole}, sous recherche {searched}")

    assert searched < 15000 < whole
