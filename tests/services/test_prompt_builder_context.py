"""Section ``<context>`` du prompt : forme choisie selon le budget, flags en tête (texte exact envoyé au modèle)."""
from __future__ import annotations

import xml.etree.ElementTree as ET
from types import SimpleNamespace
from typing import Any, Dict, Optional

import pytest

from core.prompt.prompt_engine import PromptInput
from models.prompt_structure import ContextCategory, ContextItem, ItemSection, PromptMetadata, PromptSection, PromptStructure
from services.context_serializer.context_serializer import ContextSerializer
from services.prompt_builder import PromptBuilder

FLAGS = [{"id": "PONT_COUPE", "value": True}, {"id": "EFFORT", "value": 2}]
FLAGS_XML = "<in_game_flags>[FLAGS IN-GAME] PONT_COUPE=true, EFFORT=2</in_game_flags>"


def _fiche(raw_content: Dict[str, Any]) -> PromptStructure:
    """Contexte d'une seule fiche, tel que le ``ContextBuilder`` le rend."""
    item = ContextItem(
        id="1", name="PNJ 1", sections=[ItemSection(title="", content="", raw_content=raw_content)],
        metadata={"name": "La Veilleuse"},
    )
    section = PromptSection(
        type="context", title="CONTEXTE", content="",
        categories=[ContextCategory(type="characters", title="CHARACTERS", items=[item])],
    )
    return PromptStructure(
        sections=[section], metadata=PromptMetadata(totalTokens=0, generatedAt="2026-12-26T00:00:00")
    )


def _context(structured_context: Optional[PromptStructure], **options: Any) -> Optional[str]:
    """XML de la section, ou ``None`` si elle ne part pas."""
    serializer = ContextSerializer()
    context_builder: Any = SimpleNamespace(
        _context_serializer=serializer,
        serialize_context_to_text=serializer.serialize_to_text,
        locations=[{"Nom": "Phare du Détroit", "notion_page_id": "10000000-0000-4000-8000-000000000001"}],
    )
    element = PromptBuilder(context_builder=context_builder)._build_context_section(
        PromptInput(user_instructions="x", npc_speaker_id="PNJ 1", structured_context=structured_context, **options)
    )
    return None if element is None else ET.tostring(element, encoding="unicode")


@pytest.mark.parametrize("budget", [None, 40000], ids=["sans-plafond", "sous-le-plafond"])
def test_fiches_that_fit_go_one_tag_per_field(budget: Optional[int]) -> None:
    """Sous le plafond : une balise par champ, les flags avant les fiches."""
    assert _context(_fiche({"Rumeur": "Elle ne dort jamais."}), max_context_tokens=budget, in_game_flags=FLAGS) == (
        f"<context>{FLAGS_XML}"
        '<characters><character name="La Veilleuse"><rumeur>Elle ne dort jamais.</rumeur></character></characters>'
        "</context>"
    )


def test_tags_alone_over_the_budget_send_the_same_text_flat() -> None:
    """Le texte tient, ses balises non : mêmes lignes à plat, rien de coupé, flags toujours en tête."""
    fields = {f"Champ numéro {i}": f"v{i}" for i in range(60)}

    flat = _context(_fiche(fields), max_context_tokens=800, in_game_flags=FLAGS)

    assert flat is not None and flat.startswith(f"<context>{FLAGS_XML}<gdd_context>")
    assert "\n".join(f"{name}: {value}" for name, value in fields.items()) in flat
    assert "extrait" not in flat


def test_place_alone_goes_under_its_gdd_name() -> None:
    """Sans fiches : le lieu et le sous-lieu, nommés, après les flags."""
    place = {"lieu": "10000000-0000-4000-8000-000000000001", "sous_lieu": "La lanterne"}

    assert _context(None, scene_location=place, in_game_flags=FLAGS) == (
        f"<context>{FLAGS_XML}<location>Lieu : Phare du Détroit\nSous-Lieu : La lanterne</location></context>"
    )
    assert _context(None, scene_location={"sous_lieu": "La lanterne"}) == (
        "<context><location>Lieu : Non spécifié\nSous-Lieu : La lanterne</location></context>"
    )


def test_nothing_to_say_sends_no_section() -> None:
    """Ni fiche ni lieu : pas de section, même avec des flags."""
    assert _context(None, in_game_flags=FLAGS) is None
