"""Tests historique entités GDD (Story 3.9)."""
import json
from pathlib import Path

import pytest

from services.gdd_entity_history import (
    diff_snapshots_json,
    entity_history_path,
    load_entity_history,
    record_entity_change,
)


def test_record_and_load_entity_history(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    record_entity_change(
        repo,
        "personnages",
        "Héros Test",
        {"Nom": "Héros Test", "sections": {}},
        source="notion_sync",
        recorded_at="2026-01-01T00:00:00+00:00",
    )
    path = entity_history_path(repo, "personnages", "Héros Test")
    assert path.exists()
    hist = load_entity_history(repo, "personnages", "Héros Test")
    assert len(hist) == 1
    assert hist[0]["source"] == "notion_sync"
    assert hist[0]["snapshot"]["Nom"] == "Héros Test"


def test_diff_snapshots_json() -> None:
    d = diff_snapshots_json({"a": 1}, {"a": 2})
    assert "@@" in d or ("-" in d and "+" in d)


def test_diff_identical() -> None:
    s = {"x": 1}
    assert "aucun changement" in diff_snapshots_json(s, s).lower()


def _event(day: int, value: int) -> dict[str, object]:
    return {"at": f"2026-01-{day:02}", "source": "notion_sync", "summary": "", "snapshot": {"Nom": "Fiche", "v": value}}


def test_an_unchanged_entity_adds_no_version(tmp_path: Path) -> None:
    """Régression : chaque synchronisation ajoutait une copie, 73 % des entrées ne changeaient rien."""
    for day, snapshot in enumerate(({"Nom": "Fiche", "v": 1}, {"v": 1, "Nom": "Fiche"}, {"Nom": "Fiche", "v": 2}), 1):
        record_entity_change(tmp_path, "lieux", "Fiche", snapshot, recorded_at=f"2026-01-{day:02}")

    assert [event["at"] for event in load_entity_history(tmp_path, "lieux", "Fiche")] == ["2026-01-01", "2026-01-03"]


def test_old_duplicates_are_hidden_without_touching_the_file(tmp_path: Path) -> None:
    """Un retour à un ancien contenu reste une version ; la lecture ne réécrit rien."""
    path = entity_history_path(tmp_path, "lieux", "Fiche")
    path.parent.mkdir(parents=True)
    path.write_text(json.dumps([_event(1, 1), _event(2, 1), _event(3, 2), _event(4, 2), _event(5, 1)]), encoding="utf-8")
    before = path.read_bytes()

    history = load_entity_history(tmp_path, "lieux", "Fiche")
    record_entity_change(tmp_path, "lieux", "Fiche", {"Nom": "Fiche", "v": 1})

    assert [event["at"] for event in history] == ["2026-01-01", "2026-01-03", "2026-01-05"]
    assert path.read_bytes() == before


@pytest.mark.parametrize("damaged", [b'[{"at": "2026-01-01"', b"\xff\xfe", b'{"at": "2026-01-01"}'])
def test_a_damaged_history_is_kept_aside(tmp_path: Path, damaged: bytes) -> None:
    """Régression : un historique illisible passait pour vide, la version suivante l'écrasait."""
    path = entity_history_path(tmp_path, "lieux", "Fiche")
    path.parent.mkdir(parents=True)
    path.write_bytes(damaged)
    assert load_entity_history(tmp_path, "lieux", "Fiche") == []

    record_entity_change(tmp_path, "lieux", "Fiche", {"Nom": "Fiche", "v": 1})

    [kept] = path.parent.glob("*_abime.json")
    assert kept.read_bytes() == damaged
    assert [event["snapshot"]["v"] for event in load_entity_history(tmp_path, "lieux", "Fiche")] == [1]


def test_a_history_held_by_another_process_is_not_replaced(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    record_entity_change(tmp_path, "lieux", "Fiche", {"Nom": "Fiche", "v": 1})
    path = entity_history_path(tmp_path, "lieux", "Fiche")
    before = path.read_bytes()

    def held(*_args: object, **_kwargs: object) -> str:
        raise PermissionError("fichier utilisé par un autre processus")

    with monkeypatch.context() as patched:
        patched.setattr(Path, "read_text", held)
        with pytest.raises(PermissionError):
            record_entity_change(tmp_path, "lieux", "Fiche", {"Nom": "Fiche", "v": 2})
    assert path.read_bytes() == before
