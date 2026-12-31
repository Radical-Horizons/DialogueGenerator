"""Sections choisies fiche par fiche (``section_filters``) dans le contexte structuré."""
from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional, Set
from unittest.mock import MagicMock

import pytest

from models.context_selection import (
    SelectionJustification,
    SectionFilters,
    SelectedElement,
    SelectedElements,
)
from core.context.context_builder import ContextBuilder
from services.context_field_manager import list_field_paths
from services.context_value_cleaner import clean_context_value
from services.gdd_sections_split import extract_gdd_field_value
from services.gdd_passage_selector import context_build_selection
from tests.fixtures.context_gdd import RESUME, build_context_gdd

REFERENCE_PATH = Path(__file__).parents[1] / "fixtures" / "context_reference.json"
"""Rendu du code d'avant ``section_filters`` (révision f9739638e), jamais régénéré avec le code testé,
sauf les libellés des sections, passés au titre Notion (2026-12-30)."""

CONFIGURED: Dict[str, List[str]] = {
    "characters": ["La Veilleuse", "Le Passeur"],
    "locations": ["Phare du Détroit"],
    "items": ["Lanterne de sel"],
    "species": ["Volutes"],
    "communities": ["Les Veilleurs"],
}
"""Les cinq types qui ont des règles statiques."""


def render(builder: ContextBuilder, selected: Dict[str, List[str]], mode: str, **options: Any) -> Dict[str, Any]:
    """Contexte structuré d'une sélection au même mode, sans sa date."""
    modes = {category: {name: mode for name in names} for category, names in selected.items()}
    structure = builder.build_context_json(selected, "", element_modes=modes, **options).model_dump()
    structure["metadata"].pop("generatedAt")
    return structure


def reference_renderings(builder: ContextBuilder) -> Dict[str, Any]:
    """Tous les rendus comparés à la référence."""
    rendered: Dict[str, Any] = {}
    for mode in ("full", "excerpt"):
        for organization in ("narrative", "default", "minimal"):
            rendered[f"{mode}/{organization}/first"] = render(
                builder, CONFIGURED, mode, organization_mode=organization
            )
    custom = {"character": ["Nom", "sections.histoire", "sections.registre_de_langage_du_personnage"]}
    for mode in ("full", "excerpt"):
        # Champs choisis à la main : leur variante précompilée est à part, l'option de dialogue s'y lit.
        rendered[f"{mode}/custom/no_dialogue_type"] = render(
            builder, CONFIGURED, mode, organization_mode="narrative", field_configs=custom, include_dialogue_type=False
        )
    return rendered


