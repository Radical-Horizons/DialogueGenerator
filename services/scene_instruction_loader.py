"""Ancrage d'une première rencontre sur la fiche du PNJ (section ``rencontre_initiale``)."""
from __future__ import annotations

from typing import Any, Optional


def extract_rencontre_initiale(character_data: Optional[dict[str, Any]]) -> str:
    """Extrait la section ``rencontre_initiale`` d'une fiche personnage GDD."""
    if not character_data or not isinstance(character_data, dict):
        return ""
    sections = character_data.get("sections")
    if not isinstance(sections, dict):
        return ""
    raw = sections.get("rencontre_initiale")
    if not raw or not str(raw).strip():
        return ""
    return str(raw).strip()


def augment_first_meeting_instructions(
    base_instructions: str,
    *,
    npc_speaker_id: str,
    context_builder: Any,
) -> str:
    """Enrichit les consignes première rencontre avec la référence canonique du PNJ.

    La référence GDD sert d'ancrage (ton, convention d'ouverture) sans être recopiée
    mot pour mot.

    Args:
        base_instructions: Consignes utilisateur / template déjà chargées.
        npc_speaker_id: Nom canonique du PNJ speaker.
        context_builder: ContextBuilder pour lire la fiche GDD.

    Returns:
        Instructions enrichies.
    """
    base = (base_instructions or "").strip()
    if not npc_speaker_id or npc_speaker_id == "PNJ":
        return base
    try:
        character_data = context_builder.get_character_details_by_name(npc_speaker_id)
    except Exception:
        character_data = None
    rencontre = extract_rencontre_initiale(character_data)
    if not rencontre:
        return base
    anchor = (
        "\n\n--- Référence canonique (première rencontre in-game ; ne pas recopier mot pour mot) ---\n"
        f"{rencontre}"
    )
    return f"{base}{anchor}" if base else rencontre
