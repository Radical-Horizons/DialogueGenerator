"""Sélection puis rendu du contexte : extraits complétés, homonymes, pages système, compte exact."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List, Tuple

import pytest

from api.schemas.context import SelectContextRequest, SelectContextResponse
from core.context.context_builder import ContextBuilder
from core.llm.tool_calling import ToolTurn
from models.prompt_structure import PromptStructure
from services import gdd_tools_provider
from services.context_truncator import get_shared_truncator
from services.gdd_system_pages import GddSystemPagesReader
from services.gdd_tools_provider import GDDToolsProvider, ToolInputError
from services.rlm_context_selector import RLMContextSelector
from services.selected_context_service import render_selected_elements, select_and_render_context
from tests.fixtures.mini_gdd import AMBRE, BRUME, CORAIL_ESPECE, PORT, REPUTATION, flag_id
from tests.fixtures.scripted_selection import (
    HOMONYMS,
    SUMMARIZED_SYSTEM,
    ScriptedClient,
    Step,
    build_selection_gdd,
    element,
    submit,
)

Gdd = Tuple[ContextBuilder, GddSystemPagesReader]


@pytest.fixture
def gdd(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Gdd:
    """Vrai ``ContextBuilder`` et pages système du mini-GDD."""
    monkeypatch.setenv("GDD_DISK_CACHE", "false")
    return build_selection_gdd(tmp_path / "gdd")


async def ask(gdd: Gdd, *steps: Step, **request: Any) -> SelectContextResponse:
    """Une sélection complète avec un modèle joué."""
    builder, pages = gdd
    assert builder._element_repository is not None
    selector = RLMContextSelector(builder._element_repository, ScriptedClient(steps), pages)
    body = SelectContextRequest(user_instructions="Une scène", **request)
    return await select_and_render_context(body, selector, builder, pages)


def items(context: Dict[str, Any], category: str) -> List[Dict[str, Any]]:
    """Fiches rendues d'une catégorie."""
    return [
        item
        for section in context["sections"]
        for group in section["categories"] or []
        if group["type"] == category
        for item in group["items"]
    ]


def text_of(item: Dict[str, Any]) -> str:
    """Tout le texte d'une fiche rendue."""
    return json.dumps(item["sections"], ensure_ascii=False)


async def test_imposed_excerpt_keeps_its_usual_fields_and_gains_the_chosen_sections(gdd: Gdd) -> None:
    """Champs habituels toujours là, même retirés par le modèle ; section choisie en plus."""
    chosen = element(
        AMBRE, mode="full", include_sections=["sections.biographie"], exclude_sections=["values.Occupation"]
    )

    response = await ask(gdd, submit(chosen), hints={"characters": ["Ambre du Quai"]})

    ambre = response.selected_elements["characters"]["Ambre du Quai"]
    assert ambre.mode == "excerpt" and ambre.section_filters is not None
    assert {"Nom", "values.Occupation", "sections.biographie"} <= set(ambre.section_filters.include)
    assert ambre.section_filters.exclude == []
    rendered = text_of(items(response.context, "characters")[0])
    assert "Passeuse de contrebande" in rendered and "a grandi sur les quais" in rendered
    assert "sel noir" not in rendered


async def test_imposed_excerpt_without_extra_section_is_the_usual_excerpt(gdd: Gdd) -> None:
    """Le modèle n'ajoute rien, ou seulement des champs déjà là : les champs habituels, rendus comme eux."""
    builder, _ = gdd
    usual = builder.build_context_json(
        {"characters": ["Ambre du Quai"]}, "", organization_mode="narrative",
        element_modes={"characters": {"Ambre du Quai": "excerpt"}},
    ).model_dump()
    for proposal in ([], ["values.Occupation"]):
        response = await ask(
            gdd, submit(element(AMBRE, include_sections=proposal)), hints={"characters": ["Ambre du Quai"]}
        )
        filters = response.selected_elements["characters"]["Ambre du Quai"].section_filters
        assert filters is not None and set(filters.include) == {"Nom", "values.Occupation"}
        rendered = text_of(items(response.context, "characters")[0])
        assert rendered == text_of(items(usual, "characters")[0]) and "a grandi" not in rendered