@pytest.fixture
def builder(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> ContextBuilder:
    """Vrai ``ContextBuilder`` sur le mini-GDD."""
    monkeypatch.setenv("GDD_DISK_CACHE", "false")
    return build_context_gdd(tmp_path / "gdd")


def test_without_filters_the_reference_output_is_unchanged(builder: ContextBuilder) -> None:
    """Cinq types, deux modes, trois organisations : le rendu d'avant, au champ près."""
    assert reference_renderings(builder) == json.loads(REFERENCE_PATH.read_text(encoding="utf-8"))


@pytest.mark.parametrize("organization", ["narrative", "default", "minimal"])
@pytest.mark.parametrize("mode", ["full", "excerpt"])
def test_cached_render_is_the_direct_one(
    builder: ContextBuilder, monkeypatch: pytest.MonkeyPatch, mode: str, organization: str
) -> None:
    """Relue du cache précompilé, une fiche garde tous ses champs, résumé compris (vécu le 2026-12-23)."""
    selected = {**CONFIGURED, "chapters": ["La nuit sans phare", "Retour au quai", "Marée basse"]}
    direct = render(builder, selected, mode, organization_mode=organization)
    rebuilt = MagicMock(side_effect=AssertionError("fiche rendue de nouveau au lieu d'être relue"))
    monkeypatch.setattr(builder.construction_service, "_build_context_item", rebuilt)

    assert render(builder, selected, mode, organization_mode=organization) == direct


def test_cached_render_does_not_bring_back_the_dialogue_type(builder: ContextBuilder) -> None:
    """Une fiche en cache a été compilée avec le type de dialogue : elle ne sert pas quand il est coupé."""
    without = render(builder, CONFIGURED, "excerpt", include_dialogue_type=False)
    render(builder, CONFIGURED, "excerpt")

    assert render(builder, CONFIGURED, "excerpt", include_dialogue_type=False) == without
    assert STYLE not in shown(builder, without, "characters", HEROINE)


HEROINE, SECOND = CONFIGURED["characters"]
SUMMARY = f"sections.{RESUME}"
STORY = "sections.histoire"
SECRETS = "sections.secrets"
STYLE = "sections.registre_de_langage_du_personnage"
EXCERPT = {"Nom", "values.Occupation", "values.Espèce", SUMMARY, STYLE}
"""Extrait standard de l'héroïne."""
WHOLE = {"Nom", "values.Alias", "values.Occupation", "values.Espèce", SUMMARY, "sections.contexte", STORY, STYLE, SECRETS}
"""Sa fiche entière : ni ``Slug`` (propriété de production) ni ``vignette`` (une image seule)."""


def shown(builder: ContextBuilder, structure: Dict[str, Any], category: str, name: str) -> Set[str]:
    """Champs d'une fiche dont le texte entier est dans le contexte rendu ; vide si la fiche est absente."""
    record = next(r for r in getattr(builder, category) if r["Nom"] == name)
    index = builder.construction_service.relation_index
    texts: List[str] = [
        str(value)
        for section in structure["sections"]
        for group in section["categories"] or []
        for item in group["items"]
        if item["name"] == name
        for part in item["sections"]
        for value in (part["raw_content"] or {}).values()
    ]
    paths = set()
    for path in list_field_paths(record):
        value = clean_context_value(extract_gdd_field_value(record, path), index)
        if value is not None and any(str(value) in text for text in texts):
            paths.add(path)
    return paths


def shown_with(
    builder: ContextBuilder,
    mode: str,
    filters: Optional[SectionFilters],
    category: str = "characters",
    name: str = HEROINE,
    **options: Any,
) -> Set[str]:
    """Champs rendus d'une fiche avec ces filtres, en organisation narrative sauf indication."""
    options.setdefault("organization_mode", "narrative")
    structure = render(builder, {category: [name]}, mode, section_filters={category: {name: filters}}, **options)
    return shown(builder, structure, category, name)


@pytest.mark.parametrize(
    ("mode", "include", "exclude", "expected"),
    [
        pytest.param("excerpt", [], [], EXCERPT, id="excerpt sans filtre"),
        pytest.param("full", [], [], WHOLE, id="full sans filtre"),
        pytest.param("excerpt", [STORY], [], {"Nom", STORY}, id="include en excerpt"),
        pytest.param("full", [STORY], [], {"Nom", STORY}, id="include en full"),
        pytest.param("excerpt", [], [SUMMARY], EXCERPT - {SUMMARY}, id="exclude seul en excerpt"),
        pytest.param("full", [], [SUMMARY], WHOLE - {SUMMARY}, id="exclude seul en full"),
        pytest.param("full", [STORY, SECRETS], [SECRETS], {"Nom", STORY}, id="exclude l'emporte"),
        pytest.param("full", [STORY], ["Nom"], {"Nom", STORY}, id="Nom exclu mais gardé"),
        pytest.param("excerpt", ["Nom"], [], {"Nom"}, id="Nom seul demandé"),
        pytest.param("full", ["values.Slug", STORY], [], {"Nom", STORY}, id="propriété de production écartée"),
        pytest.param("full", ["sections"], [SECRETS], {"Nom", SUMMARY, "sections.contexte", STORY, STYLE}, id="groupe"),
        pytest.param("excerpt", ["sections._general.histoire"], [], {"Nom", STORY}, id="chemin du sélecteur de champs"),
    ],
)
def test_filters_choose_the_rendered_fields(
    builder: ContextBuilder, mode: str, include: List[str], exclude: List[str], expected: Set[str]
) -> None:
    """Le mode donne les champs, ``include`` les remplace, ``exclude`` en retire, ``Nom`` reste."""
    assert shown_with(builder, mode, SectionFilters(include=include, exclude=exclude)) == expected


@pytest.mark.parametrize("organization", ["narrative", "default", "minimal"])
@pytest.mark.parametrize(
    ("include", "expected"),
    [
        pytest.param([STORY, SECRETS], {"Nom", STORY, SECRETS}, id="sections"),
        pytest.param(["sections._general.histoire"], {"Nom", STORY}, id="chemin du sélecteur de champs"),
        pytest.param(["values", "sections"], WHOLE, id="toute la fiche"),
    ],
)
def test_included_sections_survive_every_organization(
    builder: ContextBuilder, organization: str, include: List[str], expected: Set[str]
) -> None:
    """Une section choisie n'est pas retirée par une organisation qui ne la juge pas essentielle."""
    assert shown_with(builder, "full", SectionFilters(include=include), organization_mode=organization) == expected


@pytest.mark.parametrize(
    "stale", [["sections.disparue"], ["sections.vignette"], ["values.Slug"], ["Nom", "sections.disparue"]]
)
@pytest.mark.parametrize(("mode", "usual"), [("excerpt", EXCERPT), ("full", WHOLE)])
def test_stale_filter_falls_back_to_the_mode_with_a_warning(
    builder: ContextBuilder, caplog: pytest.LogCaptureFixture, mode: str, usual: Set[str], stale: List[str]
) -> None:
    """Aucun champ demandé n'a de texte : champs du mode moins ``exclude``, et un avertissement."""
    with caplog.at_level(logging.WARNING, logger="services.context_field_manager"):
        fields = shown_with(builder, mode, SectionFilters(include=stale, exclude=[SUMMARY]))
    assert fields == usual - {SUMMARY}
    assert any("périmé" in record.message for record in caplog.records)


@pytest.mark.parametrize("mode", ["full", "excerpt"])
def test_include_cancelled_by_exclude_leaves_the_name_alone(
    builder: ContextBuilder, caplog: pytest.LogCaptureFixture, mode: str
) -> None:
    """Un filtre qui s'annule lui-même n'est pas périmé : ``Nom`` seul, sans avertissement."""
    with caplog.at_level(logging.WARNING, logger="services.context_field_manager"):
        assert shown_with(builder, mode, SectionFilters(include=[STORY], exclude=[STORY])) == {"Nom"}
    assert not any("périmé" in record.message for record in caplog.records)


def test_exclude_does_not_widen_custom_fields_left_empty(builder: ContextBuilder) -> None:
    """Champs choisis à la main, aucun rempli sur la fiche : ``exclude`` seul ne rend pas la fiche entière."""
    custom = {"character": ["sections.disparue"]}
    filters = SectionFilters(exclude=[SECRETS])
    assert shown_with(builder, "full", filters, field_configs=custom) == {"Nom"}
    manager = builder.construction_service._get_field_manager()
    record = next(r for r in builder.characters if r["Nom"] == HEROINE)
    assert manager.resolve_fields_for_element("character", record, "full", custom["character"]) is None


def test_conditional_field_needs_its_option(builder: ContextBuilder) -> None:
    """Un champ d'``include_dialogue_type`` demandé ne sort que si l'option est active."""
    filters = SectionFilters(include=[STORY, STYLE])
    assert shown_with(builder, "full", filters) == {"Nom", STORY, STYLE}
    assert shown_with(builder, "full", filters, include_dialogue_type=False) == {"Nom", STORY}
    alone = SectionFilters(include=[STYLE])
    assert shown_with(builder, "full", alone, include_dialogue_type=False) == {"Nom"}


@pytest.mark.parametrize(
    ("name", "mode", "filters", "expected"),
    [
        ("La nuit sans phare", "excerpt", None, {"Nom", SUMMARY}),
        ("La nuit sans phare", "full", None, {"Nom", "values.Thème", SUMMARY, "sections.enjeux", "sections.deroule"}),
        ("La nuit sans phare", "excerpt", SectionFilters(include=["sections.enjeux"]), {"Nom", "sections.enjeux"}),
        ("La nuit sans phare", "full", SectionFilters(include=["sections.enjeux"]), {"Nom", "sections.enjeux"}),
        ("Retour au quai", "excerpt", None, {"Nom", "sections.enjeux", "sections.deroule"}),
        ("Retour au quai", "excerpt", SectionFilters(exclude=["sections.deroule"]), {"Nom", "sections.enjeux"}),
        ("Marée basse", "excerpt", None, {"Nom", "sections.enjeux"}),
    ],
)
def test_type_without_static_rules(
    builder: ContextBuilder, name: str, mode: str, filters: Optional[SectionFilters], expected: Set[str]
) -> None:
    """Un chapitre a un extrait (``Nom`` et résumé, sinon la fiche entière) et ses filtres s'appliquent."""
    assert shown_with(builder, mode, filters, "chapters", name) == expected


def test_each_element_gets_only_its_own_filter(builder: ContextBuilder) -> None:
    """Deux personnages, deux filtres ; un troisième type n'en a pas."""
    selected = {"characters": [HEROINE, SECOND], "species": ["Volutes"]}
    filters = {
        "characters": {
            HEROINE: SectionFilters(include=[STORY]),
            SECOND: SectionFilters(include=[SECRETS]),
        }
    }
    structure = render(builder, selected, "full", organization_mode="narrative", section_filters=filters)
    assert shown(builder, structure, "characters", HEROINE) == {"Nom", STORY}
    assert shown(builder, structure, "characters", SECOND) == {"Nom", SECRETS}
    assert "sections.rites" in shown(builder, structure, "species", "Volutes")


def test_filter_is_found_by_the_canonical_name(builder: ContextBuilder) -> None:
    """Fiche demandée sous une autre casse, filtre posé sous son vrai nom."""
    structure = render(
        builder,
        {"characters": [HEROINE.lower()]},
        "full",
        section_filters={"characters": {HEROINE: SectionFilters(include=[STORY])}},
    )
    assert shown(builder, structure, "characters", HEROINE) == {"Nom", STORY}


@pytest.mark.parametrize("mode", ["full", "excerpt"])
def test_filtered_element_ignores_the_precompiled_cache(
    builder: ContextBuilder, monkeypatch: pytest.MonkeyPatch, mode: str
) -> None:
    """Fiche filtrée : cache ni lu ni écrit ; la fiche voisine, elle, y passe."""
    load, persist = MagicMock(return_value=None), MagicMock()
    monkeypatch.setattr("services.gdd_context_precompile.try_load_cached_context_item", load)
    monkeypatch.setattr("services.gdd_context_precompile.persist_context_item_variant", persist)
    filters = {"characters": {HEROINE: SectionFilters(exclude=[SECRETS])}}

    render(builder, {"characters": [HEROINE, SECOND]}, mode, section_filters=filters)

    for spy in (load, persist):
        assert spy.call_count == 1
        assert SECOND in str(spy.call_args) and HEROINE not in str(spy.call_args)


@pytest.mark.parametrize("mode", ["full", "excerpt"])
def test_filtered_render_leaves_the_next_unfiltered_one_intact(builder: ContextBuilder, mode: str) -> None:
    """Un filtre, même sans effet, ne change pas ce que la même fiche rend ensuite sans filtre."""
    reference = json.loads(REFERENCE_PATH.read_text(encoding="utf-8"))
    for filters in (
        SectionFilters(exclude=["sections.disparue"]),
        SectionFilters(include=["Nom", "values", "sections"]),
        SectionFilters(include=[STORY]),
    ):
        shown_with(builder, mode, filters)
        shown_with(builder, mode, filters, "locations", "Phare du Détroit")
    assert render(builder, CONFIGURED, mode, organization_mode="narrative") == reference[f"{mode}/narrative/first"]


def test_converted_selection_renders_each_element_with_its_mode_and_filters(builder: ContextBuilder) -> None:
    """Sélection du modèle → contexte : modes et filtres par fiche, pages système laissées de côté."""

    def chosen(mode: str, filters: Optional[SectionFilters] = None) -> SelectedElement:
        """Une fiche retenue ; seuls son mode et ses filtres comptent ici."""
        return SelectedElement(
            id="fiche", mode=mode, section_filters=filters, justification=SelectionJustification(reason="deduction")
        )

    selection: SelectedElements = {
        "characters": {
            HEROINE: chosen("full", SectionFilters(include=[STORY])),
            SECOND: chosen("excerpt", SectionFilters(exclude=[SUMMARY])),
        },
        "chapters": {"La nuit sans phare": chosen("excerpt")},
        "flags": {"PHARE_ETEINT": chosen("full")},
    }

    arguments = context_build_selection(selection)
    structure = builder.build_context_json(
        scene_instruction="", organization_mode="narrative", **arguments
    ).model_dump()

    assert arguments["selected_elements"] == {
        "characters": [HEROINE, SECOND],
        "chapters": ["La nuit sans phare"],
    }
    assert shown(builder, structure, "characters", HEROINE) == {"Nom", STORY}
    assert shown(builder, structure, "characters", SECOND) == {"Nom", "values.Occupation"}
    assert shown(builder, structure, "chapters", "La nuit sans phare") == {"Nom", SUMMARY}
