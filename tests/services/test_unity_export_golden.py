"""Golden de l'export Unity, chemins serveur (Story 20.1, risque R-01).

Deux chemins, comparés au texte de ``tests/fixtures/unity_dialogues/expected/<chemin>/<fixture>.json``
(ou ``.error.txt`` si l'export refuse le dialogue) :

- ``export-fichier`` : le fichier d'entrée, tel qu'il est sur le disque, passe par les services qui
  livrent (``render_deliverable_export``, archive ZIP) ;
- ``export-apres-edition`` : la chaîne entière. Le document que l'éditeur enregistre, figé par
  Vitest dans ``expected/front-canonique/``, passe par la vraie route d'enregistrement puis celle
  du téléchargement.

Les attendus figent le comportement actuel, défauts compris : un écart est une régression, ou un
changement de contrat qui se justifie dans le README des fixtures et se régénère
(``UPDATE_GOLDEN=1``, Vitest d'abord). Pendant front :
``frontend/src/__tests__/unityExport.golden.test.ts``.
"""
from __future__ import annotations

import io
import json
import os
import zipfile
from pathlib import Path
from typing import Any, Callable, Optional, Tuple
from unittest.mock import create_autospec

import pytest

from services.configuration_service import ConfigurationService
from services.unity_dialogue_download_service import build_batch_download_zip
from services.unity_export_rendering import UnityExportRefusedError, render_deliverable_export

GOLDEN_ROOT = Path(__file__).resolve().parents[1] / "fixtures" / "unity_dialogues"
INPUTS_DIR = GOLDEN_ROOT / "inputs"
EXPECTED_DIR = GOLDEN_ROOT / "expected"
UPDATE_ENV = "UPDATE_GOLDEN"
FRONT_SAVED = "front-canonique"
STORED_FILE = "export-fichier"
EXTENSIONS = (".json", ".error.txt")
VOLATILE_ERROR_KEYS = frozenset({"request_id", "timestamp"})


@pytest.fixture(autouse=True)
def format_only(monkeypatch: pytest.MonkeyPatch) -> None:
    """Sans catalogue : ces scènes de l'ancien générateur figent le format, leurs noms sont périmés.

    Leur refus au vrai catalogue est joué par ``test_unity_export_integrity.py``.
    """
    monkeypatch.setattr("services.unity_export_integrity.load_attribute_entries", lambda: [])
    monkeypatch.setattr("services.unity_export_integrity.load_skill_entries", lambda: [])


class GoldenHarnessError(Exception):
    """Défaillance du banc (entrée manquante) : le test échoue, rien n'est figé."""


class HttpRejection(Exception):
    """Réponse non 2xx de la route ; ``str(exc)`` est le texte figé dans ``.error.txt``."""


def _config_for(unity_dir: Path) -> ConfigurationService:
    """``ConfigurationService`` dont le dossier Unity est ``unity_dir``."""
    config = create_autospec(ConfigurationService, instance=True)
    config.get_unity_dialogues_path.return_value = str(unity_dir)
    return config


def _without_volatile(value: Any) -> Any:
    """Retire récursivement ``request_id`` et ``timestamp``, propres à chaque appel."""
    if isinstance(value, dict):
        return {k: _without_volatile(v) for k, v in value.items() if k not in VOLATILE_ERROR_KEYS}
    if isinstance(value, list):
        return [_without_volatile(v) for v in value]
    return value


def describe_http_rejection(status_code: int, body: Any, unity_dir: Path) -> str:
    """Texte stable d'un refus HTTP : statut, corps sans identifiant de requête ni chemin."""
    text = json.dumps(_without_volatile(body), ensure_ascii=False, indent=2, sort_keys=True)
    for form in (str(unity_dir), json.dumps(str(unity_dir))[1:-1]):
        text = text.replace(form, "<unity_dir>")
    return f"HTTP {status_code}: {text}\n"