async def test_imposed_full_is_rendered_whole(gdd: Gdd) -> None:
    """``hints_mode: full`` reste honoré."""
    response = await ask(
        gdd,
        submit(element(AMBRE, include_sections=["sections.biographie"])),
        hints={"characters": ["Ambre du Quai"]},
        hints_mode={"Ambre du Quai": "full"},
    )

    assert "sel noir" in text_of(items(response.context, "characters")[0])


async def test_homonyms_are_rendered_each_with_its_own_sections(gdd: Gdd) -> None:
    """Deux fiches du même type et du même nom : deux rendus, sans mélange ; même champs compris."""
    first, second = HOMONYMS
    response = await ask(gdd, submit(
        element(first, include_sections=["sections.biographie"]), element(second, include_sections=["sections.secrets"])
    ))
    rendered = {text_of(item) for item in items(response.context, "characters")}
    assert len(rendered) == 2
    assert any("navires" in text and "dort" not in text for text in rendered)
    assert any("craint l'eau" in text and "seaux" not in text for text in rendered)

    for fields in (["sections.biographie"], []):
        same = await ask(gdd, submit(*(element(ref, include_sections=fields) for ref in HOMONYMS)))
        texts = [text_of(item) for item in items(same.context, "characters")]
        assert "navires" in texts[0] and "seaux" in texts[1]
        assert [item["name"] for item in items(same.context, "characters")] == ["Le Veilleur"] * 2


async def test_system_pages_are_rendered_and_counted(gdd: Gdd) -> None:
    """Flag entier, page avec ses sections choisies, sinon nom et résumé, sinon première section."""
    response = await ask(gdd, submit(
        element(flag_id(1)), element(flag_id(2)),
        element(SUMMARIZED_SYSTEM, include_sections=["sections.cou_ts"]), element(REPUTATION),
        element(PORT),
    ))

    flags = items(response.context, "flags")
    assert [item["name"] for item in flags] == ["Flag_double", "Flag_double"]
    assert "Personnage" in text_of(flags[0]) and "enum" in text_of(flags[0])
    effort, reputation = items(response.context, "game_systems")
    assert "Trois points" in text_of(effort) and "ajoute un" not in text_of(effort)
    assert "change le prix" in text_of(reputation)
    assert [group["type"] for group in response.context["sections"][0]["categories"]] == [
        "locations", "flags", "game_systems",
    ]
    assert all(group["tokenCount"] > 0 for group in response.context["sections"][0]["categories"])


async def test_page_without_chosen_section_shows_its_summary(gdd: Gdd) -> None:
    """Page soumise entière : son nom et son résumé seuls. Imposée entière : tout."""
    page = submit(element(SUMMARIZED_SYSTEM))
    summary = text_of(items((await ask(gdd, page)).context, "game_systems")[0])
    whole = text_of(items((await ask(
        gdd, page, hints={"game_systems": ["Effort"]}, hints_mode={"Effort": "full"}
    )).context, "game_systems")[0])

    assert "ajoute un" in summary and "Page de travail" not in summary and "Trois points" not in summary
    assert "ajoute un" in whole and "Page de travail" in whole and "Trois points" in whole


async def test_imposed_page_keeps_its_summary_with_the_chosen_section(gdd: Gdd) -> None:
    """Page imposée sans mode : résumé toujours présent, section choisie en plus."""
    response = await ask(
        gdd,
        submit(element(SUMMARIZED_SYSTEM, include_sections=["sections.cou_ts"])),
        hints={"game_systems": ["Effort"]},
    )

    rendered = text_of(items(response.context, "game_systems")[0])
    assert "ajoute un" in rendered and "Trois points" in rendered and "Page de travail" not in rendered


