"""Une seule définition de « c'est le même nom » (dette technique, décembre 2026)."""
from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

from services.context_field_cache import get_context_field_cache
from services.gdd_context_refresh import clear_gdd_runtime_caches
from services.lore_contradiction_validator import LoreGddFact, find_explicit_contradictions
from services.scene_dramatis import is_forbidden_npc
from services.template_suggestion_service import load_gdd_flag_noms
from services.text_folding import comparable_name


@pytest.mark.parametrize(
    "written",
    ["L'Éthérée", "L’Éthérée", "l‘ethérée", " L'E\u0301the\u0301re\u0301e ", "L’\u00a0Éthérée".replace("\u00a0", "")],
)
def test_comparable_name_ignores_accents_case_and_typographic_apostrophes(written: str) -> None:
    assert comparable_name(written) == "l'etheree"


def test_typographic_apostrophe_does_not_let_a_forbidden_npc_through() -> None:
    """« L’Éthérée » est ce que tape un traitement de texte, « L'Éthérée » ce que dit le code."""
    assert is_forbidden_npc("L'Éthérée") == is_forbidden_npc("L’Éthérée")


@pytest.mark.parametrize("name", ["Ombre", "Uresaïr", "L’Éthérée"])
def test_lore_contradiction_is_found_for_accented_names(name: str) -> None:
    fact = LoreGddFact(entity_name=name, category="characters", gdd_path="p", vitality="alive")
    text = f"On raconte que {name} est décédé depuis l'hiver.".lower()

    found = find_explicit_contradictions({"START": text}, [fact])

    assert [(node_id, hit.entity_name) for node_id, hit, _ in found] == [("START", name)]


def test_flag_names_follow_the_file_rewritten_by_a_sync(tmp_path: Path) -> None:
    flags = tmp_path / "Flags.json"
    flags.write_text(json.dumps([{"Nom": "Ancien"}]), encoding="utf-8")
    assert list(load_gdd_flag_noms(flags)) == ["Ancien"]

    flags.write_text(json.dumps([{"Nom": "Nouveau"}]), encoding="utf-8")
    os.utime(flags, ns=(1, 1))

    assert list(load_gdd_flag_noms(flags)) == ["Nouveau"]


def test_gdd_sync_drops_the_detected_context_fields() -> None:
    cache = get_context_field_cache()
    cache.set("character", {"Nom": {}})

    clear_gdd_runtime_caches()

    assert cache.get("character") is None
