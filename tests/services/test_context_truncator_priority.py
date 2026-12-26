"""Tests troncature contexte avec fiche PNJ protégée."""
from __future__ import annotations

from services.context_truncator import cap_context_text_to_budget


def _sample_gdd_text() -> str:
  """Contexte minimal deux personnages + lieu."""
  return (
      "--- CONTEXTE GÉNÉRAL DE LA SCÈNE ---\n\n"
      "--- CHARACTERS ---\n"
      "--- Voknir Esh'Maradel ---\n"
      "--- VOIX ET STYLE ---\n"
      "Registre cartographe spatial.\n\n"
      "--- Uresaïr ---\n"
      "--- VOIX ET STYLE ---\n"
      "Maîtresse des Intervalles " + ("temps " * 5000) + "\n\n"
      "--- LOCATIONS ---\n"
      "--- Plis d'ossements ---\n"
      "Lieu sombre.\n"
  )


def test_cap_context_preserves_npc_speaker_block() -> None:
    """La fiche du PNJ speaker survit à la troncature même si le PJ est énorme."""
    text = _sample_gdd_text()
    capped = cap_context_text_to_budget(
        text,
        200,
        protect_entity_names=["Voknir Esh'Maradel"],
        all_entity_names=["Voknir Esh'Maradel", "Uresaïr"],
    )
    assert "Voknir Esh'Maradel" in capped
    assert "Registre cartographe spatial" in capped
    assert "tronqué" in capped or capped != text


def test_character_order_npc_first_in_enrich() -> None:
    """PNJ speaker avant PJ dans la sélection fusionnée."""
    from models.context_selection import ContextSelection
    from constants import PlayableCharacters
    from services.scene_dramatis import (
        SceneDramatis,
        enrich_context_selections_for_scene,
    )

    dramatis = SceneDramatis(
        player_character_id=PlayableCharacters.URESAIR,
        npc_speaker_id="Voknir Esh'Maradel",
    )
    ctx = ContextSelection(
        characters_full=[PlayableCharacters.URESAIR, "Voknir Esh'Maradel"],
    )
    enriched = enrich_context_selections_for_scene(
        ctx,
        dramatis,
    )
    service = enriched.to_service_dict()
    chars = service.get("characters") or []
    modes = service.get("_element_modes", {}).get("characters", {})
    assert chars[0] == "Voknir Esh'Maradel"
    assert modes.get("Voknir Esh'Maradel") == "full"
    assert modes.get(PlayableCharacters.URESAIR) == "excerpt"


def test_the_cut_falls_after_the_protected_block() -> None:
    """Fiche protégée d'abord, puis les autres personnages et les lieux jusqu'au plafond."""
    text = _sample_gdd_text()
    names = ["Voknir Esh'Maradel", "Uresaïr"]

    protected_player = cap_context_text_to_budget(
        text.replace("temps " * 5000, "temps " * 40),
        115,
        protect_entity_names=["Uresaïr"],
        all_entity_names=names,
    )
    head, rest = protected_player.split("--- Uresaïr ---")
    assert head.endswith("--- CHARACTERS ---\n")
    assert rest.index("temps temps") < rest.index("--- Voknir Esh'Maradel ---")
    assert protected_player.endswith("\n... (contexte tronqué)")

    too_big = cap_context_text_to_budget(
        text, 200, protect_entity_names=["Uresaïr"], all_entity_names=names
    )
    assert too_big == cap_context_text_to_budget(text, 200)
    unknown = cap_context_text_to_budget(
        text, 200, protect_entity_names=["Inconnue"], all_entity_names=names
    )
    assert unknown == cap_context_text_to_budget(text, 200)
