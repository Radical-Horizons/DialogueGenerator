"""Flags du GDD dans le catalogue : conversion, doublons, priorité sur le CSV, relecture."""
from __future__ import annotations

import csv
import io
import json
import os
from pathlib import Path
from typing import Any

import pytest

from scripts.generate_unity_catalogs_from_gdd import FLAG_COLUMNS, flag_rows
from services.dialogue_flag_reference_validation_service import DialogueFlagReferenceValidationService
from services.flag_catalog_service import FlagCatalogService
from services.gdd_flag_definitions import flag_definitions_from_gdd
from services.gdd_system_pages import GddSystemPagesReader

CSV_HEADER = ",".join(FLAG_COLUMNS)


def _fiche(name: str, **values: str) -> dict[str, Any]:
    return {"Nom": name, "values": {"Statut": "Défini", **values}}


ENUM = _fiche("Flag_lieu_krypte_acces", **{
    "ID": "FLAG10", "Portée": "Lieu", "Type de valeur": "enum",
    "Valeurs enum": "FERMÉ\nENTROUVERT\nOUVERT", "Description narrative": "Accès à la Krypte.",
})
COUNTER = _fiche("Compteur_verses", **{"Type de valeur": "compteur", "Min": "0", "Max": "4"})


@pytest.fixture
def gdd(tmp_path: Path) -> Path:
    """Dossier GDD et CSV Unity à deux flags, dont un aussi défini par le GDD."""
    (tmp_path / "Flags.json").write_text(json.dumps([ENUM, COUNTER]), encoding="utf-8")
    (tmp_path / "FlagCatalog.csv").write_text(
        f"{CSV_HEADER}\nCADRAN_EMPORTE,bool,Item,Cadran,,false,,false,,,,\n"
        "Compteur_verses,int,Stat,Vieux libellé,,0,,false,,0,99,\n",
        encoding="utf-8",
    )
    return tmp_path


def _catalog(gdd: Path) -> FlagCatalogService:
    return FlagCatalogService(gdd / "FlagCatalog.csv", GddSystemPagesReader(gdd))


def test_an_enum_keeps_its_states_in_order_and_starts_on_the_first() -> None:
    [definition] = flag_definitions_from_gdd([ENUM])

    assert definition["type"] == "string"
    assert definition["enumValues"] == ["FERMÉ", "ENTROUVERT", "OUVERT"]
    assert definition["defaultValue"] == "FERMÉ"
    assert definition["label"] == "Lieu krypte acces"


@pytest.mark.parametrize(
    "unusable",
    [
        _fiche("Flag_sans_type"),
        _fiche("Flag_archive", **{"Type de valeur": "bool", "Statut": "Archivé"}),
        _fiche("Flag_enum_vide", **{"Type de valeur": "enum"}),
        _fiche("Flag_camp_[id_allié]", **{"Type de valeur": "bool"}),
    ],
)
def test_a_record_the_game_cannot_use_is_left_out(unusable: dict[str, Any]) -> None:
    assert flag_definitions_from_gdd([unusable]) == []


def test_a_duplicated_name_keeps_the_latest_defined_record(caplog: pytest.LogCaptureFixture) -> None:
    def version(number: str, status: str, states: str) -> dict[str, Any]:
        return _fiche("Flag_x", **{"ID": number, "Statut": status, "Type de valeur": "enum", "Valeurs enum": states})

    records = [version("FLAG12", "Défini", "B"), version("FLAG9", "Défini", "A"), version("FLAG99", "À définir", "C")]

    [kept] = flag_definitions_from_gdd(records)

    assert kept["enumValues"] == ["B"]
    assert "Flag_x" in caplog.text


def test_the_gdd_wins_over_the_csv_and_each_flag_says_if_unity_knows_it(gdd: Path) -> None:
    flags = {flag["id"]: flag for flag in _catalog(gdd).load_definitions()}

    assert set(flags) == {"Flag_lieu_krypte_acces", "Compteur_verses", "CADRAN_EMPORTE"}
    assert flags["Compteur_verses"]["maxValue"] == 4
    assert {name for name, flag in flags.items() if not flag["inUnity"]} == {"Flag_lieu_krypte_acces"}


def test_a_notion_sync_shows_without_a_restart(gdd: Path) -> None:
    catalog = _catalog(gdd)
    before = catalog.load_definitions()
    assert catalog.load_definitions() is before

    flags = gdd / "Flags.json"
    flags.write_text(json.dumps([COUNTER]), encoding="utf-8")
    os.utime(flags, ns=(1, 1))

    assert "Flag_lieu_krypte_acces" not in {flag["id"] for flag in catalog.load_definitions()}


def test_a_scene_using_a_flag_unity_ignores_is_warned(gdd: Path) -> None:
    atom = {"kind": "flag_enum", "flagId": "Flag_lieu_krypte_acces", "operator": "=", "value": "OUVERT"}
    document = {
        "dialogueFlags": [{"flagId": "Flag_lieu_krypte_acces", "type": "enum", "initialValue": "FERMÉ"}],
        "nodes": [{"id": "START", "visibilityConditions": {"combinator": "AND", "items": [atom]}}],
    }

    result = DialogueFlagReferenceValidationService(_catalog(gdd)).analyze_document(document)

    assert [(w.flag_id, w.kind) for w in result.warnings] == [("Flag_lieu_krypte_acces", "not_in_unity")]


def test_generated_rows_read_back_as_the_same_flags(tmp_path: Path) -> None:
    """Le CSV donné à Unity dit la même chose que la fiche."""
    definitions = flag_definitions_from_gdd([ENUM, COUNTER])
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=list(FLAG_COLUMNS))
    writer.writeheader()
    writer.writerows(flag_rows(definitions, []))
    path = tmp_path / "FlagCatalog.csv"
    path.write_text(buffer.getvalue(), encoding="utf-8")

    read_back = {flag["id"]: flag for flag in FlagCatalogService(path).load_definitions()}

    for definition in definitions:
        for key in ("type", "category", "label", "description", "defaultValue", "enumValues", "minValue", "maxValue"):
            assert read_back[definition["id"]][key] == definition[key], key