async def test_flag_relations_are_named_and_production_fields_left_out(gdd: Gdd) -> None:
    """Relation hors du corpus : son nom si l'index global le connaît, sinon rien ; ni ``ID`` ni champ vide."""
    builder, pages = gdd
    known, unknown = ("90000000-0000-4000-8000-000000000001", "90000000-0000-4000-8000-000000000002")
    construction = builder._context_construction_service
    assert construction is not None and construction._relation_index is not None
    construction._relation_index = {**construction._relation_index, known: "Acte premier"}
    flag = next(record for record in pages.load()["flags"] if record["notion_page_id"] == flag_id(1))
    flag["values"] |= {
        "Actes liés": f"{known}, {unknown}", "Chapitres liés": unknown, "Personnage lié": AMBRE, "ID": "FLAG329",
    }

    response = await ask(gdd, submit(element(flag_id(1))))

    [section] = items(response.context, "flags")[0]["sections"]
    assert section["raw_content"]["Actes liés"] == "Acte premier"
    assert section["raw_content"]["Personnage lié"] == "Ambre du Quai"
    assert not {"Chapitres liés", "ID"} & set(section["raw_content"])
    assert "hors catalogue" not in text_of(items(response.context, "flags")[0])


async def test_page_removed_during_the_search_is_omitted(gdd: Gdd, monkeypatch: pytest.MonkeyPatch) -> None:
    """Page imposée retirée du GDD pendant la recherche : absente du contexte, la sélection payée reste."""
    def removed(self: GDDToolsProvider, ref: str) -> None:
        """Fiche introuvable au moment du rendu."""
        raise ToolInputError(f"Fiche inconnue : {ref}")

    class SyncingClient(ScriptedClient):
        """Modèle joué pendant lequel une synchronisation retire la page."""

        async def run_tool_turn(self, **request: Any) -> ToolTurn:
            """Joue le tour ; la page disparaît une fois la soumission traitée."""
            monkeypatch.setattr("services.selected_context_service.GDDToolsProvider.resolve", removed)
            return await super().run_tool_turn(**request)

    builder, pages = gdd
    assert builder._element_repository is not None
    selector = RLMContextSelector(builder._element_repository, SyncingClient([RuntimeError("panne")]), pages)
    body = SelectContextRequest(
        user_instructions="Une scène", hints={"characters": ["Ambre du Quai"], "game_systems": ["Effort"]}
    )

    response = await select_and_render_context(body, selector, builder, pages)

    assert items(response.context, "game_systems") == []
    assert [item["name"] for item in items(response.context, "characters")] == ["Ambre du Quai"]


async def test_previous_dialogue_of_another_generation_is_left_out(gdd: Gdd) -> None:
    """Le dialogue gardé par le ``ContextBuilder`` partagé n'entre ni dans le contexte ni dans son compte."""
    builder, _ = gdd
    without = await ask(gdd, submit(element(PORT)))
    builder.set_previous_dialogue_context("Réplique d'une autre scène")

    response = await ask(gdd, submit(element(PORT)))
    empty = await ask(gdd, submit())

    assert "autre scène" not in json.dumps(response.context, ensure_ascii=False)
    assert response.trace.context_tokens == without.trace.context_tokens
    assert empty.context["sections"] == [] and empty.trace.context_tokens == 0


async def test_context_tokens_are_those_of_the_context(gdd: Gdd) -> None:
    """Compte exact du texte rendu, pages système comprises ; dépassement tracé, rien de coupé."""
    response = await ask(
        gdd, submit(element(AMBRE), element(flag_id(1)), element(REPUTATION)), max_tokens_target=100
    )

    trace, structure = response.trace, PromptStructure.model_validate(response.context)
    text = gdd[0].serialize_context_to_text(structure)
    assert trace.context_tokens == structure.metadata.totalTokens == get_shared_truncator().count_tokens(text)
    assert trace.context_tokens == sum(section.tokenCount or 0 for section in structure.sections)
    assert trace.over_target_tokens == trace.context_tokens - 100 > 0
    assert "sel noir" in text


