"""Registre de langage d'un personnage dans son extrait habituel, sous ses deux noms de section."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict

import pytest

from core.context.context_builder import ContextBuilder
from services.context_field_manager import ContextFieldManager
from services.context_organizer import _ORGANIZE_JSON_CACHE, ContextOrganizer
from services.gdd_context_precompile import SCHEMA_VERSION

LONG_NAME = "registre_de_langage_du_personnage"
SHORT_NAME = "registre_de_langage"
PHRASE = "Phrases brèves, jamais de question."
CONFIG_PATH = Path(__file__).parents[2] / "context_config.json"


def rendered(root: Path, section: str, **options: Any) -> Dict[str, Any]:
    """Extrait d'un personnage dont le registre est rangé sous ``section``, avec la vraie configuration."""
    folder = root / "GDD_categories" / "personnages"
    folder.mkdir(parents=True)
    record = {
        "Nom": "Korga",
        "notion_page_id": "30000000-0000-4000-8000-000000000001",
        "values": {"Occupation": "Gardienne"},
        "sections": {section: PHRASE},
    }
    (folder / "korga.json").write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
    builder = ContextBuilder(
        config_file_path=CONFIG_PATH, gdd_categories_path=root / "GDD_categories", gdd_import_path=root
    )
    builder.load_gdd_files()
    _ORGANIZE_JSON_CACHE.clear()
    structure = builder.build_context_json(
        {"characters": ["Korga"]}, "", element_modes={"characters": {"Korga": "excerpt"}}, **options
    ).model_dump(mode="json")
    structure["metadata"].pop("generatedAt")
    return structure


def test_both_section_names_render_the_same_excerpt(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """29 fiches sur 87 rangent leur registre sous le nom court : il manquait à leur extrait."""
    monkeypatch.setenv("GDD_DISK_CACHE", "false")
    long_name = rendered(tmp_path / "long", LONG_NAME)
    short_name = rendered(tmp_path / "court", SHORT_NAME)

    assert PHRASE in json.dumps(short_name, ensure_ascii=False)
    assert json.loads(json.dumps(short_name).replace(SHORT_NAME, LONG_NAME)) == long_name


@pytest.mark.parametrize("section", [LONG_NAME, SHORT_NAME])
def test_register_follows_the_dialogue_type_option(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, section: str
) -> None:
    """Même condition sous les deux noms : absent quand le type de dialogue est coupé."""
    monkeypatch.setenv("GDD_DISK_CACHE", "false")

    assert PHRASE not in json.dumps(rendered(tmp_path, section, include_dialogue_type=False), ensure_ascii=False)


def test_both_section_names_share_their_rules() -> None:
    """Libellé, troncature et rang essentiel identiques ; l'ancien cache précompilé ne sert plus."""
    config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    rules = {
        field["path"].removeprefix("sections."): {key: value for key, value in field.items() if key != "path"}
        for fields in config["character"].values()
        for field in fields
    }
    limits = ContextFieldManager(config, None).get_excerpt_truncation_map("character")  # type: ignore[arg-type]
    essential = ContextOrganizer.ESSENTIAL_CONTEXT_FIELDS["character"]

    assert rules[SHORT_NAME] == rules[LONG_NAME]
    assert limits[f"sections.{SHORT_NAME}"] == limits[f"sections.{LONG_NAME}"]
    assert {f"sections.{SHORT_NAME}", f"sections.{LONG_NAME}"} <= set(essential)
    assert SCHEMA_VERSION >= 5