def render_stored_file(raw: str, fixture: str, work_dir: Path) -> str:
    """Copie d'export du fichier d'entrée ; l'archive doit contenir le même texte, au caractère près.

    Ni l'un ni l'autre ne réécrit le fichier de l'auteur.
    """
    work_dir.mkdir(parents=True, exist_ok=True)
    stored = work_dir / f"{fixture}.json"
    stored.write_bytes(raw.encode("utf-8"))
    config = _config_for(work_dir)
    try:
        content = render_deliverable_export(config, fixture).json_content
    except UnityExportRefusedError as exc:
        raise ValueError(f"{exc} {' '.join(exc.errors)}") from exc
    archive_bytes, _name = build_batch_download_zip(config, [stored.name])
    with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
        if archive.read(stored.name).decode("utf-8") != content:
            raise GoldenHarnessError(f"l'archive ne livre pas le même {fixture}.json")
    if stored.read_bytes() != raw.encode("utf-8"):
        raise GoldenHarnessError(f"l'export a réécrit {fixture}.json")
    return content


def render_after_edit(raw: str, fixture: str, work_dir: Path) -> str:
    """Ouvrir, laisser l'éditeur enregistrer, télécharger : les vraies routes, sur disque temporaire."""
    saved_path = EXPECTED_DIR / FRONT_SAVED / f"{fixture}.json"
    if not saved_path.exists():
        raise GoldenHarnessError(
            f"{FRONT_SAVED}/{fixture}.json absent : lancer d'abord le golden Vitest "
            f"avec {UPDATE_ENV}=1"
        )
    # Import local : ``scripts/golden-export-local.py`` réutilise ce module sans charger l'API.
    from fastapi.testclient import TestClient

    from api.dependencies import get_config_service
    from api.main import app

    unity_dir = work_dir / "unity"
    unity_dir.mkdir(parents=True)
    app.dependency_overrides[get_config_service] = lambda: _config_for(unity_dir)
    try:
        client = TestClient(app)
        saved = client.put(
            f"/api/v1/documents/{fixture}",
            json={
                "document": json.loads(saved_path.read_text(encoding="utf-8")),
                "revision": 1,
                "validationMode": "draft",
            },
        )
        if saved.status_code != 200:
            raise GoldenHarnessError(f"enregistrement refusé : {saved.text}")
        response = client.get(f"/api/v1/dialogues/{fixture}/download")
    finally:
        app.dependency_overrides.pop(get_config_service, None)
    if response.status_code != 200:
        raise HttpRejection(describe_http_rejection(response.status_code, response.json(), unity_dir))
    return response.content.decode("utf-8")


PATHS: dict[str, Callable[[str, str, Path], str]] = {
    STORED_FILE: render_stored_file,
    "export-apres-edition": render_after_edit,
}


def render(path_name: str, raw: str, fixture: str, work_dir: Path) -> Tuple[str, str]:
    """Exécute un chemin et renvoie ``(extension, texte)``.

    Un chemin qui lève fige son erreur (type et message, ou refus HTTP) dans
    ``.error.txt`` ; une erreur du banc remonte telle quelle.
    """
    try:
        return ".json", PATHS[path_name](raw, fixture, work_dir)
    except GoldenHarnessError:
        raise
    except HttpRejection as exc:
        return ".error.txt", str(exc)
    except Exception as exc:  # noqa: BLE001 — l'erreur actuelle fait partie du golden
        return ".error.txt", f"{type(exc).__name__}: {exc}\n"


def read_input(fixture: str, inputs_dir: Path = INPUTS_DIR) -> str:
    """Lit une fixture d'entrée, décodée en UTF-8 sans transformation."""
    return (inputs_dir / f"{fixture}.json").read_bytes().decode("utf-8")


def first_difference(expected: str, actual: str) -> str:
    """Décrit la première ligne qui diffère entre deux textes."""
    expected_lines = expected.split("\n")
    actual_lines = actual.split("\n")
    for index in range(max(len(expected_lines), len(actual_lines))):
        exp = expected_lines[index] if index < len(expected_lines) else "<fin du fichier>"
        act = actual_lines[index] if index < len(actual_lines) else "<fin du fichier>"
        if exp != act:
            return f"ligne {index + 1}\n  attendu : {exp!r}\n  obtenu  : {act!r}"
    return "aucune ligne ne diffère"


