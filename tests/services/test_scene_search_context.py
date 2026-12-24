"""Fusion de la recherche d'une scène avec ses fiches (stories 15.4 et 15.5), sur un mini-GDD."""
from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Any, Dict, List
from unittest.mock import MagicMock

import pytest

from api.schemas.context_selection import GddSearch
from api.schemas.dialogue import ContextSelection
from core.context.context_builder import ContextBuilder
from models.prompt_structure import PromptStructure
from services.context_dropping_facts import extract_key_phrases_from_context
from services.gdd_context_fingerprint import compute_gdd_content_fingerprint
from services.gdd_context_refresh import clear_gdd_runtime_caches
from services.lore_contradiction_validator import merge_lore_facts_with_context_builder
from services.prompt_builder import fit_context_to_budget
from services.context_truncator import get_shared_truncator
from services.scene_dramatis import SceneDramatis, enrich_context_selections_for_scene, place_scene_selections
from services.scene_search_context import (
    FicheStatus,
    build_scene_context,
    merge_scene_search,
    read_fiche_status,
)
from tests.fixtures.mini_gdd import AMBRE, GUILDE, REPUTATION, fiche, flag_id
from tests.fixtures.scene_search import (
    BRUME,
    COTE,
    USUAL,
    build_scene_gdd,
    chosen,
    scene_search,
    scene_selections,
)
from tests.fixtures.scripted_selection import HOMONYMS

DRAMATIS = SceneDramatis(player_character_id="Uresaïr", npc_speaker_id="Ambre du Quai")


