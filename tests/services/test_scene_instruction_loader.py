"""Tests de l'ancrage d'une première rencontre sur la fiche du PNJ."""
from __future__ import annotations

from services.scene_instruction_loader import extract_rencontre_initiale


def test_extract_rencontre_initiale_from_sections() -> None:
    """Extrait la section rencontre_initiale d'une fiche shard."""
    data = {
        "sections": {
            "rencontre_initiale": "VOKNIR : Oh Théomaque…",
        }
    }
    assert "Théomaque" in extract_rencontre_initiale(data)
