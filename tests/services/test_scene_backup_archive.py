"""Archive de scènes : contenu, vérification, chemins piégés (story 10.3, R4)."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Callable
import warnings
import zipfile

import pytest

from services.author_data_backup import DATABASE_PATH
from services.document_persistence_service import SceneFiles
from services.repositories.sqlite.connection import DatabaseConnection
from services.scene_backup_archive import (
    MANIFEST_NAME,
    SceneArchiveUnreadableError,
    read_archive,
    read_archived_scene,
    write_archive,
)
from tests.fixtures.scene_backup_library import MARC, SceneLibrary, document

NOW = datetime(2026, 12, 24, 3, 0, tzinfo=timezone.utc)


def _scene(document_id: str = "forgeron", content: bytes = b'{"nodes": []}') -> SceneFiles:
    return SceneFiles(
        document_id=document_id,
        files={f"Dialogue/{document_id}.json": content},
        owner_id="marc-1",
        created_at="2026-11-02T08:00:00Z",
        updated_at="2026-12-20T17:45:12Z",
    )


def test_archive_holds_every_file_of_each_scene_with_date_title_and_owner(
    tmp_path: Path, isolated_app_database: DatabaseConnection
) -> None:
    """R4, contenu : octets d'origine et métadonnées."""
    library = SceneLibrary(tmp_path, isolated_app_database)
    library.write_complete_scene("forgeron")
    library.write("L'éthérée — acte 2", document("Seule.", title="L’Éthérée"))
    (library.base_dir / "forgeron.layout.json").write_text("{}", encoding="utf-8")

    archive = library.service.create()

    manifest = read_archive(archive.path)
    assert manifest.created_at == library.clock.now
    scenes = {scene.document_id: scene for scene in manifest.scenes}
    assert set(scenes) == {"forgeron", "L'éthérée — acte 2"}
    forgeron = scenes["forgeron"]
    assert (forgeron.title, forgeron.owner_id) == ("Le forgeron", "marc-1")
    assert (forgeron.created_at, forgeron.updated_at) == (
        "2026-11-02T08:00:00Z",
        "2026-12-20T17:45:12Z",
    )
    assert (forgeron.reply_count, forgeron.version_count, forgeron.readable) == (1, 1, True)
    assert scenes["L'éthérée — acte 2"].title == "L’Éthérée"
    for scene_id in scenes:
        _, scene = read_archived_scene(archive.path, scene_id)
        assert scene is not None and dict(scene.files) == library.files(scene_id)
    kinds = {path.split("/")[0] for path in library.files("forgeron")}
    assert kinds == {"Dialogue", "Scenes", "Layouts", "Journal", "Versions"}


def test_archived_scenes_hold_no_account_beyond_the_owner_id(
    tmp_path: Path, isolated_app_database: DatabaseConnection
) -> None:
    """Les comptes sont dans la base archivée, nulle part ailleurs."""
    library = SceneLibrary(tmp_path, isolated_app_database)
    library.write("forgeron", document("Bonjour."))
    # Dernière écriture par une autre que le propriétaire.
    library.database.execute("UPDATE dialogues_index SET last_modified_by = 'lea-1'")

    with zipfile.ZipFile(library.service.create().path) as bundle:
        assert set(bundle.namelist()) == {MANIFEST_NAME, DATABASE_PATH, *library.files()}
        assert [name for name in bundle.namelist() if b"lea" in bundle.read(name)] == [DATABASE_PATH]
        manifest = json.loads(bundle.read(MANIFEST_NAME))
    assert set(manifest) == {"format", "created_at", "scenes", "author_files"}
    assert set(manifest["scenes"][0]) == {
        "id", "title", "owner_id", "created_at", "updated_at",
        "reply_count", "version_count", "readable", "files",
    }


def test_unreadable_scene_is_archived_as_is_and_flagged(tmp_path: Path) -> None:
    """R4, contenu : un JSON coupé reste récupérable à la main."""
    path = tmp_path / "scenes.zip"
    manifest = write_archive(path, NOW, [_scene(content=b'{"nodes": [')])

    assert [(scene.readable, scene.title) for scene in manifest.scenes] == [(False, "forgeron")]
    _, scene = read_archived_scene(path, "forgeron")
    assert scene is not None and scene.document == b'{"nodes": ['


def _rewrite(path: Path, change: Callable[[dict[str, bytes]], None]) -> None:
    """Réécrit l'archive entrée par entrée après ``change``."""
    with zipfile.ZipFile(path) as bundle:
        entries = {name: bundle.read(name) for name in bundle.namelist()}
    change(entries)
    with zipfile.ZipFile(path, "w") as bundle:
        for name, content in entries.items():
            bundle.writestr(name, content)


