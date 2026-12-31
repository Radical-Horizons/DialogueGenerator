"""Un extrait coupe chaque champ à sa limite ; ce qu'une recherche a choisi reste entier."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict

import pytest

from core.context.context_builder import ContextBuilder
from models.context_selection import SectionFilters
from models.prompt_structure import CHOSEN_PASSAGES

CONFIG_PATH = Path(__file__).parents[2] / "context_config.json"
VOICE_LIMIT = 1200
LONG = " ".join(f"mot{i}" for i in range(1000))


@pytest.fixture
def builder(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> ContextBuilder:
    """Un personnage aux sections trop longues pour un extrait, avec la vraie configuration."""
    monkeypatch.setenv("GDD_DISK_CACHE", "false")
    folder = tmp_path / "GDD_categories" / "personnages"
    folder.mkdir(parents=True)
    record = {
        "Nom": "Korga",
        "notion_page_id": "30000000-0000-4000-8000-000000000002",
        "values": {"Occupation": "Gardienne"},
        "sections": {"voix_et_pre_sence": LONG, "biographie": "Née sur la côte."},
        "section_titles": {"voix_et_pre_sence": "Voix et présence", "biographie": "Biographie"},
    }
    (folder / "korga.json").write_text(json.dumps(record, ensure_ascii=False), encoding="utf-8")
    context_builder = ContextBuilder(
        config_file_path=CONFIG_PATH, gdd_categories_path=tmp_path / "GDD_categories", gdd_import_path=tmp_path
    )
    context_builder.load_gdd_files()
    return context_builder


def fields(builder: ContextBuilder, mode: str, **options: Any) -> Dict[str, str]:
    """Champs rendus de la fiche, par libellé."""
    structure = builder.build_context_json(
        {"characters": ["Korga"]}, "", element_modes={"characters": {"Korga": mode}}, **options
    )
    item = (structure.sections[0].categories or [])[0].items[0]
    return {label: value for section in item.sections for label, value in (section.raw_content or {}).items()}


def test_an_excerpt_cuts_each_field_at_its_limit(builder: ContextBuilder) -> None:
    """La coupe lisait ``content``, toujours vide : un « extrait » partait entier (2026-12-30)."""
    voice = fields(builder, "excerpt")["Voix et présence (extrait)"]

    assert voice.startswith("mot0 mot1 ")
    assert VOICE_LIMIT * 0.8 < len(voice) <= VOICE_LIMIT
    cut, _, mark = voice.partition(" … ")
    assert mark == "(extrait)" and cut.split()[-1] in LONG.split()
    assert fields(builder, "full")["Voix et présence"] == LONG


def test_chosen_sections_are_never_cut(builder: ContextBuilder) -> None:
    """Les sections et passages choisis par la recherche de fiches partent aussi en mode extrait."""
    filters = SectionFilters(include=["sections.biographie", "sections.voix_et_pre_sence"])
    rendered = fields(builder, "excerpt", section_filters={"characters": {"Korga": filters}})

    assert rendered["Voix et présence (extrait)"] == LONG


def test_a_removed_section_leaves_the_others_at_their_limit(builder: ContextBuilder) -> None:
    """Retirer une section ne choisit pas les autres : l'extrait reste un extrait."""
    filters = SectionFilters(exclude=["values.Occupation"])
    rendered = fields(builder, "excerpt", section_filters={"characters": {"Korga": filters}})

    assert len(rendered["Voix et présence (extrait)"]) <= VOICE_LIMIT


def test_only_chosen_passages_are_marked_for_the_budget(builder: ContextBuilder) -> None:
    """Le partage du budget reconnaît les passages choisis ; une fiche rendue entière n'en porte plus."""

    def marked(passage: str) -> Any:
        path = "sections.biographie"
        filters = SectionFilters(include=["Nom", path], passages={path: [passage]})
        structure = builder.build_context_json(
            {"characters": ["Korga"]},
            "",
            element_modes={"characters": {"Korga": "excerpt"}},
            section_filters={"characters": {"Korga": filters}},
        )
        item = (structure.sections[0].categories or [])[0].items[0]
        return (item.metadata or {}).get(CHOSEN_PASSAGES)

    assert marked("Née sur la côte.") == ["Biographie (extrait)"]
    assert marked("Un texte que la fiche ne contient plus.") is None