def compare_with_golden(
    path_name: str,
    fixture: str,
    extension: str,
    actual: str,
    *,
    expected_dir: Path = EXPECTED_DIR,
    update: bool = False,
) -> Optional[str]:
    """Compare ``actual`` au fichier attendu ; renvoie un message d'écart ou ``None``.

    En mode mise à jour, réécrit l'attendu (et retire celui de l'autre forme,
    ``.json`` ou ``.error.txt``) au lieu de comparer.
    """
    target_dir = expected_dir / path_name
    expected_path = target_dir / f"{fixture}{extension}"
    other_extension = ".error.txt" if extension == ".json" else ".json"
    other_path = target_dir / f"{fixture}{other_extension}"

    if update:
        target_dir.mkdir(parents=True, exist_ok=True)
        expected_path.write_bytes(actual.encode("utf-8"))
        if other_path.exists():
            other_path.unlink()
        return None

    label = f"golden {fixture} / {path_name}"
    if not expected_path.exists():
        if other_path.exists():
            return (
                f"{label} : la sortie est un {extension} alors que l'attendu est "
                f"{other_path.name}"
            )
        return f"{label} : attendu absent ({expected_path.name}) — lancer avec {UPDATE_ENV}=1"

    expected = expected_path.read_bytes().decode("utf-8")
    if expected == actual:
        return None
    return f"{label} ({expected_path.name}) : {first_difference(expected, actual)}"


def fixture_names(inputs_dir: Path = INPUTS_DIR) -> list[str]:
    """Noms des fixtures d'entrée : tout nouveau fichier est testé d'office."""
    return sorted(p.stem for p in inputs_dir.glob("*.json"))


def orphan_expected(
    expected_dir: Path, fixtures: list[str], known_paths: frozenset[str]
) -> list[str]:
    """Attendus sans fixture d'entrée, rangés sous un chemin inconnu, ou hors de tout chemin."""
    orphans: list[str] = sorted(p.name for p in expected_dir.iterdir() if not p.is_dir())
    known_fixtures = set(fixtures)
    for path_dir in sorted(p for p in expected_dir.iterdir() if p.is_dir()):
        for expected in sorted(path_dir.iterdir()):
            stem = next(
                (expected.name[: -len(ext)] for ext in EXTENSIONS if expected.name.endswith(ext)),
                None,
            )
            if path_dir.name not in known_paths or stem not in known_fixtures:
                orphans.append(f"{path_dir.name}/{expected.name}")
    return orphans


@pytest.mark.p0
@pytest.mark.unit
@pytest.mark.parametrize("path_name", sorted(PATHS))
@pytest.mark.parametrize("fixture", fixture_names())
def test_unity_export_matches_golden(fixture: str, path_name: str, tmp_path: Path) -> None:
    """La sortie de chaque chemin serveur est identique, au caractère près, à son attendu."""
    update = os.environ.get(UPDATE_ENV) == "1"
    extension, actual = render(path_name, read_input(fixture), fixture, tmp_path)
    message = compare_with_golden(path_name, fixture, extension, actual, update=update)
    assert message is None, message


def _without_unused_targets(exported: str) -> dict[str, Any]:
    """Export sans la cible des réponses à test : leurs quatre issues les mènent, pas elle."""
    document = json.loads(exported)
    for node in document["nodes"]:
        for choice in node.get("choices", []):
            if choice.get("test"):
                choice.pop("targetNode", None)
    return document


@pytest.mark.p0
@pytest.mark.unit
@pytest.mark.parametrize("fixture", fixture_names())
def test_opening_a_scene_does_not_change_its_export(fixture: str) -> None:
    """Ouvrir puis laisser enregistrer rend au jeu la même scène que le fichier d'origine."""
    before, after = (
        EXPECTED_DIR / path_name / f"{fixture}.json"
        for path_name in (STORED_FILE, "export-apres-edition")
    )

    assert after.exists() is before.exists()
    if before.exists():
        assert _without_unused_targets(after.read_text(encoding="utf-8")) == (
            _without_unused_targets(before.read_text(encoding="utf-8"))
        )