async def test_selection_read_back_from_json_renders_the_same_context(gdd: Gdd) -> None:
    """``selected_elements`` suffit à refaire le contexte, sans modèle."""
    response = await ask(
        gdd,
        submit(
            element(AMBRE, include_sections=["sections.secrets"]), element(HOMONYMS[0]),
            element(HOMONYMS[1], mode="excerpt", include_sections=["sections.secrets"]),
            element(CORAIL_ESPECE), element(flag_id(2)),
            element(SUMMARIZED_SYSTEM, exclude_sections=["sections.preamble"]),
        ),
        hints={"characters": ["Ambre du Quai", "Brume"]},
    )

    read_back = SelectContextResponse.model_validate_json(response.model_dump_json())
    again = render_selected_elements(read_back.selected_elements, *gdd).model_dump()

    first = dict(response.context)
    for context in (first, again):
        context["metadata"] = {k: v for k, v in context["metadata"].items() if k != "generatedAt"}
    assert again == first


async def test_excerpts_never_depend_on_the_precompiled_cache(gdd: Gdd, monkeypatch: pytest.MonkeyPatch) -> None:
    """Extrait imposé ou choisi, avec ou sans modèle : sections écrites, cache précompilé jamais lu."""
    def cached(**_: Any) -> None:
        """Lecture du cache précompilé."""
        raise AssertionError("cache précompilé lu pour un extrait")

    monkeypatch.setattr("services.gdd_context_precompile.try_load_cached_context_item", cached)
    for step in (submit(element(BRUME, mode="excerpt")), RuntimeError("panne")):
        response = await ask(gdd, step, hints={"characters": ["Ambre du Quai"]})
        for chosen in response.selected_elements["characters"].values():
            assert chosen.section_filters is not None and "values.Occupation" in chosen.section_filters.include


async def test_system_categories_have_their_own_xml_tags(gdd: Gdd) -> None:
    """Flags et systèmes ont leur balise dans le prompt, pas une ``<category>`` anonyme."""
    game_design = "70000000-0000-4000-8000-000000000001"
    response = await ask(gdd, submit(element(flag_id(1)), element(REPUTATION), element(game_design)))

    root = gdd[0]._context_serializer.serialize_to_xml(PromptStructure.model_validate(response.context))

    assert [(group.tag, [item.tag for item in group]) for group in root] == [
        ("flags", ["flag"]), ("game_design", ["page"]), ("game_systems", ["game_system"]),
    ]
    assert "Flag_double" in "".join(root[0].itertext()) and "change le prix" in "".join(root[2].itertext())


async def test_index_is_built_once_for_two_selections(gdd: Gdd, monkeypatch: pytest.MonkeyPatch) -> None:
    """GDD inchangé : sélection et rendu de deux requêtes partagent le même index."""
    built: List[Any] = []
    real = gdd_tools_provider._Corpus

    def counting(sources: Any) -> Any:
        """Compte les constructions."""
        built.append(sources)
        return real(sources)

    monkeypatch.setattr(gdd_tools_provider, "_Corpus", counting)
    for _ in range(2):
        await ask(gdd, submit(element(flag_id(1)), element(BRUME)))

    assert len(built) == 1


def test_page_id_designates_its_record_and_names_behave_as_before(gdd: Gdd) -> None:
    """Par nom : la première fiche, une seule fois. Par id : la fiche demandée, une seule fois aussi."""
    builder, _ = gdd
    first, second = HOMONYMS

    def names_of(*requested: str) -> List[str]:
        """Occupations rendues pour ces fiches."""
        structure = builder.build_context_json({"characters": list(requested)}, "").model_dump()
        return ["puits" if "puits" in text_of(item) else "phare" for item in items(structure, "characters")]

    by_name = names_of("Le Veilleur", "le veilleur")
    assert len(by_name) == 1
    assert names_of(first, second) == ["phare", "puits"]
    assert names_of(second.replace("-", "").upper(), second) == ["puits"]
    assert sorted(names_of("Le Veilleur", first, second)) == ["phare", "puits"]
    assert names_of("99999999-0000-4000-8000-000000000000") == []
