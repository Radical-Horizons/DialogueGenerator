"""Lecteur des pages système du GDD."""
from __future__ import annotations

import json
import os
from pathlib import Path

from services.gdd_system_pages import CORE_SYSTEM, FLAGS, GAME_DESIGN, GAME_SYSTEMS, GddSystemPagesReader


def test_reads_monoliths_and_folder_absent_is_empty(mini_gdd_root: Path) -> None:
    """Fichiers et dossier lus ; ``Rappel_du_Core_System`` absent = catégorie vide."""
    pages = GddSystemPagesReader(mini_gdd_root).load()

    assert {key: len(items) for key, items in pages.items()} == {
        FLAGS: 90, GAME_DESIGN: 1, CORE_SYSTEM: 0, GAME_SYSTEMS: 1,
    }


def test_cache_follows_file_changes(mini_gdd_root: Path) -> None:
    """Même objet tant que rien ne bouge, relecture dès qu'un fichier change ou apparaît."""
    reader = GddSystemPagesReader(mini_gdd_root)
    first = reader.load()
    assert reader.load() is first

    path = mini_gdd_root / "Flags.json"
    path.write_text(json.dumps([{"Nom": "Seul"}]), encoding="utf-8")
    os.utime(path, (1, 1))
    assert [r["Nom"] for r in reader.load()[FLAGS]] == ["Seul"]

    (mini_gdd_root / "Rappel_du_Core_System.json").write_text('{"Nom": "Rappel"}', encoding="utf-8")
    assert [r["Nom"] for r in reader.load()[CORE_SYSTEM]] == ["Rappel"]


def test_unreadable_file_is_an_empty_category(mini_gdd_root: Path) -> None:
    """Un JSON cassé ne fait pas tomber les autres pages."""
    (mini_gdd_root / "Flags.json").write_text("{", encoding="utf-8")

    pages = GddSystemPagesReader(mini_gdd_root).load()

    assert pages[FLAGS] == [] and len(pages[GAME_DESIGN]) == 1
