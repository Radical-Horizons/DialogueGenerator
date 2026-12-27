"""Les guides narratifs dans le prompt : ce que le modèle lit, au caractère près."""
from __future__ import annotations

import xml.etree.ElementTree as ET

import pytest

from core.prompt.prompt_engine import PromptEngine, PromptInput
from services.narrative_guides_service import NarrativeGuidesService
from services.prompt_reference_xml import build_narrative_guides_xml, build_vocabulary_xml
from services.vocabulary_service import VocabularyService

GUIDES = {
    "dialogue_guide": (
        "# Guide des dialogues\n\n## Habillage\nNaturels, <callout>Ton : registre du personnage</callout>\n\n"
        "## Technique des dialogues\n- Varier la longueur\n\t- sans filler\n### Détail\nligne  \n"
        "## Interactivité et choix\n## Effets répétés\nFin"
    ),
    "narrative_guide": "# Guide de narration\n\n## Structure\nPar scènes.",
}


class _Cache(dict):
    """Cache Notion d'une synchronisation."""


def _guides_service(**guides: str) -> NarrativeGuidesService:
    return NarrativeGuidesService(cache=_Cache({name: {"content": text} for name, text in guides.items()}))


def _xml(**guides: str) -> str:
    """Guides tels que le prompt les porte, avant l'indentation du document."""
    section = build_narrative_guides_xml(_guides_service(**guides).load_for_prompt())
    assert section is not None
    return ET.tostring(section, encoding="unicode")


def test_guides_as_the_prompt_builder_sends_them() -> None:
    """Guide des dialogues découpé par titre de niveau 1 et 2, guide de narration d'un bloc."""
    assert _xml(**GUIDES) == (
        "<narrative_guides>"
        "<dialogue_guide>"
        "<guide_des_dialogues />"
        "<habillage>Naturels, Ton : registre du personnage</habillage>"
        "<technique>- Varier la longueur\n\t- sans filler\n### Détail\nligne </technique>"
        "<interactivity />"
        "<effets_repetes>Fin</effets_repetes>"
        "</dialogue_guide>"
        "<narrative_guide># Guide de narration\n\n## Structure\nPar scènes.</narrative_guide>"
        "</narrative_guides>"
    )


def test_text_before_the_first_title_goes_with_it() -> None:
    """L'introduction du guide des dialogues ouvre sa première partie."""
    assert _xml(dialogue_guide="Intro\n\n## Habillage\nTexte") == (
        "<narrative_guides><dialogue_guide><habillage>Intro\n\nTexte</habillage></dialogue_guide></narrative_guides>"
    )


@pytest.mark.parametrize("word", ["TON", "STRUCTURE", "INTERDITS"])
def test_a_label_in_capitals_is_the_text_of_its_part(word: str) -> None:
    """Seul un titre ouvre une partie : « TON: » reste dans la consigne qui le porte."""
    assert _xml(dialogue_guide=f"## Technique\nCourt.\n{word}:\nSobre.\n{word}: sec.") == (
        "<narrative_guides><dialogue_guide>"
        f"<technique>Court.\n{word}:\nSobre.\n{word}: sec.</technique>"
        "</dialogue_guide></narrative_guides>"
    )


@pytest.mark.parametrize(
    ("title", "tag"),
    [
        ("L'art du silence", "l_art_du_silence"),
        ("Rythme : où, çà et là", "rythme_ou_ca_et_la"),
        ("3 règles", "field_3_regles"),
        ("…", "field"),
    ],
)
def test_any_title_gives_a_readable_tag(title: str, tag: str) -> None:
    """Apostrophe, ponctuation ou chiffre dans un titre du guide : le prompt reste du XML lisible."""
    xml = _xml(dialogue_guide=f"## {title}\nTexte")

    assert ET.fromstring(xml).findtext(f"dialogue_guide/{tag}") == "Texte"


def test_a_dialogue_guide_without_title_is_sent_whole() -> None:
    """Un guide des dialogues écrit sans titre arrive au modèle d'un bloc, comme celui de narration."""
    guides = {"dialogue_guide": "Phrases courtes.\nSTRUCTURE:\nUne idée par réplique.", "narrative_guide": "Par scènes."}

    assert _xml(**guides) == (
        "<narrative_guides>"
        "<dialogue_guide>Phrases courtes.\nSTRUCTURE:\nUne idée par réplique.</dialogue_guide>"
        "<narrative_guide>Par scènes.</narrative_guide>"
        "</narrative_guides>"
    )


def test_guides_never_synchronised_add_no_section() -> None:
    """Sans texte, pas de balise vide dans le prompt."""
    assert build_narrative_guides_xml(_guides_service().load_for_prompt()) is None


def test_each_term_goes_with_who_knows_it() -> None:
    """Un terme régional ou occulte n'est jamais annoncé comme connu du monde entier."""
    terms = [
        {"term": "Occulte : sceau", "definition": "Rite", "popularité": "Occulte"},
        {"term": "Seuil", "definition": "Monnaie : des étoffes", "popularité": "Mondialement"},
        {"term": "Ressac", "popularité": "Régionalement"},
        {"term": "Tu", "definition": "Absent", "popularité": "Localement"},
    ]
    config = {"Mondialement": "all", "Régionalement": "all", "Occulte": "all"}
    section = build_vocabulary_xml(VocabularyService(cache=_Cache()).filter_by_config(terms, config))

    assert section is not None and ET.tostring(section, encoding="unicode") == (
        '<vocabulary><scope level="mondial"><term name="Seuil">Monnaie : des étoffes</term></scope>'
        '<scope level="régional"><term name="Ressac">(définition non disponible)</term></scope>'
        '<scope level="occulte"><term name="Occulte : sceau">Rite</term></scope></vocabulary>'
    )


def test_without_term_there_is_no_vocabulary() -> None:
    """Sans terme retenu, pas de balise vide dans le prompt."""
    assert build_vocabulary_xml([]) is None


@pytest.mark.parametrize("asked", [True, False])
def test_the_prompt_carries_the_references_it_is_asked_for(asked: bool) -> None:
    """Guides et vocabulaire synchronisés arrivent dans le prompt, ou n'y sont pas si l'auteur les écarte."""
    engine = PromptEngine(
        system_prompt_template="système",
        guides_service=_guides_service(**GUIDES),
        vocab_service=VocabularyService(
            cache=_Cache(vocabulary={"terms": [{"term": "Seuil", "definition": "Étoffes", "popularité": "Mondialement"}]})
        ),
    )

    built = engine.build_prompt(
        PromptInput(
            user_instructions="Parle.",
            npc_speaker_id="PNJ",
            include_narrative_guides=asked,
            vocabulary_config={"Mondialement": "all"} if asked else None,
        )
    )

    assert ("<habillage>" in built.raw_prompt, 'name="Seuil"' in built.raw_prompt) == (asked, asked)