@pytest.mark.p0
@pytest.mark.unit
def test_golden_has_input_fixtures() -> None:
    """Sans fixture, le paramétrage serait sauté sans échec."""
    assert fixture_names(), f"aucune fixture dans {INPUTS_DIR}"


@pytest.mark.p0
@pytest.mark.unit
def test_golden_has_no_orphan_expected() -> None:
    """Chaque attendu correspond à une fixture et à un chemin, serveur ou front."""
    orphans = orphan_expected(EXPECTED_DIR, fixture_names(), frozenset({*PATHS, FRONT_SAVED}))
    assert not orphans, f"attendus orphelins (fixture ou chemin retiré) : {orphans}"


@pytest.mark.unit
def test_orphan_expected_flags_unknown_fixture_and_path(tmp_path: Path) -> None:
    """Un attendu sans entrée, ou sous un chemin disparu, est signalé."""
    expected_dir = tmp_path / "expected"
    (expected_dir / "export-fichier").mkdir(parents=True)
    (expected_dir / "export-fichier" / "demo.json").write_bytes(b"{}")
    (expected_dir / "export-fichier" / "retire.error.txt").write_bytes(b"x")
    (expected_dir / "ancien-chemin").mkdir()
    (expected_dir / "ancien-chemin" / "demo.json").write_bytes(b"{}")
    (expected_dir / "demo.json").write_bytes(b"{}")

    orphans = orphan_expected(expected_dir, ["demo"], frozenset({"export-fichier"}))

    assert orphans == ["demo.json", "ancien-chemin/demo.json", "export-fichier/retire.error.txt"]


@pytest.mark.unit
def test_golden_reports_fixture_path_and_first_different_line(tmp_path: Path) -> None:
    """Un écart nomme la fixture, le chemin et la première ligne qui diffère."""
    (tmp_path / "export-fichier").mkdir()
    (tmp_path / "export-fichier" / "demo.json").write_bytes(b'{\n  "a": 1\n}')

    message = compare_with_golden(
        "export-fichier", "demo", ".json", '{\n  "a": 2\n}', expected_dir=tmp_path
    )

    assert message is not None
    assert "demo / export-fichier" in message
    assert "ligne 2" in message


@pytest.mark.unit
def test_golden_missing_expected_asks_for_update_and_writes_nothing(tmp_path: Path) -> None:
    """Sans attendu, le test échoue et ne crée rien hors du mode mise à jour."""
    message = compare_with_golden("export-apres-edition", "neuf", ".json", "{}", expected_dir=tmp_path)

    assert message is not None
    assert f"{UPDATE_ENV}=1" in message
    assert not (tmp_path / "export-apres-edition").exists()


@pytest.mark.unit
def test_golden_update_mode_rewrites_expected_and_drops_other_form(tmp_path: Path) -> None:
    """En mode mise à jour, l'attendu est réécrit et l'ancienne forme (.error.txt) retirée."""
    target = tmp_path / "export-fichier"
    target.mkdir()
    (target / "demo.error.txt").write_bytes(b"ValueError: ancien\n")

    message = compare_with_golden(
        "export-fichier", "demo", ".json", '{\n  "a": 1\n}', expected_dir=tmp_path, update=True
    )

    assert message is None
    assert (target / "demo.json").read_bytes() == b'{\n  "a": 1\n}'
    assert not (target / "demo.error.txt").exists()
    assert compare_with_golden("export-fichier", "demo", ".json", '{\n  "a": 1\n}', expected_dir=tmp_path) is None


