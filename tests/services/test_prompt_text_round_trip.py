"""Le modèle lit le texte de l'auteur et du GDD tel qu'il est écrit, échappé une seule fois.

Défaut corrigé (2026-12-24) : le texte était échappé à la main puis par ElementTree ; le modèle
lisait ``&amp;gt;`` pour un ``>``, et chaque fiche à balises coûtait des tokens en plus.
"""
from __future__ import annotations

import xml.etree.ElementTree as ET
from types import SimpleNamespace
from typing import Any, Optional

import pytest

from core.prompt.prompt_engine import PromptEngine, PromptInput
from models.prompt_structure import (
    ContextCategory,
    ContextItem,
    ItemSection,
    PromptMetadata,
    PromptSection,
    PromptStructure,
)
from services.context_serializer import ContextSerializer
from services.prompt_builder import PromptBuilder
from services.prompt_reference_xml import build_narrative_guides_xml, build_vocabulary_xml
from utils.xml_utils import create_xml_document

MARKUP = '> "non" & <part> ; lit &amp; ; <td>x</td> ; a?b=1&c=2'
"""Tout ce qu'un double échappement abîme, entité déjà écrite dans la source comprise."""


def _context(*sections: ItemSection) -> PromptStructure:
    """Contexte d'une fiche dont le nom porte lui aussi du balisage."""
    item = ContextItem(id="PNJ_1", name="PNJ 1", sections=list(sections), metadata={"name": f"Nom {MARKUP}"})
    return PromptStructure(
        sections=[
            PromptSection(
                type="context",
                title="CONTEXTE",
                content="",
                categories=[ContextCategory(type="characters", title="CHARACTERS", items=[item])],
            )
        ],
        metadata=PromptMetadata(totalTokens=0, generatedAt="2026-12-24T00:00:00"),
    )


def _prompt(structured_context: Optional[PromptStructure] = None, **options: Any) -> ET.Element:
    """Prompt final d'une génération, relu comme le ferait un lecteur XML."""
    serializer = ContextSerializer()
    context_builder = SimpleNamespace(
        _context_serializer=serializer, serialize_context_to_text=serializer.serialize_to_text
    )
    engine = PromptEngine(
        system_prompt_template="système", prompt_builder=PromptBuilder(context_builder=context_builder)  # type: ignore[arg-type]
    )
    built = engine.build_prompt(
        PromptInput(
            **{"user_instructions": MARKUP, "npc_speaker_id": "PNJ 1", "structured_context": structured_context, **options}
        )
    )
    return ET.fromstring(built.raw_prompt)


def test_author_texts_are_read_back_exactly() -> None:
    """Consigne, directives, règles et flags : ce que l'auteur a tapé."""
    root = _prompt(
        _context(ItemSection(title="IDENTITÉ", content="x")),
        author_profile=MARKUP,
        game_rules=MARKUP,
        in_game_flags=[{"id": "FLAG", "value": MARKUP}],
    )

    assert root.findtext("scene_instructions") == MARKUP
    assert root.findtext("contract/author_directives") == MARKUP
    assert root.findtext("contract/game_rules") == MARKUP
    assert root.findtext("context/in_game_flags") == f"[FLAGS IN-GAME] FLAG={MARKUP}"


@pytest.mark.parametrize(
    "section",
    [
        ItemSection(title="ANECDOTES", content=MARKUP),
        ItemSection(title="ANECDOTES", content="", raw_content={"Rumeur": MARKUP}),
        ItemSection(title="ANECDOTES", content="", raw_content=[MARKUP]),
        ItemSection(title="", content="", raw_content={"Rumeur": MARKUP}),
        ItemSection(title="INFORMATIONS", content=f"Rumeur: {MARKUP}"),
    ],
    ids=["texte", "dictionnaire", "liste", "sans-titre", "informations"],
)
def test_gdd_text_and_name_are_read_back_exactly(section: ItemSection) -> None:
    """Chaque forme de section d'une fiche, et le nom porté en attribut."""
    character = _prompt(_context(section)).find("context/characters/character")

    assert character is not None
    assert character.get("name") == f"Nom {MARKUP}"
    assert MARKUP in [(element.text or "").strip() for element in character.iter()]


def test_generic_section_title_is_read_back_exactly() -> None:
    """Le titre d'une section sans balise à elle part en attribut."""
    title = f"Notes {MARKUP}"
    root = _prompt(_context(ItemSection(title=title, content="x")))

    assert title in [element.get("title") for element in root.iter()]


def test_flat_context_over_budget_is_read_back_exactly() -> None:
    """Hors budget, le contexte part à plat : même texte."""
    long_text = "\n".join([MARKUP] * 400)
    root = _prompt(_context(ItemSection(title="ANECDOTES", content=long_text)), max_context_tokens=2000)

    flat = root.findtext("context/gdd_context")
    assert flat is not None and flat.count(MARKUP) > 10


def test_guides_and_vocabulary_are_read_back_exactly() -> None:
    """Guides narratifs et termes du vocabulaire, nom en attribut compris."""
    guides_section = build_narrative_guides_xml({"narrative_guide": MARKUP})
    vocabulary = build_vocabulary_xml([{"term": "R&D <x>", "definition": MARKUP, "popularité": "Mondialement"}])
    assert guides_section is not None and vocabulary is not None
    guides = ET.fromstring(create_xml_document(guides_section))
    term = ET.fromstring(create_xml_document(vocabulary)).find("scope/term")

    assert guides.findtext("narrative_guide") == MARKUP
    assert term is not None and (term.get("name"), term.text) == ("R&D <x>", MARKUP)


def test_control_characters_never_break_the_prompt() -> None:
    """Un caractère de contrôle collé dans une consigne est retiré : ElementTree le laisserait passer."""
    root = _prompt(user_instructions="Avant\x00\x0b\x1f après\tfin")

    assert root.findtext("scene_instructions") == "Avant après\tfin"
