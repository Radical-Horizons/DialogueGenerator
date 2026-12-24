"""Écriture atomique partagée : l'ancien contenu survit à toute écriture ratée."""
from __future__ import annotations

import os
from pathlib import Path

import pytest

from services import atomic_io
from services.atomic_io import write_text_atomic


@pytest.fixture(autouse=True)
def _no_wait_between_retries(monkeypatch: pytest.MonkeyPatch) -> None:
    """Les reprises s'enchaînent sans attendre."""
    monkeypatch.setattr(atomic_io.time, "sleep", lambda _seconds: None)


def test_creates_parent_folder_and_leaves_no_temporary_file(tmp_path: Path) -> None:
    """Le texte arrive en UTF-8, seul dans son dossier."""
    target = tmp_path / "sub" / "state.json"

    write_text_atomic(target, '{"nom": "côté"}')

    assert target.read_text(encoding="utf-8") == '{"nom": "côté"}'
    assert [p.name for p in target.parent.iterdir()] == ["state.json"]


def test_failed_replace_keeps_the_old_content(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Un remplacement impossible remonte l'erreur, garde l'ancien texte et range derrière lui."""
    target = tmp_path / "state.json"
    target.write_text("ancien", encoding="utf-8")

    def _disk_full(_source: Path, _target: Path) -> None:
        raise OSError("disque plein")

    monkeypatch.setattr(os, "replace", _disk_full)

    with pytest.raises(OSError, match="disque plein"):
        write_text_atomic(target, "nouveau")

    assert target.read_text(encoding="utf-8") == "ancien"
    assert [p.name for p in tmp_path.iterdir() if p.is_file()] == ["state.json"]


def test_replace_is_retried_while_a_reader_holds_the_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Sous Windows, un lecteur bloque le remplacement un instant : l'écriture aboutit quand même."""
    target = tmp_path / "state.json"
    target.write_text("ancien", encoding="utf-8")
    real_replace = os.replace
    refusals = iter([True, True])

    def _held_twice(source: Path, destination: Path) -> None:
        if next(refusals, False):
            raise PermissionError("fichier tenu par un autre processus")
        real_replace(source, destination)

    monkeypatch.setattr(os, "replace", _held_twice)

    write_text_atomic(target, "nouveau")

    assert target.read_text(encoding="utf-8") == "nouveau"


def test_retries_are_bounded(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Un fichier toujours tenu finit par lever, sans rien abîmer."""
    target = tmp_path / "state.json"
    target.write_text("ancien", encoding="utf-8")
    attempts: list[Path] = []

    def _always_held(source: Path, _target: Path) -> None:
        attempts.append(source)
        raise PermissionError("fichier tenu par un autre processus")

    monkeypatch.setattr(os, "replace", _always_held)

    with pytest.raises(PermissionError):
        write_text_atomic(target, "nouveau")

    assert 1 < len(attempts) < 20
    assert target.read_text(encoding="utf-8") == "ancien"
    assert [p.name for p in tmp_path.iterdir() if p.is_file()] == ["state.json"]


def test_two_writers_never_share_a_temporary_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Un `.tmp` fixe laisserait un écrivain publier le texte à moitié écrit d'un autre."""
    target = tmp_path / "state.json"
    sources: list[Path] = []
    real_replace = os.replace

    def _recorded(source: Path, destination: Path) -> None:
        sources.append(Path(source))
        real_replace(source, destination)

    monkeypatch.setattr(os, "replace", _recorded)

    write_text_atomic(target, "un")
    write_text_atomic(target, "deux")

    assert len(set(sources)) == 2
    assert {source.parent for source in sources} == {tmp_path}
    # Les dossiers de données se listent par `*.json` : un temporaire ne doit pas y passer.
    assert all(source.suffix == ".tmp" for source in sources)
