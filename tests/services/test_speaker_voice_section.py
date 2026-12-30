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


def _person(name: str, *sections: ItemSection) -> ContextCategory:
    return ContextCategory(type="characters", title="P", items=[_sheet(name, *sections)])


def test_only_the_speaker_s_own_voice_is_copied() -> None:
    """Ni la voix d'un autre personnage, ni celle d'un lieu de même nom, ni une fiche muette."""
    voice = ItemSection(title="VOIX ET STYLE", content="", raw_content={"Registre de langage": "spatial"})
    mute = ItemSection(title="HISTOIRE", content="", raw_content={"Biographie": "Né loin. Voix rauque."})
    place = ContextCategory(type="locations", title="L", items=[_sheet("Voknir Esh'Maradel", voice)])
    other = _person("Uresaïr", voice)

    both = _context(place, other, _person("Voknir Esh’Maradel", voice))
    assert _voice(both) == "Registre de langage: spatial"
    assert _voice(_context(place, other)) is None
    assert _voice(_context(_person("Voknir Esh'Maradel", mute))) is None
    assert _voice(None) is None


@pytest.mark.parametrize("title", ["", "VOIX ET STYLE", "CONTENU"])
def test_voice_fields_are_read_by_name_whatever_the_organisation(title: str) -> None:
    """Hors organisation narrative, la fiche n'a pas de rubrique « Voix et style » : la voix disparaissait."""
    raw = {
        "Nom": "Voknir Esh'Maradel",
        "Biographie": "Né loin.",
        "Voix et présence physique": "Rauque.",
        "Expressions courantes (extrait)": "« Le prix est fixé. »",
        "Exemples de dialogues additionnels": "« Entrez. »",
        "Registre de langage du personnage": "Bref.",
        "Pronoms (pour dialogues)": "il/lui",
    }

    voice = _voice(_context(_person("Voknir Esh'Maradel", ItemSection(title=title, content="", raw_content=raw))))

    assert voice is not None
    assert [line.split(":")[0] for line in voice.split("\n\n")] == [
        "Pronoms (pour dialogues)",
        "Registre de langage du personnage",
        "Exemples de dialogues additionnels",
        "Expressions courantes (extrait)",
        "Voix et présence physique",
    ]


def test_a_long_field_leaves_room_for_the_others() -> None:
    """Valkazer : 4 000 caractères de présence physique mangeaient tout le bloc (2026-12-30)."""
    raw = {
        "Voix et présence physique": "rauque " * 600,
        "Registre de langage du personnage": "bref " * 140,
        "Exemples de dialogues": "réplique " * 300,
        "Expressions courantes": "maxime " * 120,
    }

    voice = _voice(_context(_person("Voknir Esh'Maradel", ItemSection(title="V", content="", raw_content=raw))))

    assert voice is not None
    assert voice.count("bref") == 140 and voice.count("maxime") == 120
    assert voice.count("réplique") > 100 and voice.count("rauque") > 100
    assert voice.count("(extrait)") == 2
    assert len(voice) <= 4010