@pytest.mark.unit
def test_golden_freezes_error_of_a_path_that_rejects_its_input(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Un chemin qui lève produit un .error.txt (type + message), comparé comme un .json."""

    def _rejects(raw: str, fixture: str, work_dir: Path) -> str:
        raise ValueError("entrée refusée")

    monkeypatch.setitem(PATHS, "export-fichier", _rejects)
    extension, text = render("export-fichier", "[]", "demo", tmp_path / "work")

    assert (extension, text) == (".error.txt", "ValueError: entrée refusée\n")
    expected_dir = tmp_path / "expected"
    compare_with_golden("export-fichier", "demo", extension, text, expected_dir=expected_dir, update=True)
    assert compare_with_golden("export-fichier", "demo", extension, text, expected_dir=expected_dir) is None
    mismatch = compare_with_golden("export-fichier", "demo", ".json", "{}", expected_dir=expected_dir)
    assert mismatch is not None and "demo.error.txt" in mismatch


@pytest.mark.unit
def test_golden_harness_error_is_raised_not_frozen(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Une défaillance du banc fait échouer le test au lieu d'être figée en .error.txt."""

    def _missing_input(raw: str, fixture: str, work_dir: Path) -> str:
        raise GoldenHarnessError("entrée du banc absente")

    monkeypatch.setitem(PATHS, "export-apres-edition", _missing_input)

    with pytest.raises(GoldenHarnessError):
        render("export-apres-edition", "{}", "demo", tmp_path)


@pytest.mark.unit
def test_http_rejection_text_drops_request_id_and_unity_dir(tmp_path: Path) -> None:
    """Le texte figé d'un refus HTTP ne garde ni identifiant de requête ni chemin local."""
    body = {
        "error": {
            "code": "VALIDATION_ERROR",
            "message": f"écriture refusée dans {tmp_path}",
            "request_id": "abc",
        }
    }

    text = describe_http_rejection(422, body, tmp_path)

    assert text.startswith("HTTP 422: {")
    assert "abc" not in text and "request_id" not in text
    assert str(tmp_path) not in text and "<unity_dir>" in text


def _dict_fixtures() -> list[str]:
    """Fixtures au format document : seules elles peuvent porter ``scene``."""
    return [name for name in fixture_names() if isinstance(json.loads(read_input(name)), dict)]


@pytest.mark.p0
@pytest.mark.unit
@pytest.mark.parametrize("fixture", _dict_fixtures())
def test_unity_export_drops_scene_sheet(fixture: str, tmp_path: Path) -> None:
    """Un document portant ``scene`` s'exporte comme sans elle : attendus inchangés."""
    document = json.loads(read_input(fixture))
    document["scene"] = {"brief": "Jamais exporté", "npcs": [{"entryId": None, "name": "X"}]}
    raw = json.dumps(document, ensure_ascii=False, indent=2)

    extension, actual = render(STORED_FILE, raw, fixture, tmp_path)

    assert "Jamais exporté" not in actual
    message = compare_with_golden(STORED_FILE, fixture, extension, actual)
    assert message is None, message


@pytest.mark.p0
@pytest.mark.unit
@pytest.mark.parametrize("fixture", fixture_names())
def test_unity_export_ignores_edit_journal(fixture: str, tmp_path: Path) -> None:
    """Un journal d'édition (story 20.17, A12) à côté du document ne change aucune sortie."""
    work_dir = tmp_path / "Dialogue"
    journal_dir = tmp_path / "Journal"
    journal_dir.mkdir(parents=True)
    journal = {
        "entries": {
            "START": {
                "versions": [{"id": "v1", "kind": "retouchee", "text": "Jamais exporté"}],
                "dismissed": [{"rule": "tournure", "span": "Jamais exporté"}],
            }
        }
    }
    (journal_dir / f"{fixture}.journal.json").write_text(
        json.dumps(journal, ensure_ascii=False), encoding="utf-8"
    )
    (journal_dir / f"{fixture}.journal.meta").write_text('{"revision": 4}', encoding="utf-8")

    extension, actual = render(STORED_FILE, read_input(fixture), fixture, work_dir)

    assert "Jamais exporté" not in actual
    message = compare_with_golden(STORED_FILE, fixture, extension, actual)
    assert message is None, message
