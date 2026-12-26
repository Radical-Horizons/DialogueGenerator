"""Les guides narratifs dans le prompt : ce que le modèle lit, au caractère près."""
from __future__ import annotations

import xml.etree.ElementTree as ET

import pytest

from services.narrative_guides_service import NarrativeGuidesService
from services.prompt_xml_parsers import build_narrative_guides_xml, build_vocabulary_xml
from services.vocabulary_service import VocabularyService

GUIDES = {
    "dialogue_guide": (
        "# Guide des dialogues\n\n## Habillage\nNaturels, <callout>Ton : registre du personnage</callout>\n\n"
        "## Technique des dialogues\n- Varier la longueur\n\t- sans filler\n### Détail\nligne  \n"
        "## Interactivité et choix\n## Effets répétés\nFin"
    ),
    "narrative_guide": "# Guide de narration\n\n## Structure\nPar scènes.",
}


def _xml(guides_text: str) -> str:
    """Guides tels que le prompt les porte, avant l'indentation du document."""
    return ET.tostring(build_narrative_guides_xml(guides_text), encoding="unicode")


def test_guides_as_the_prompt_builder_sends_them() -> None:
    """Guide des dialogues découpé par titre de niveau 1 et 2, guide de narration d'un bloc."""
    text = NarrativeGuidesService().format_for_prompt(GUIDES) + "\n"

    assert _xml(text) == (
        "<narrative_guides>"
        "<dialogue_guide>"
        "<guide_des_dialogues />"
        "<habillage>Naturels, Ton : registre du personnage\n</habillage>"
        "<technique>- Varier la longueur\n\t- sans filler\n### Détail\nligne </technique>"
        "<interactivity />"
        "<effets_repetes>Fin\n</effets_repetes>"
        "</dialogue_guide>"
        "<narrative_guide># Guide de narration\n\n## Structure\nPar scènes.\n</narrative_guide>"
        "</narrative_guides>"
    )


def test_text_before_the_first_title_goes_with_it() -> None:
    """L'introduction du guide des dialogues ouvre sa première partie."""
    assert _xml("--- GUIDE DES DIALOGUES ---\n\nIntro\n\n## Habillage\nTexte") == (
        "<narrative_guides><dialogue_guide><habillage>Intro\n\nTexte</habillage></dialogue_guide></narrative_guides>"
    )


@pytest.mark.parametrize("word", ["TON", "STRUCTURE", "INTERDITS"])
def test_a_label_in_capitals_is_the_text_of_its_part(word: str) -> None:
    """Seul un titre ouvre une partie : « TON: » reste dans la consigne qui le porte."""
    assert _xml(f"--- GUIDE DES DIALOGUES ---\n## Technique\nCourt.\n{word}:\nSobre.\n{word}: sec.") == (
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
    xml = _xml(f"--- GUIDE DES DIALOGUES ---\n## {title}\nTexte")

    assert ET.fromstring(xml).findtext(f"dialogue_guide/{tag}") == "Texte"


def test_a_dialogue_guide_without_title_is_sent_whole() -> None:
    """Un guide des dialogues écrit sans titre arrive au modèle d'un bloc, comme celui de narration."""
    guides = {"dialogue_guide": "Phrases courtes.\nSTRUCTURE:\nUne idée par réplique.", "narrative_guide": "Par scènes."}

    assert _xml(NarrativeGuidesService().format_for_prompt(guides)) == (
        "<narrative_guides>"
        "<dialogue_guide>Phrases courtes.\nSTRUCTURE:\nUne idée par réplique.\n</dialogue_guide>"
        "<narrative_guide>Par scènes.</narrative_guide>"
        "</narrative_guides>"
    )


@pytest.mark.parametrize("text", ["", "  \n\n", "Hors de tout guide\n## Habillage"])
def test_nothing_outside_a_guide(text: str) -> None:
    """Un texte sans en-tête de guide n'entre pas dans le prompt."""
    assert _xml(text) == "<narrative_guides />"


def test_vocabulary_as_the_prompt_builder_sends_it() -> None:
    """Un terme par ligne « Terme: Définition », tous sous la même portée."""
    terms = [{"term": "Seuil", "definition": "Monnaie : des étoffes"}, {"term": "Ressac"}]
    text = VocabularyService().format_for_prompt(terms) + "\n"

    assert ET.tostring(build_vocabulary_xml(text), encoding="unicode") == (
        '<vocabulary><scope level="mondial"><term name="Seuil">Monnaie : des étoffes</term>'
        '<term name="Ressac">(définition non disponible)</term></scope></vocabulary>'
    )


def test_empty_vocabulary_has_no_scope() -> None:
    """Sans terme, la section reste vide."""
    assert ET.tostring(build_vocabulary_xml("[VOCABULAIRE ALTEIR]\n"), encoding="unicode") == "<vocabulary />"
