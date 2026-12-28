"""Le format d'un flag posé est celui du catalogue du jeu, le même à l'écran, au serveur et au schéma.

Vécu jusqu'au 2026-12-28 : le schéma n'admettait que des majuscules, et « Flag posé » refusait tout flag
``Flag_…`` du GDD, que le jeu accepte.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from services.unity_export_normalizer import UNITY_FLAG_ID, normalize_unity_flag_token

ROOT = Path(__file__).resolve().parents[1]
#: ``FlagCatalog.IdFormat`` du projet Unity.
GAME_FORMAT = r"^([A-Z][A-Z0-9_]*|Flag_[a-z0-9_]+)$"


def test_every_copy_is_the_game_format() -> None:
    screen = (ROOT / "frontend/src/store/types/graphState.ts").read_text(encoding="utf-8")
    [on_screen] = re.findall(r"UNITY_FLAG_PATTERN = /(.+)/", screen)
    schema = json.loads((ROOT / "docs/resources/dialogue-format.schema.json").read_text(encoding="utf-8"))
    node = schema["properties"]["nodes"]["items"]["properties"]

    assert on_screen == GAME_FORMAT
    assert UNITY_FLAG_ID.pattern == GAME_FORMAT
    assert node["consequences"]["properties"]["flag"]["pattern"] == GAME_FORMAT


@pytest.mark.parametrize(
    ("raw", "written"),
    [
        ("Flag_lieu_porte_ouverte", "Flag_lieu_porte_ouverte"),
        ("NOT Flag_lieu_porte_ouverte", "NOT Flag_lieu_porte_ouverte"),
        ("CADRAN_EMPORTE", "CADRAN_EMPORTE"),
        ("cadran emporté", "CADRAN_EMPORTE"),
    ],
)
def test_export_keeps_the_case_of_a_flag_the_game_accepts(raw: str, written: str) -> None:
    """Le jeu distingue les majuscules : ``FLAG_LIEU_…`` serait un autre flag que celui des conditions."""
    assert normalize_unity_flag_token(raw) == written
