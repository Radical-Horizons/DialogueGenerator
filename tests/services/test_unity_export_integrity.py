"""Contrôles d'une scène à exporter que le schéma Unity ne fait pas."""
from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any, Dict, List
from unittest.mock import MagicMock

import pytest
from services.batch_validation_service import BatchValidationService
from services.unity_export_integrity import check_export_integrity
from services.unity_export_rendering import (
    UnityExportRefusedError,
    render_deliverable_export,
    render_persisted_export,
)


def _scene(*nodes: Dict[str, Any]) -> Dict[str, Any]:
    return {"schemaVersion": "1.2.0", "nodes": list(nodes)}


def _node(node_id: str = "START", **extra: Any) -> Dict[str, Any]:
    return {"id": node_id, "line": "Bonjour", "speaker": "PNJ", **extra}


def _choice(**extra: Any) -> Dict[str, Any]:
    return {"choiceId": "c1", "text": "Oui", "targetNode": "END", **extra}


def _codes(document: Dict[str, Any]) -> List[str]:
    return [issue.code for issue in check_export_integrity(document).errors]


def _warnings(document: Dict[str, Any]) -> Dict[str, str]:
    return {issue.code: issue.message for issue in check_export_integrity(document).warnings}


@pytest.fixture
def stored(tmp_path: Path) -> Any:
    """Enregistre une scène et rend la configuration qui la lit."""
    config = MagicMock()
    config.get_unity_dialogues_path.return_value = str(tmp_path)

    def _store(document: Dict[str, Any]) -> Any:
        (tmp_path / "scene.json").write_text(json.dumps(document), encoding="utf-8")
        return config

    return _store


def test_a_sound_scene_has_nothing_to_report_and_is_not_modified() -> None:
    document = _scene(
        _node(choices=[_choice(targetNode="node-a", test="Volonté+Rhétorique:8", testFailureNode="node-a")]),
        _node("node-a", nextNode="END"),
        {"id": "END", "line": ""},
    )
    before = copy.deepcopy(document)
    report = check_export_integrity(document)
    assert report.errors == []
    assert "missing_start" not in {issue.code for issue in report.warnings}
    assert document == before


@pytest.mark.parametrize(
    "node, code",
    [
        (_node(nextNode="node-gone"), "missing_target"),
        (_node(choices=[_choice(targetNode="node-gone")]), "missing_target"),
        (_node(choices=[_choice(test="Volonté+Rhétorique:8", testFailureNode="node-gone")]), "missing_target"),
    ],
)
def test_a_dead_link_is_an_error_on_its_reply(node: Dict[str, Any], code: str) -> None:
    report = check_export_integrity(_scene(node))
    assert [(issue.code, issue.node_id) for issue in report.errors] == [(code, "START")]


@pytest.mark.parametrize(
    "node, code",
    [
        (_node(line="  "), "empty_line"),
        (_node(choices=[_choice(text=" ", targetNode="START")]), "empty_linked_choice"),
    ],
)
def test_a_missing_text_is_said_and_the_scene_still_leaves(node: Dict[str, Any], code: str) -> None:
    report = check_export_integrity(_scene(node))
    assert report.errors == []
    assert [(issue.code, issue.node_id) for issue in report.warnings] == [(code, "START")]


def test_two_replies_with_the_same_id_are_one_error() -> None:
    assert _codes(_scene(_node(), _node("node-a"), _node("node-a"))) == ["duplicate_node_id"]


def test_what_the_game_never_reads_is_not_an_error() -> None:
    """Issue d'un test retiré, suite d'une réplique qui a des réponses, réponse où rien n'est écrit."""
    document = _scene(
        _node(
            nextNode="node-gone",
            choices=[_choice(testFailureNode="node-gone"), {"choiceId": "c2", "text": "", "targetNode": "END"}],
        )
    )
    assert _codes(document) == []