@pytest.mark.parametrize(
    "trap",
    [
        "../evasion.json",
        "Dialogue/../../evasion.json",
        "/evasion.json",
        "C:/evasion.json",
        "C:evasion.json",
        "..\\evasion.json",
        "Dialogue\\forgeron.json",
        "Versions/forgeron.versions/../../../evasion.json",
        "Versions/forgeron.versions/script.json",
        "Dialogue/autre.json",
    ],
)
@pytest.mark.parametrize("announced", [False, True])
def test_trapped_zip_path_is_refused_without_writing_anything(
    tmp_path: Path, isolated_app_database: DatabaseConnection, trap: str, announced: bool
) -> None:
    """Preuve exigée : ``../``, chemin absolu, lecteur Windows et barre inverse, annoncés ou non."""
    library = SceneLibrary(tmp_path, isolated_app_database)
    library.write_complete_scene()
    archive = library.service.create()
    library.delete()
    before = {path for path in tmp_path.rglob("*")}

    def plant(entries: dict[str, bytes]) -> None:
        manifest = json.loads(entries.pop(MANIFEST_NAME))
        if announced:
            manifest["scenes"][0]["files"].append(
                {
                    "path": trap,
                    "size": 2,
                    "sha256": "44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a",
                }
            )
        entries[MANIFEST_NAME] = json.dumps(manifest).encode("utf-8")

    _rewrite(archive.path, plant)
    info = zipfile.ZipInfo("piege")
    # Après coup : le constructeur normaliserait la barre inverse sous Windows.
    info.filename = trap
    with zipfile.ZipFile(archive.path, "a") as bundle:
        bundle.writestr(info, b"{}")

    with pytest.raises(SceneArchiveUnreadableError):
        library.service.recover(archive.id, "forgeron", MARC)
    assert {path for path in tmp_path.rglob("*")} == before


@pytest.mark.parametrize("scene_id", ["../forgeron", "a/b", "C:x", "NUL", "x.json", ""])
def test_scene_id_that_is_not_a_plain_name_is_refused(tmp_path: Path, scene_id: str) -> None:
    """Les chemins se calculent depuis l'identifiant : il doit être sûr."""
    path = tmp_path / "scenes.zip"
    write_archive(path, NOW, [_scene()])

    def rename(entries: dict[str, bytes]) -> None:
        manifest = json.loads(entries[MANIFEST_NAME])
        manifest["scenes"][0]["id"] = scene_id
        manifest["scenes"][0]["files"][0]["path"] = f"Dialogue/{scene_id}.json"
        entries[MANIFEST_NAME] = json.dumps(manifest).encode("utf-8")

    _rewrite(path, rename)
    with pytest.raises(SceneArchiveUnreadableError):
        read_archive(path)


def _drop_scene(entries: dict[str, bytes]) -> None:
    del entries["Dialogue/forgeron.json"]


def _change_scene(entries: dict[str, bytes]) -> None:
    entries["Dialogue/forgeron.json"] = b'{"nodes": 12}'


def _grow_scene(entries: dict[str, bytes]) -> None:
    entries["Dialogue/forgeron.json"] += b" "


def _drop_manifest(entries: dict[str, bytes]) -> None:
    del entries[MANIFEST_NAME]


def _break_manifest(entries: dict[str, bytes]) -> None:
    entries[MANIFEST_NAME] = b"[]"


def _future_format(entries: dict[str, bytes]) -> None:
    entries[MANIFEST_NAME] = entries[MANIFEST_NAME].replace(b'"format": 1', b'"format": 2')


@pytest.mark.parametrize(
    "damage",
    [_drop_scene, _change_scene, _grow_scene, _drop_manifest, _break_manifest, _future_format],
)
def test_archive_that_does_not_match_its_manifest_is_unreadable(
    tmp_path: Path, damage: Callable[[dict[str, bytes]], None]
) -> None:
    """Un fichier absent, changé ou allongé suffit."""
    path = tmp_path / "scenes.zip"
    write_archive(path, NOW, [_scene()])
    read_archive(path)
    _rewrite(path, damage)
    with pytest.raises(SceneArchiveUnreadableError):
        read_archive(path)


def test_file_present_twice_makes_the_archive_unreadable(tmp_path: Path) -> None:
    """Deux entrées du même nom : on ne saurait pas laquelle vaut."""
    path = tmp_path / "scenes.zip"
    write_archive(path, NOW, [_scene()])
    with warnings.catch_warnings(), zipfile.ZipFile(path, "a") as bundle:
        warnings.simplefilter("ignore")
        bundle.writestr("Dialogue/forgeron.json", b'{"nodes": []}')
    with pytest.raises(SceneArchiveUnreadableError):
        read_archive(path)


def test_every_single_flipped_byte_is_either_harmless_or_detected(tmp_path: Path) -> None:
    """Archive abîmée : jamais une autre exception, jamais un contenu faux rendu pour bon."""
    path = tmp_path / "scenes.zip"
    write_archive(path, NOW, [_scene()])
    intact = path.read_bytes()
    expected = read_archived_scene(path, "forgeron")
    detected = 0
    for position in range(len(intact)):
        path.write_bytes(
            intact[:position] + bytes([intact[position] ^ 0xFF]) + intact[position + 1 :]
        )
        try:
            assert read_archived_scene(path, "forgeron") == expected
        except SceneArchiveUnreadableError:
            detected += 1
    assert detected > len(intact) // 2


def test_failed_write_leaves_nothing(tmp_path: Path) -> None:
    """Une scène qui lève au milieu : ni archive, ni reste."""

    def scenes():
        yield _scene()
        raise OSError(28, "No space left on device")

    folder = tmp_path / "sauvegardes"
    folder.mkdir()
    with pytest.raises(OSError):
        write_archive(folder / "scenes.zip", NOW, scenes())
    assert list(folder.iterdir()) == []
