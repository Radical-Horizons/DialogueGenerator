"""Consignes écrites en dur ou en configuration : elles nomment ce que le prompt contient vraiment."""
from __future__ import annotations

import json
import re
from pathlib import Path

from core.prompt.prompt_engine import PromptInput
from models.dialogue_structure.unity_dialogue_node import UnityDialogueChoiceContent
from services.context_organizer import ContextOrganizer
from services.context_serializer.section_mapper import SectionMapper
from services.prompt_builder import PromptBuilder

CONFIG = Path(__file__).parents[2] / "config"


def _section(name: str, player: str = "Uresaïr") -> str:
    root = PromptBuilder().build_structure(
        PromptInput(user_instructions="Il entre.", npc_speaker_id="Valkazer", player_character_id=player)
    )
    return "".join(root.find(name).itertext())  # type: ignore[union-attr]


def test_the_player_of_the_scene_never_speaks_in_line() -> None:
    """La règle nommait toujours L'Éthérée, même dans une scène jouée par Uresaïr."""
    technical = _section("technical")

    assert "Uresaïr ne doit jamais apparaître comme speaker" in technical
    assert "Éthérée" not in technical
    assert "Voknir" not in technical


def test_settings_and_format_come_before_the_guides() -> None:
    """Un guide décrit parfois un autre format ; il ne l'emporte ni sur lui, ni sur les Réglages."""
    contract = _section("contract")
    order = [
        contract.index(name)
        for name in ("scene_instructions", "author_directives", "output_format", "narrative_guides")
    ]

    assert order == sorted(order)


def test_choice_example_addresses_the_player_as_vous() -> None:
    """L'exemple du schéma disait *[Lui tend la main.]* quand la consigne demande *[Vous …]*."""
    description = UnityDialogueChoiceContent.model_fields["text"].description or ""

    assert re.findall(r"\*\[(\w+)", description)[-1] == "Vous"


def test_opening_prompt_asks_for_a_short_line() -> None:
    """Il demandait un texte « développé » par une fonction ``generate_interaction`` à phases, disparue."""
    prompt = json.loads((CONFIG / "llm_config.json").read_text(encoding="utf-8"))["system_prompt_template"]

    assert "generate_interaction" not in prompt
    assert "doit être développé" not in prompt


def test_default_system_prompt_names_real_tags() -> None:
    """Chaque balise ou rubrique citée existe dans le contexte envoyé."""
    prompt = (CONFIG / "system_prompts" / "default.txt").read_text(encoding="utf-8")
    known = {"speaker_voice", *SectionMapper.SECTION_TAG_MAP.values()}

    assert {"speaker_voice", "voice", "characterization"} <= set(re.findall(r"<(\w+)>", prompt)) <= known
    assert set(re.findall(r"rubrique « ([^»]+) »", prompt)) <= set(ContextOrganizer.SECTION_LABELS.values())
