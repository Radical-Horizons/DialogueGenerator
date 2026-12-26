"""Version de schéma unique et forme canonique d'un dialogue lu."""
from __future__ import annotations

import copy
import json
import re
from pathlib import Path

import pytest

from services.unity_document_format import UNITY_SCHEMA_VERSION, to_canonical_document

ROOT = Path(__file__).resolve().parents[2]
SCHEMA_PATH = ROOT / "docs" / "resources" / "dialogue-format.schema.json"
FRONTEND_CONSTANT = ROOT / "frontend" / "src" / "utils" / "unitySchemaVersion.ts"

# Une version écrite en dur dans une affectation ou un repli ferait redescendre une scène.
_WRITTEN_VERSION = re.compile(r"""["']?schemaVersion["']?\]?\s*(?::|=|or|\?\?)[^\n]*["']1\.\d\.\d["']""")


def test_backend_frontend_and_unity_schema_share_one_version() -> None:
    """Les deux constantes valent la version du schéma partagé avec Unity, qui l'accepte."""
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    declared = re.findall(
        r"UNITY_SCHEMA_VERSION = '([^']+)'", FRONTEND_CONSTANT.read_text(encoding="utf-8")
    )

    assert declared == [UNITY_SCHEMA_VERSION]
    assert schema["version"] == UNITY_SCHEMA_VERSION
    assert UNITY_SCHEMA_VERSION in schema["properties"]["schemaVersion"]["enum"]


def test_no_other_backend_module_writes_a_version() -> None:
    """Hors de ce module, aucun code Python de l'application n'écrit une version en dur."""
    offenders = [
        f"{path.relative_to(ROOT)}:{number}"
        for folder in ("api", "core", "models", "scripts", "services")
        for path in sorted((ROOT / folder).rglob("*.py"))
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1)
        if _WRITTEN_VERSION.search(line)
    ]

    assert offenders == []


@pytest.mark.parametrize("version", [None, "", "1.1", "1.1.0"])
def test_older_versions_come_up_to_the_current_one(version: str | None) -> None:
    """Une version absente ou antérieure monte, sans toucher au reste du document."""
    old = {"title": "Scène", "dialogueFlags": [{"flagId": "A"}], "nodes": []}
    if version is not None:
        old["schemaVersion"] = version

    assert to_canonical_document(copy.deepcopy(old)) == {**old, "schemaVersion": UNITY_SCHEMA_VERSION}


def test_an_unknown_version_is_not_brought_down() -> None:
    """Un document plus récent que l'application garde sa version : la validation le dira."""
    assert to_canonical_document({"schemaVersion": "9.0.0", "nodes": []})["schemaVersion"] == "9.0.0"


def test_a_bare_list_becomes_a_document_without_loss() -> None:
    """Liste nue : enveloppée, réponses identifiées, champs inconnus et réponses vides gardés."""
    nodes = [
        {"id": "START", "line": "Oui ?", "autre": 1, "choices": [{"text": "Oui"}, {"text": ""}]},
        {"id": "FIN", "line": "Bien."},
    ]

    assert to_canonical_document(copy.deepcopy(nodes)) == {
        "schemaVersion": UNITY_SCHEMA_VERSION,
        "nodes": [
            {
                **nodes[0],
                "choices": [
                    {"text": "Oui", "choiceId": "choice_START_0"},
                    {"text": "", "choiceId": "choice_START_1"},
                ],
            },
            nodes[1],
        ],
    }


def test_canonical_form_is_stable() -> None:
    """Relire un document canonique ne change rien : ses identifiants de réponse tiennent."""
    once = to_canonical_document([{"id": "A", "choices": [{"text": "Oui"}]}])

    assert to_canonical_document(copy.deepcopy(once)) == once


@pytest.mark.parametrize("raw", ["texte", 3, None])
def test_anything_else_is_refused(raw: object) -> None:
    """Ni objet ni liste : ce n'est pas un dialogue."""
    with pytest.raises(ValueError, match="objet ou une liste"):
        to_canonical_document(raw)
