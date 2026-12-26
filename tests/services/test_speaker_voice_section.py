"""La voix de l'interlocuteur, recopiée hors du budget de contexte."""
from __future__ import annotations

from typing import Optional

import pytest

from core.prompt.prompt_engine import PromptInput
from models.prompt_structure import (
    ContextCategory,
    ContextItem,
    ItemSection,
    PromptMetadata,
    PromptSection,
    PromptStructure,
)
from services.prompt_builder import SPEAKER_VOICE_TICS_RULE, PromptBuilder

_HEADER = "Voix du PNJ Voknir Esh'Maradel — à respecter dans toutes les répliques `line` :\n"


def _sheet(name: str, *sections: ItemSection) -> ContextItem:
    return ContextItem(id=name, name="PNJ 1", sections=list(sections), metadata={"real_name": name})


def _context(*categories: ContextCategory) -> PromptStructure:
    return PromptStructure(
        sections=[
            PromptSection(type="system_prompt", title="S", content="x"),
            PromptSection(type="context", title="C", content="", categories=list(categories)),
        ],
        metadata=PromptMetadata(totalTokens=0, generatedAt="2026-01-01T00:00:00"),
    )


def _voice(context: Optional[PromptStructure], npc: str = "Voknir Esh'Maradel") -> Optional[str]:
    prompt_input = PromptInput(
        user_instructions="", npc_speaker_id=npc, player_character_id="PJ", structured_context=context
    )
    element = PromptBuilder()._build_speaker_voice_section(prompt_input)
    if element is None:
        return None
    text = element.text or ""
    assert text.startswith(_HEADER.replace("Voknir Esh'Maradel", npc))
    assert text.endswith(f"\n\n{SPEAKER_VOICE_TICS_RULE}")
    return text[text.index("\n") + 1 : -len(SPEAKER_VOICE_TICS_RULE) - 2]


def test_the_titled_section_wins_over_fields_that_mention_the_voice() -> None:
    """La section « Voix et style » suffit ; sans elle, les sections qui parlent de sa voix."""
    identity = ItemSection(title="IDENTITÉ", content="Cartographe. Registre : savant.")
    history = ItemSection(title="HISTOIRE", content="Né loin. " + "x " * 80 + "Voix rauque.")
    voice = ItemSection(
        title="Voix et style", content="", raw_content={"Registre": "spatial", "Débit": "lent"}
    )
    other = ContextCategory(type="characters", title="P", items=[_sheet("Uresaïr", voice)])
    place = ContextCategory(type="locations", title="L", items=[_sheet("Voknir Esh'Maradel", voice)])

    titled = ContextCategory(
        type="characters", title="P", items=[*other.items, _sheet("Voknir Esh’Maradel", identity, voice)]
    )
    assert _voice(_context(place, titled)) == "Registre: spatial\nDébit: lent"

    mentions = ContextCategory(
        type="characters", title="P", items=[_sheet("Voknir Esh'Maradel", identity, history)]
    )
    assert _voice(_context(mentions)) == identity.content

    mute = ContextCategory(
        type="characters", title="P", items=[_sheet("Voknir Esh'Maradel", history)]
    )
    assert _voice(_context(mute)) is None
    assert _voice(_context(place, other)) is None
    assert _voice(None) is None


@pytest.mark.parametrize(
    ("text", "kept"),
    [
        ("a" * 1600, "a" * 1600),
        ("a" * 1700, "a" * 1600 + "\n... (extrait)"),
        ("a" * 1300 + "\n" + "b" * 400, "a" * 1300 + "\n... (extrait)"),
        ("a" * 1100 + "\n" + "b" * 600, "a" * 1100 + "\n" + "b" * 499 + "\n... (extrait)"),
    ],
)
def test_a_long_voice_is_cut_at_a_line_end_when_one_is_near(text: str, kept: str) -> None:
    """Un extrait de 1600 caractères au plus, coupé en fin de ligne si elle n'en mange pas trop."""
    sheet = _sheet("Voknir Esh'Maradel", ItemSection(title="VOIX ET STYLE", content=text))

    assert _voice(_context(ContextCategory(type="characters", title="P", items=[sheet]))) == kept