@pytest.fixture
def builder(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> ContextBuilder:
    """Mini-GDD chargé."""
    monkeypatch.setenv("GDD_DISK_CACHE", "false")
    return build_scene_gdd(tmp_path / "gdd")


def enriched(builder: ContextBuilder, selections: Dict[str, Any]) -> ContextSelection:
    """Sélection telle que les générations la reçoivent."""
    return enrich_context_selections_for_scene(
        place_scene_selections(selections, builder), DRAMATIS,
        character_catalog=builder.get_characters_names(), rng=random.Random(1), context_builder=builder,
    )


def build(builder: ContextBuilder, selections: Dict[str, Any], **options: Any) -> PromptStructure:
    """Contexte d'une génération."""
    return build_scene_context(
        builder, enriched(builder, selections),
        **{"scene_instruction": "", "organization_mode": "narrative", "max_tokens": 50000, **options},
    )


def names(structure: PromptStructure) -> Dict[str, List[str]]:
    """Fiches rendues, par catégorie."""
    return {
        category.type: [item.name for item in category.items]
        for section in structure.sections for category in section.categories or []
    }


def text(structure: PromptStructure) -> str:
    """Tout le contexte, à plat."""
    return structure.model_dump_json()


def test_search_joins_the_scene_fiches_then_flags_and_rules(builder: ContextBuilder) -> None:
    """Fiches de l'auteur, puis choisies, puis pages système ; région en extrait, aucun figurant."""
    structure = build(builder, scene_selections(scene_search()))

    assert names(structure) == {
        "characters": ["Ambre du Quai", "Uresaïr"],
        "species": ["Corail"],
        "communities": ["Guilde des Prêteurs"],
        "locations": ["Port-Gris", "Côte des Brisants"],
        "flags": ["Flag_003"],
        "game_systems": ["Réputation"],
    }
    body = text(structure)
    assert "quais du Port-Gris" in body, "section ajoutée à la fiche imposée"
    assert "sel noir" not in body, "le reste de la fiche imposée ne part pas"


def test_without_search_the_builder_gets_the_same_call_as_before() -> None:
    """Sans recherche : aucun argument nouveau, aucune lecture de plus."""
    context_builder = MagicMock()
    selection = ContextSelection.model_validate(scene_selections())

    result = build_scene_context(
        context_builder, selection, scene_instruction="s", organization_mode="narrative", max_tokens=9
    )

    assert result is context_builder.build_context_json_with_previous_dialogue.return_value
    service_dict = selection.to_service_dict()
    context_builder.build_context_json_with_previous_dialogue.assert_called_once_with(
        previous_dialogue_preview=None, selected_elements=service_dict, scene_instruction="s", field_configs=None,
        organization_mode="narrative", max_tokens=9, include_dialogue_type=True,
        element_modes=service_dict["_element_modes"],
    )
    assert "gdd_search" not in selection.model_dump()
    assert "gdd_search" not in service_dict


def test_extra_character_is_drawn_only_without_search(builder: ContextBuilder) -> None:
    """Le figurant au hasard disparaît avec une recherche."""
    assert len(enriched(builder, scene_selections()).characters_excerpt) == 2
    assert enriched(builder, scene_selections(scene_search())).characters_excerpt == ["Uresaïr"]


def test_opening_gets_the_region_only_with_a_search(builder: ContextBuilder) -> None:
    """L'ouverture n'est pas rangée par son appelant : la recherche suffit à lui donner la région."""
    def opening(selections: Dict[str, Any]) -> ContextSelection:
        return enrich_context_selections_for_scene(selections, DRAMATIS, context_builder=builder)

    assert opening(scene_selections()).locations_excerpt == []
    assert opening(scene_selections(scene_search())).locations_excerpt == ["Côte des Brisants"]


def test_imposed_fiche_removed_from_the_scene_is_not_sent(builder: ContextBuilder) -> None:
    """Brume, imposée au lancement, n'est plus dans la fiche de scène."""
    search = scene_search()
    search["selected_elements"]["characters"]["Brume"] = chosen(BRUME, include=USUAL, reason="hint_explicit")

    assert "Brume" not in names(build(builder, scene_selections(search)))["characters"]


def test_replaced_place_drops_the_old_one(builder: ContextBuilder) -> None:
    """L'ancien lieu, imposé, ne part plus ; le nouveau suit les règles d'aujourd'hui."""
    search = {"selected_elements": {"locations": {
        "Port-Gris": chosen("10000000-0000-4000-8000-000000000001", include=["Nom"], reason="hint_explicit"),
    }}}
    moved = scene_selections(search, locations_full=["Côte des Brisants"])
    moved["scene_location"] = {"lieu": "Côte des Brisants"}

    structure = build(builder, moved)

    assert names(structure)["locations"] == ["Côte des Brisants"]
    assert "Trois naufrages" in text(structure)


def test_author_rule_wins_over_a_fiche_the_model_chose(builder: ContextBuilder) -> None:
    """Ajoutée ensuite par l'auteur en COMPLET : une seule fois, entière, malgré le filtre par id."""
    search = {"selected_elements": {"characters": {"Brume": chosen(BRUME, include=["Nom"])}}}
    alone = build(builder, scene_selections(search))
    added = build(builder, scene_selections(search, characters_full=["Ambre du Quai", "Brume"]))

    assert "aucun retard" not in text(alone)
    assert names(added)["characters"].count("Brume") == 1
    assert "aucun retard" in text(added)


def test_fiche_added_after_the_search_follows_the_usual_rules(builder: ContextBuilder) -> None:
    """La recherche n'en sait rien : fiche complète."""
    structure = build(builder, scene_selections(scene_search(), characters_full=["Ambre du Quai", "Brume"]))

    assert "aucun retard" in text(structure)


@pytest.mark.parametrize("linked", [False, True], ids=["ajoutee-par-le-serveur", "liee-par-l-auteur"])
def test_sections_chosen_on_the_region_add_to_its_excerpt(
    builder: ContextBuilder, monkeypatch: pytest.MonkeyPatch, linked: bool
) -> None:
    """Région du lieu : extrait et sections choisies, sauf si l'auteur l'a liée lui-même."""
    monkeypatch.setattr(
        "services.scene_search_context.usual_excerpt_fields", lambda *_: ["Nom", "sections.ambiance"]
    )
    search = {"selected_elements": {"locations": {"Côte des Brisants": chosen(COTE, include=["sections.histoire"])}}}
    lists = {"locations_excerpt": ["Côte des Brisants"]} if linked else {}

    merged = merge_scene_search(enriched(builder, scene_selections(search, **lists)), builder)

    filters = merged.section_filters.get("locations", {}).get("Côte des Brisants")
    assert merged.element_modes["locations"]["Côte des Brisants"] == "excerpt"
    assert (filters.include if filters else None) == (None if linked else ["Nom", "sections.ambiance", "sections.histoire"])
    assert merged.chosen == []


def test_homonyms_are_told_apart_by_page_id(builder: ContextBuilder) -> None:
    """Deux « Le Veilleur » choisis : chacun ses sections, chacun son nom."""
    search = {"selected_elements": {"characters": {
        HOMONYMS[0]: chosen(HOMONYMS[0], include=["Nom", "sections.secrets"]),
        HOMONYMS[1]: chosen(HOMONYMS[1], include=["Nom", "sections.biographie"]),
    }}}

    structure = build(builder, scene_selections(search))

    assert names(structure)["characters"].count("Le Veilleur") == 2
    assert "Il dort la nuit" in text(structure) and "Il compte les seaux" in text(structure)
    assert "Il compte les navires" not in text(structure)


def test_fiche_gone_from_the_gdd_is_skipped(builder: ContextBuilder) -> None:
    """Fiche et flag retirés du GDD depuis la recherche : omis, sans erreur."""
    gone = "90000000-0000-4000-8000-000000000009"
    search = {"selected_elements": {"items": {"Lame": chosen(gone)}, "flags": {"Perdu": chosen(gone, "full")}}}

    assert set(names(build(builder, scene_selections(search)))) == {"characters", "locations"}


def test_dialogue_of_another_generation_is_left_out(builder: ContextBuilder) -> None:
    """Le ``ContextBuilder`` partagé garde un dialogue : absent, sauf si la requête apporte le sien."""
    builder.set_previous_dialogue_context("Dialogue d'une autre scène.")

    assert "autre scène" in text(build(builder, scene_selections()))
    assert "autre scène" not in text(build(builder, scene_selections(scene_search())))
    own = build(builder, scene_selections(scene_search()), previous_dialogue_preview="Mon dialogue.")
    assert "Mon dialogue." in text(own)


def test_tight_budget_serves_the_cast_first_and_names_the_cuts(builder: ContextBuilder) -> None:
    """Plafond tenu ; PNJ, PJ et lieux d'abord ; toute fiche coupée est nommée."""
    search = scene_search()
    search["selected_elements"]["characters"]["Ambre du Quai"]["section_filters"] = None
    search["selected_elements"]["characters"]["Ambre du Quai"]["mode"] = "full"
    structure = build(builder, scene_selections(search))

    cuts = fit_context_to_budget(
        structure, 400, npc_speaker_id="Ambre du Quai", player_character_id="Uresaïr"
    )

    serialized = builder.serialize_context_to_text(cuts.context)
    assert get_shared_truncator().count_tokens(serialized) <= 400
    kept = names(cuts.context)
    assert {"Ambre du Quai", "Uresaïr"} <= set(kept["characters"]) and "Port-Gris" in kept["locations"]
    sent = {name for group in kept.values() for name in group}
    everything = {name for group in names(structure).values() for name in group}
    assert "Ambre du Quai" in cuts.abridged
    assert everything - sent <= set(cuts.removed)
    assert cuts.removed, "le flag et les fiches choisies cèdent la place"


def test_lore_check_reads_the_fiches_of_the_generation(
    builder: ContextBuilder, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Avec une recherche, mêmes fiches que la génération ; sans, l'ancien appel."""
    built: List[PromptStructure] = []
    real = builder.build_context_json

    def spy(**kwargs: Any) -> PromptStructure:
        built.append(real(**kwargs))
        return built[-1]

    monkeypatch.setattr(builder, "build_context_json", spy)
    merge_lore_facts_with_context_builder([], scene_selections(scene_search()), "", builder)
    merge_lore_facts_with_context_builder([], scene_selections(), "", builder)

    assert names(built[0])["communities"] == ["Guilde des Prêteurs"]
    assert set(names(built[1])) == {"characters_full", "characters_excerpt", "locations_full"}


def test_dropped_context_check_counts_the_chosen_fiches() -> None:
    """« Contexte non repris » : fiches choisies comptées, ni imposées ni pages système."""
    phrases = extract_key_phrases_from_context({"gdd_search": scene_search()})

    assert {phrase.label for phrase in phrases} == {"Guilde des Prêteurs", "Corail"}


def test_content_fingerprint_ignores_the_search(builder: ContextBuilder) -> None:
    """L'alerte « fiche modifiée depuis » reste à la story 15.6."""
    assert compute_gdd_content_fingerprint(builder, scene_selections(scene_search())) == (
        compute_gdd_content_fingerprint(builder, scene_selections())
    )


def test_region_chosen_whole_still_goes_as_an_excerpt(builder: ContextBuilder) -> None:
    """Région choisie en entier par le modèle : la scène n'en reçoit que l'extrait."""
    search = {"selected_elements": {"locations": {"Côte des Brisants": chosen(COTE, "full")}}}

    merged = merge_scene_search(enriched(builder, scene_selections(search)), builder)

    assert merged.element_modes["locations"]["Côte des Brisants"] == "excerpt"
    assert "Côte des Brisants" not in merged.section_filters.get("locations", {})


def test_chosen_system_pages_carry_their_name_and_vanish_with_their_page(builder: ContextBuilder) -> None:
    """Flag homonyme, rangé sous son id : l'aperçu a son nom ; page retirée du GDD : plus comptée."""
    gone = "90000000-0000-4000-8000-000000000009"
    search = {"selected_elements": {"flags": {
        flag_id(3): chosen(flag_id(3), "full"), "Perdu": chosen(gone, "full"),
    }}}

    merged = merge_scene_search(enriched(builder, scene_selections(search)), builder)

    assert [(fiche.name, fiche.id) for fiche in merged.chosen] == [("Flag_003", flag_id(3))]
    assert list(merged.system_elements["flags"]) == [flag_id(3)]


# --- Choix de l'auteur (story 15.5) ---


def test_whole_fiche_keeps_its_sections_for_the_way_back(builder: ContextBuilder) -> None:
    """COMPLET retiré : mêmes sections qu'avant ; un flag et une règle partent entiers dans les deux cas."""
    search = scene_search()
    before = text(build(builder, scene_selections(search)))
    whole = text(build(builder, scene_selections({**search, "full_ids": [AMBRE, GUILDE, flag_id(3)]})))

    assert "sel noir" in whole and "sel noir" not in before
    assert text(build(builder, scene_selections({**search, "full_ids": []})))[:2000] == before[:2000]


def test_whole_system_page_ignores_its_sections(builder: ContextBuilder) -> None:
    """Règle du jeu en COMPLET : ses sections choisies ne la coupent plus."""
    rule = chosen(REPUTATION, include=["Nom"], reason="system_rule")
    search = {"selected_elements": {"game_systems": {"Réputation": rule}}}

    assert "La réputation change" not in text(build(builder, scene_selections(search)))
    assert "La réputation change" in text(build(builder, scene_selections({**search, "full_ids": [REPUTATION]})))


def test_whole_ids_of_the_scene_wait_for_a_search(builder: ContextBuilder) -> None:
    """Sans recherche, le mode d'une fiche de la scène vient de la fiche de scène seule."""
    kept = {"communities": {"Guilde des Prêteurs": chosen(GUILDE, include=["Nom", "sections.but"])}}
    selection = enriched(builder, scene_selections(
        {"selected_elements": kept, "searched": False, "full_ids": [COTE, GUILDE]}
    ))

    merged = merge_scene_search(selection, builder)

    assert merged.element_modes["locations"]["Côte des Brisants"] == "excerpt"
    assert merged.element_modes["communities"][GUILDE] == "full"


def test_kept_character_is_never_the_random_extra(builder: ContextBuilder) -> None:
    """Le figurant tiré au hasard ne remplace pas une fiche gardée, et reste le même s'il est un autre."""
    def drawn(selections: Dict[str, Any], seed: int) -> str:
        data = enrich_context_selections_for_scene(
            selections, DRAMATIS, character_catalog=builder.get_characters_names(), rng=random.Random(seed),
            context_builder=builder,
        )
        return next(name for name in data.characters_excerpt if name != "Uresaïr")

    kept = {"selected_elements": {"characters": {"Brume": chosen(BRUME, include=USUAL)}}, "searched": False}
    pairs = [(drawn(scene_selections(), seed), drawn(scene_selections(kept), seed)) for seed in range(20)]

    assert any(before == "Brume" for before, _ in pairs)
    assert all(after != "Brume" and (before == "Brume" or after == before) for before, after in pairs)


def test_kept_fiches_alone_keep_the_previous_dialogue_and_no_region(builder: ContextBuilder) -> None:
    """Fiches gardées sans recherche : le reste suit les règles d'une scène sans recherche."""
    builder.set_previous_dialogue_context("Dialogue d'une autre scène.")
    kept = {"selected_elements": {"game_systems": {"Réputation": chosen(REPUTATION, "full")}}, "searched": False}
    opening = enrich_context_selections_for_scene(scene_selections(kept), DRAMATIS, context_builder=builder)

    assert opening.locations_excerpt == []
    body = text(build(builder, scene_selections(kept)))
    assert "autre scène" in body and "La réputation change" in body


def test_kept_fiche_gone_from_the_gdd_is_skipped(builder: ContextBuilder) -> None:
    """Fiche gardée puis retirée du GDD : omise, sans erreur."""
    gone = chosen("90000000-0000-4000-8000-000000000009")
    kept = {"selected_elements": {"items": {"Lame": gone}, "flags": {"Perdu": gone}}, "searched": False}

    assert set(names(build(builder, scene_selections(kept)))) == {"characters", "locations"}


def test_lore_check_reads_the_scene_the_same_with_a_kept_fiche(
    builder: ContextBuilder, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Garder une fiche ne change rien à la lecture des autres : entières, sans figurant ni région."""
    built: List[PromptStructure] = []
    real = builder.build_context_json
    monkeypatch.setattr(builder, "build_context_json", lambda **kw: built.append(real(**kw)) or built[-1])
    guilde = chosen(GUILDE, include=["Nom", "sections.but"])
    kept = {
        "selected_elements": {
            "characters": {"Brume": chosen(BRUME, include=USUAL)}, "communities": {"Guilde des Prêteurs": guilde},
        },
        "searched": False,
    }

    merge_lore_facts_with_context_builder([], scene_selections(), "", builder)
    merge_lore_facts_with_context_builder([], scene_selections(kept), "", builder)

    before, after = (
        {category.type: [item.model_dump() for item in category.items]
         for section in structure.sections for category in section.categories or []}
        for structure in built
    )
    assert {key: after[key] for key in before} == before
    assert names(built[1])["characters"] == ["Brume"]
    assert names(built[1])["communities"] == ["Guilde des Prêteurs"]
    assert "aucun retard" not in text(built[1]), "la fiche gardée part avec ses sections"


@pytest.mark.parametrize("whole", [False, True], ids=["extrait", "complet"])
def test_kept_location_that_is_now_the_region_follows_its_mode(builder: ContextBuilder, whole: bool) -> None:
    """Lieu gardé devenu la région du lieu : en extrait, ou entier en COMPLET, sans recherche non plus."""
    kept = {
        "selected_elements": {"locations": {"Côte des Brisants": chosen(COTE, include=["Nom"])}},
        "searched": False, "full_ids": [COTE] if whole else [],
    }
    selection = enriched(builder, scene_selections(kept))

    merged = merge_scene_search(selection, builder)

    assert merged.element_modes["locations"]["Côte des Brisants"] == ("full" if whole else "excerpt")
    assert ("Trois naufrages" in text(build(builder, scene_selections(kept)))) is whole


# --- GDD changé depuis la recherche (story 15.6) ---

GONE = "90000000-0000-4000-8000-000000000009"
LOST = ["Nom", "sections.disparue"]


def _pages(**elements: Dict[str, Any]) -> Dict[str, Any]:
    """Recherche sans fiche imposée, une fiche par type."""
    return {"selected_elements": {category: {"Fiche": element} for category, element in elements.items()}}


@pytest.mark.parametrize("mode", ["full", "excerpt"])
@pytest.mark.parametrize("category", ["characters", "communities", "game_systems"])
def test_fiche_without_any_chosen_section_left_goes_as_its_usual_excerpt(
    builder: ContextBuilder, mode: str, category: str
) -> None:
    """Même contexte que la même fiche choisie en extrait habituel ; COMPLET l'emporte."""
    page_id = {"characters": BRUME, "communities": GUILDE, "game_systems": REPUTATION}[category]
    usual = {"characters": USUAL, "communities": None, "game_systems": ["Nom", "sections.regles"]}[category]

    def body(element: Dict[str, Any], **search: Any) -> str:
        structure = build(builder, scene_selections({**_pages(**{category: element}), **search}))
        return json.dumps(structure.model_dump()["sections"])

    lost = chosen(page_id, mode, include=LOST)

    assert body(lost) == body(chosen(page_id, "excerpt", include=usual))
    assert body(lost, full_ids=[page_id]) == body(chosen(page_id, "full"))


def test_one_section_left_is_sent_alone(builder: ContextBuilder) -> None:
    """Une section choisie sur deux existe encore : elle seule part, rien n'est signalé."""
    left = _pages(
        characters=chosen(BRUME, include=[*LOST, "sections.biographie"]),
        game_systems=chosen(REPUTATION, include=[*LOST, "sections.regles"]),
    )
    body = text(build(builder, scene_selections(left)))

    assert "aucun retard" in body and "Usurière" not in body and "La réputation change" in body
    status = read_fiche_status(GddSearch.model_validate(left), builder)
    assert status.missing == {} and status.sections_gone == {}


def test_status_tells_gone_fiches_from_gone_sections(builder: ContextBuilder) -> None:
    """Fiche ou page absente ; sections parties ; ni fiche imposée, ni flag, ni type inconnu."""
    search = GddSearch.model_validate({"selected_elements": {
        "characters": {
            "Brume": chosen(BRUME, include=LOST),
            "Renommée depuis": chosen(AMBRE, include=USUAL),
            "Perdu": chosen(GONE),
            "Imposé": chosen(GONE, include=LOST, reason="hint_explicit"),
        },
        "game_systems": {"Réputation": chosen(REPUTATION, include=LOST), "Perdu": chosen(GONE, "full")},
        "flags": {"Flag_003": chosen(flag_id(3), include=LOST), "Perdu": chosen(GONE, "full")},
        "items": {"Lame": chosen(GONE)},
        "inconnu": {"X": chosen(GONE)},
    }})

    status = read_fiche_status(search, builder)

    assert status.missing == {"characters": [GONE], "game_systems": [GONE], "flags": [GONE], "items": [GONE]}
    assert status.sections_gone == {"characters": [BRUME], "game_systems": [REPUTATION]}


def test_status_reports_the_only_page_of_a_system_type(builder: ContextBuilder, tmp_path: Path) -> None:
    """Type système d'une seule page : elle quitte le GDD, elle est dite absente."""
    page = tmp_path / "gdd" / "GDD_categories" / "Game_Design.json"
    page_id = json.loads(page.read_text(encoding="utf-8"))[0]["notion_page_id"]
    search = GddSearch.model_validate(_pages(game_design=chosen(page_id, "full")))
    assert read_fiche_status(search, builder) == FicheStatus()

    page.unlink()

    assert read_fiche_status(search, builder).missing == {"game_design": [page_id]}


def test_status_says_nothing_of_a_gdd_without_narrative_fiches(
    builder: ContextBuilder, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Aucune fiche narrative chargée : le GDD n'a pas été lu, aucune fiche n'est dite absente."""
    monkeypatch.setattr(builder.element_resolver, "get_names", lambda category: [])
    search = GddSearch.model_validate(_pages(characters=chosen(GONE), game_systems=chosen(GONE, "full")))

    assert read_fiche_status(search, builder) == FicheStatus()


def test_reloaded_gdd_serves_the_new_text_and_reports_nothing(builder: ContextBuilder, tmp_path: Path) -> None:
    """Fiches réécrites puis GDD rechargé : même recherche, nouveau texte, aucun signalement."""
    search = _pages(
        characters=chosen(BRUME, include=["Nom", "sections.biographie"]),
        game_systems=chosen(REPUTATION, include=["Nom", "sections.regles"]),
    )
    assert "aucun retard" in text(build(builder, scene_selections(search)))
    folder = tmp_path / "gdd" / "GDD_categories"
    for path, slug in (("personnages", "biographie"), ("systemes_de_jeu", "regles")):
        page = folder / path / f"{BRUME if path == 'personnages' else REPUTATION}.json"
        record = json.loads(page.read_text(encoding="utf-8"))
        record["sections"][slug] = f"Texte réécrit de {slug}."
        page.write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")

    clear_gdd_runtime_caches()
    builder.load_gdd_files()
    body = text(build(builder, scene_selections(search)))

    assert "Texte réécrit de biographie" in body and "Texte réécrit de regles" in body
    assert "aucun retard" not in body and "change le prix" not in body
    assert read_fiche_status(GddSearch.model_validate(search), builder) == FicheStatus()


# --- Passages choisis dans une section ---


def _with_passages(page_id: str, **passages: str) -> Dict[str, Any]:
    """Fiche choisie dont chaque section n'envoie qu'un passage."""
    paths = {f"sections.{slug}": [passage] for slug, passage in passages.items()}
    element = chosen(page_id, include=["Nom", *paths])
    element["section_filters"]["passages"] = paths
    return element


def test_scene_sends_the_chosen_passages_until_the_author_asks_for_the_whole_fiche(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Seul le passage part, dans sa version du jour ; COMPLET envoie tout ; disparu : extrait habituel, et dit."""
    monkeypatch.setenv("GDD_DISK_CACHE", "false")
    page = "20000000-0000-4000-8000-000000000041"
    story = "Le Carrier taille la pierre bleue du nord.\n\nIl a perdu un frère dans la mine."
    builder = build_scene_gdd(
        tmp_path / "gdd", characters=[fiche("Le Carrier", page, {"Occupation": "Tailleur"}, {"biographie": story})]
    )

    def sent(passage: str, **options: Any) -> str:
        """Prompt de la scène avec ce passage choisi."""
        search = {"selected_elements": {"characters": {"Le Carrier": _with_passages(page, biographie=passage)}}, **options}
        return text(build(builder, scene_selections(search)))

    cut = sent("Le Carrier taille la pierre bleue du sud.")
    assert "pierre bleue du nord" in cut and "perdu un frère" not in cut
    whole = sent("Le Carrier taille la pierre bleue du nord.", full_ids=[page])
    assert "pierre bleue du nord" in whole and "perdu un frère" in whole
    gone = sent("Elle vend des lampes au marché.")
    assert "Tailleur" in gone and "pierre bleue" not in gone

    status = read_fiche_status(GddSearch.model_validate({"selected_elements": {
        "characters": {"Le Carrier": _with_passages(page, biographie="Elle vend des lampes au marché.")},
    }}), builder)
    assert status.sections_gone == {"characters": [page]}


def test_region_gains_its_chosen_passages_only(builder: ContextBuilder) -> None:
    """Région du lieu : extrait habituel, plus le passage choisi."""
    search = {"selected_elements": {"locations": {"Côte des Brisants": _with_passages(COTE, histoire="Trois naufrages par lune.")}}}
    merged = merge_scene_search(enriched(builder, scene_selections(search)), builder)

    assert merged.section_filters["locations"]["Côte des Brisants"].passages == {
        "sections.histoire": ["Trois naufrages par lune."]
    }
    assert "Trois naufrages" in text(build(builder, scene_selections(search)))
