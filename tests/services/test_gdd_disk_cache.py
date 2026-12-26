"""Tests du cache disque GDD (pickle + empreinte fichiers)."""
from __future__ import annotations

import logging
from pathlib import Path

import pytest

from api.utils.gdd_cache import get_gdd_cache
from constants import FilePaths
from services.gdd_disk_cache import compute_gdd_fingerprint
from services.gdd_loader import GDDData, GDDLoader
from services.gdd_notion_manifest import (
    GddNotionManifest,
    load_manifest,
    save_manifest,
)


def _make_loader(root: Path) -> GDDLoader:
    cat = root / "data" / "GDD_categories"
    data = root / "data"
    return GDDLoader(
        categories_path=cat,
        import_path=data,
        project_root_dir=root,
        context_builder_dir=root,
    )


@pytest.fixture
def minimal_gdd_tree(tmp_path: Path) -> Path:
    root = tmp_path / "proj"
    cat = root / "data" / "GDD_categories"
    data = root / "data"
    cat.mkdir(parents=True)
    (cat / "personnages.json").write_text('{"personnages": []}', encoding="utf-8")
    (data / "Vision.json").write_text("{}", encoding="utf-8")
    return root


def test_compute_gdd_fingerprint_stable(minimal_gdd_tree: Path) -> None:
    loader = _make_loader(minimal_gdd_tree)
    assert compute_gdd_fingerprint(loader) == compute_gdd_fingerprint(loader)


def test_compute_gdd_fingerprint_changes_when_shard_json_changes(tmp_path: Path) -> None:
    """Les shards (ex. especes/) doivent entrer dans l'empreinte du cache disque."""
    root = tmp_path / "proj"
    cat = root / "data" / "GDD_categories"
    data = root / "data"
    cat.mkdir(parents=True)
    (data / "Vision.json").write_text("{}", encoding="utf-8")
    (cat / "personnages.json").write_text('{"personnages": []}', encoding="utf-8")
    especes = cat / "especes"
    especes.mkdir()
    (especes / "a.json").write_text('{"Nom": "A"}', encoding="utf-8")
    loader = GDDLoader(
        categories_path=cat,
        import_path=data,
        project_root_dir=root,
        context_builder_dir=root,
    )
    fp1 = compute_gdd_fingerprint(loader)
    (especes / "a.json").write_text('{"Nom": "A2", "x": 1}', encoding="utf-8")
    fp2 = compute_gdd_fingerprint(loader)
    assert fp1 != fp2


def test_disk_cache_invalidates_when_only_shard_category_changes(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Sans monolithe especes.json : modifier un shard invalide le pickle."""
    monkeypatch.setattr("services.gdd_disk_cache._disk_cache_enabled", lambda: True)

    root = tmp_path / "proj"
    cat = root / "data" / "GDD_categories"
    data = root / "data"
    cat.mkdir(parents=True)
    (data / "Vision.json").write_text("{}", encoding="utf-8")
    (cat / "personnages.json").write_text('{"personnages": []}', encoding="utf-8")
    especes = cat / "especes"
    especes.mkdir()
    (especes / "one.json").write_text('{"Nom": "S1"}', encoding="utf-8")

    caplog.set_level(logging.INFO)
    loader1 = GDDLoader(
        categories_path=cat,
        import_path=data,
        project_root_dir=root,
        context_builder_dir=root,
    )
    loader1.load_all()
    assert (root / "data" / ".gdd_snapshot" / "gdd_data.pkl").is_file()

    caplog.clear()
    (especes / "one.json").write_text('{"Nom": "S1b"}', encoding="utf-8")
    get_gdd_cache().clear()

    loader2 = GDDLoader(
        categories_path=cat,
        import_path=data,
        project_root_dir=root,
        context_builder_dir=root,
    )
    d2 = loader2.load_all()
    assert any(e.get("Nom") == "S1b" for e in (d2.species or []))
    assert "GDD chargé depuis le cache disque" not in caplog.text


def test_disk_cache_second_load_uses_pickle(
    monkeypatch: pytest.MonkeyPatch,
    minimal_gdd_tree: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    monkeypatch.setattr("services.gdd_disk_cache._disk_cache_enabled", lambda: True)

    caplog.set_level(logging.INFO)
    loader1 = _make_loader(minimal_gdd_tree)
    d1 = loader1.load_all()
    assert isinstance(d1, GDDData)
    snap = minimal_gdd_tree / "data" / ".gdd_snapshot"
    assert (snap / "gdd_data.pkl").is_file()

    caplog.clear()
    loader2 = _make_loader(minimal_gdd_tree)
    d2 = loader2.load_all()
    assert d2.characters == d1.characters
    assert "GDD chargé depuis le cache disque" in caplog.text


def test_disk_cache_leaves_the_notion_manifest_intact(
    monkeypatch: pytest.MonkeyPatch,
    minimal_gdd_tree: Path,
) -> None:
    """Recharger le GDD après une synchro n'efface ni ses dates Notion ni ses empreintes."""
    monkeypatch.setattr("services.gdd_disk_cache._disk_cache_enabled", lambda: True)
    manifest_path = minimal_gdd_tree / FilePaths.GDD_NOTION_SYNC_MANIFEST_FILE
    manifest = GddNotionManifest(
        entries={"p1": "2026-12-01T00:00:00.000Z"},
        category_digests={"personnages.json": "abc"},
    )
    save_manifest(manifest_path, manifest)

    _make_loader(minimal_gdd_tree).load_all()

    assert (manifest_path.parent / "gdd_data.pkl").is_file()
    assert load_manifest(manifest_path) == manifest


def test_disk_cache_invalidates_when_json_changes(
    monkeypatch: pytest.MonkeyPatch,
    minimal_gdd_tree: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    monkeypatch.setattr("services.gdd_disk_cache._disk_cache_enabled", lambda: True)

    loader1 = _make_loader(minimal_gdd_tree)
    loader1.load_all()

    caplog.set_level(logging.INFO)
    caplog.clear()
    pj = minimal_gdd_tree / "data" / "GDD_categories" / "personnages.json"
    pj.write_text('{"personnages": [{"Nom": "Zorg"}]}', encoding="utf-8")
    # Sinon le singleton GDDCache peut renvoyer l’ancienne liste (throttle mtime).
    get_gdd_cache().clear()

    loader2 = _make_loader(minimal_gdd_tree)
    d2 = loader2.load_all()
    assert len(d2.characters) == 1
    assert "GDD chargé depuis le cache disque" not in caplog.text


def test_disk_cache_never_keeps_an_incomplete_gdd(
    monkeypatch: pytest.MonkeyPatch, minimal_gdd_tree: Path
) -> None:
    """Un cache écrit malgré un fichier illisible ferait oublier la panne au démarrage suivant."""
    monkeypatch.setattr("services.gdd_disk_cache._disk_cache_enabled", lambda: True)
    broken = minimal_gdd_tree / "data" / "GDD_categories" / "especes"
    broken.mkdir()
    (broken / "uthiens.json").write_text("{", encoding="utf-8")

    for _ in range(2):
        data = _make_loader(minimal_gdd_tree).load_all()
        assert data.unreadable_files == ["especes/uthiens.json"]

    assert not (minimal_gdd_tree / "data" / ".gdd_snapshot" / "gdd_data.pkl").exists()