def test_warnings_name_the_flags_rewritten() -> None:
    warnings = _warnings(
        _scene(
            _node(
                "node-a",
                consequences={"flag": "MetGrish"},
                choices=[_choice(condition="NOT porte_ouverte", test="Volonté+Rhétorique:8")],
            )
        )
    )
    assert warnings["flags_renamed"] == (
        "2 flags mis au format du jeu dans le fichier : MetGrish → METGRISH, porte_ouverte → PORTE_OUVERTE."
    )
    assert "missing_start" in warnings


def test_a_name_unknown_to_notion_is_an_error_on_each_answer() -> None:
    """Notion fait foi : ni l'ancienne caractéristique, ni la compétence retirée ne partent au jeu."""
    report = check_export_integrity(
        _scene(
            _node(
                choices=[
                    _choice(test="Raison+Rhétorique:8"),
                    _choice(choiceId="c2", test="Volonté+Acrobatie:8"),
                    _choice(choiceId="c3", test="Volonté+Horlogerie:8"),
                ]
            )
        )
    )
    assert {(issue.code, issue.node_id) for issue in report.errors} == {("test_out_of_catalog", "START")}
    assert [issue.message for issue in report.errors] == [
        "Réponse 01 : caractéristique « Raison » absente du GDD. Choisir parmi Puissance, Agilité, Perception, "
        "Intelligence, Créativité, Sociabilité, Technique, Volonté.",
        "Réponse 02 : compétence « Acrobatie » absente du GDD. Au catalogue : Acrobaties.",
        "Réponse 03 : compétence « Horlogerie » absente du GDD. En choisir une au catalogue.",
    ]


def test_a_scene_of_the_old_generator_is_refused(stored: Any) -> None:
    source = Path(__file__).resolve().parents[1] / "fixtures/unity_dialogues/inputs/forgeron-itinerant.json"
    config = stored(json.loads(source.read_text(encoding="utf-8")))
    with pytest.raises(UnityExportRefusedError) as refused:
        render_deliverable_export(config, "scene")
    assert any("« Raison » absente du GDD" in message for message in refused.value.errors)


def test_a_defect_stops_the_delivery_and_a_warning_does_not(stored: Any) -> None:
    config = stored(_scene(_node(choices=[_choice(targetNode="node-gone")])))
    with pytest.raises(UnityExportRefusedError) as refused:
        render_deliverable_export(config, "scene")
    assert refused.value.errors == ["Réponse 01 : mène à une réplique supprimée. La relier ou la délier."]

    config = stored(_scene(_node("node-a")))
    assert render_deliverable_export(config, "scene").validation.warnings


def test_a_schema_error_names_the_answer_as_the_screen_numbers_it(stored: Any) -> None:
    """La première réponse, où rien n'est écrit, ne part pas : la fautive reste la deuxième."""
    unwritten = {"choiceId": "c1", "text": "", "targetNode": "END"}
    config = stored(_scene(_node(choices=[unwritten, _choice(choiceId="c2", test="Raison")])))
    errors = render_persisted_export(config, "scene").validation.errors
    assert len(errors) == 1
    assert errors[0].startswith("Réponse 02 : ")


@pytest.mark.parametrize(
    "document",
    [
        _scene(_node(title="Accueil", choices=[_choice(targetNode="node-gone")])),
        _scene(_node(title="Accueil", line="", choices=[_choice()])),
        _scene(_node(choices=[_choice()])),
        _scene(_node("node-sans-titre")),
    ],
)
def test_a_scene_has_the_same_verdict_alone_and_in_a_batch(stored: Any, document: Dict[str, Any]) -> None:
    config = stored(document)
    alone = render_persisted_export(config, "scene").validation
    batch = BatchValidationService(config_service=config).validate_one("scene", access_allowed=True)
    assert batch.status == ("valid" if alone.is_valid else "invalid")
    assert [issue.message for issue in batch.issues if issue.severity == "error"] == alone.errors
