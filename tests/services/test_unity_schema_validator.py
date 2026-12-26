"""Validation contre le schéma du jeu, celui du dépôt."""

import json
from pathlib import Path
from typing import Any, Iterator

import pytest

from services import unity_schema_validator
from services.unity_schema_validator import load_unity_schema, validate_unity_json_structured


def _document(**choice: Any) -> dict[str, Any]:
    """Scène de deux répliques ; ``choice`` complète ou remplace les champs de sa réponse."""
    reply = {"choiceId": "choice_1", "text": "Accepter", "targetNode": "node-fin"} | choice
    return {
        "schemaVersion": "1.2.0",
        "nodes": [
            {
                "id": "node-start",
                "speaker": "PNJ",
                "line": "Bonjour.",
                "choices": [{key: value for key, value in reply.items() if value is not None}],
            },
            {"id": "node-fin", "line": "Adieu."},
        ],
    }


@pytest.fixture
def schema_path(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[Path]:
    """Emplacement de schéma à soi ; le vrai schéma est relu ensuite."""
    path = tmp_path / "schema.json"
    monkeypatch.setattr(unity_schema_validator, "_SCHEMA_PATH", path)
    load_unity_schema.cache_clear()
    yield path
    load_unity_schema.cache_clear()


def test_repository_schema_is_found() -> None:
    """Le chemin du schéma suit le module quand on le déplace."""
    schema = load_unity_schema()
    assert schema["required"] == ["schemaVersion", "nodes"]
    assert schema["version"]


def test_valid_document_passes() -> None:
    """Un document complet n'a aucune erreur."""
    assert validate_unity_json_structured(_document()) == (True, [])


def test_missing_schema_version_is_refused() -> None:
    """La version du format est obligatoire."""
    document = _document()
    del document["schemaVersion"]
    valid, errors = validate_unity_json_structured(document)
    assert not valid
    assert "schemaVersion" in errors[0]["message"]


def test_missing_choice_id_has_its_own_code() -> None:
    """Une réponse sans identifiant est refusée, à son emplacement."""
    valid, errors = validate_unity_json_structured(_document(choiceId=None))
    assert not valid
    assert [(error["code"], error["path"]) for error in errors] == [("missing_choice_id", "nodes.0.choices.0")]


def test_unreadable_test_is_explained_without_regex() -> None:
    """Une compétence mal écrite se dit en clair, pas par le motif du schéma."""
    valid, errors = validate_unity_json_structured(_document(test="Raison+Déplacement silencieux:9"))
    assert not valid
    assert (errors[0]["code"], errors[0]["path"]) == ("schema_pattern_test", "nodes.0.choices.0.test")
    assert "Attribut+Compétence:DD" in errors[0]["message"]
    assert "Déplacement silencieux" in errors[0]["message"]
    assert "^" not in errors[0]["message"]


def test_missing_schema_never_validates(schema_path: Path) -> None:
    """Sans schéma, la validation échoue : déclarer un document valide cacherait la panne."""
    with pytest.raises(FileNotFoundError):
        validate_unity_json_structured(_document())


def test_unreadable_schema_never_validates(schema_path: Path) -> None:
    """Même règle pour un schéma abîmé."""
    schema_path.write_text("{", encoding="utf-8")
    with pytest.raises(json.JSONDecodeError):
        validate_unity_json_structured(_document())
