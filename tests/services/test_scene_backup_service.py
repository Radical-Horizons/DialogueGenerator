"""Sauvegardes de scènes : créer, faire tourner, récupérer (story 10.3, R4)."""

from __future__ import annotations

from dataclasses import replace
from datetime import datetime, timedelta, timezone
import errno
import json
from pathlib import Path
import shutil
import subprocess
import threading
from typing import Any, Callable

import pytest

from services import scene_recovery_service
from services.dialogue_access import DialogueAccessDeniedError
from services.scene_files import DialogueRevisionConflictError
from services.scene_recovery_service import SceneContentUnreadableError
from services.repositories.sqlite.connection import DatabaseConnection
from services.scene_backup_archive import (
    SceneArchiveUnreadableError,
    read_archive,
)
from services.scene_backup_scheduler import run_due_backup
from services.scene_backup_service import (
    DISK_FULL,
    NO_SCENE_LEFT,
    PARIS,
    READ_FAILED,
    SceneArchiveNotFoundError,
    SceneBackupError,
    backup_version_name,
)
from services.scene_version_service import scene_versions_dir
from tests.fixtures.scene_backup_library import (
    GUEST,
    LEA,
    MARC,
    SceneLibrary,
    assert_recovered,
    document,
)


@pytest.fixture
def library(tmp_path: Path, isolated_app_database: DatabaseConnection) -> SceneLibrary:
    """Bibliothèque vide, à 4 h du matin."""
    return SceneLibrary(tmp_path, isolated_app_database)


def _zips(library: SceneLibrary) -> list[str]:
    return sorted(path.name for path in library.backups.glob("*.zip"))


# --- Échéance, rotation, retard ------------------------------------------------------------------


def test_backup_is_due_once_per_paris_day_after_four(library: SceneLibrary) -> None:
    """L'échéance se lit dans les archives : un redémarrage n'en double ni n'en perd aucune."""
    library.clock.now = datetime(2026, 12, 24, 2, 59, tzinfo=timezone.utc)
    assert not library.service.is_due()
    library.clock.advance(minutes=1)
    assert library.service.is_due()
    run_due_backup(library.service)
    assert not library.backup_service().is_due()

    # 23 h 30 UTC est déjà le lendemain à Paris, mais pas encore 4 h.
    library.clock.now = datetime(2026, 12, 24, 23, 30, tzinfo=timezone.utc)
    assert not library.backup_service().is_due()
    # Serveur éteint la nuit : rattrapée au démarrage, dans la journée.
    library.clock.now = datetime(2026, 12, 25, 15, 0, tzinfo=timezone.utc)
    restarted = library.backup_service()
    assert restarted.is_due()
    run_due_backup(restarted)
    assert len(_zips(library)) == 2


def test_summer_time_moves_the_hour_with_paris(library: SceneLibrary) -> None:
    """4 h à Paris en été, c'est 2 h UTC."""
    library.clock.now = datetime(2026, 7, 1, 1, 59, tzinfo=timezone.utc)
    assert not library.service.is_due()
    library.clock.advance(minutes=1)
    assert library.service.is_due()


def test_200_days_keep_14_daily_and_6_monthly(library: SceneLibrary) -> None:
    """R4, rotation : les 14 derniers jours et la première de chacun des 6 derniers mois."""
    library.write("forgeron", document("Bonjour."))
    first_day = library.clock.now
    for _ in range(200):
        run_due_backup(library.service)
        library.clock.advance(days=1)
    library.clock.advance(days=-1)

    archives = library.service.overview().archives
    last = (first_day + timedelta(days=199)).astimezone(PARIS).date()
    daily = [archive.day for archive in archives if archive.kept_as == "daily"]
    monthly = [archive.day for archive in archives if archive.kept_as == "monthly"]
    assert daily == [last - timedelta(days=age) for age in range(14)]
    # 11 juillet 2027 : le 1er juillet est encore dans les 14 jours, d'où cinq autres mois.
    assert last.isoformat() == "2027-07-11"
    in_window = [day for day in daily if day.day == 1]
    assert [day.isoformat() for day in in_window + monthly] == [
        "2027-07-01", "2027-06-01", "2027-05-01", "2027-04-01", "2027-03-01", "2027-02-01",
    ]
    assert len(archives) == len(_zips(library))


def test_todays_first_archive_survives_many_requests(library: SceneLibrary) -> None:
    """Celle du matin contient encore la scène supprimée depuis ; à minuit, une seule reste."""
    library.write("forgeron", document("Bonjour."))
    library.write("éthérée", document("Seule."))
    morning = library.service.create()
    library.delete()
    for _ in range(15):
        library.clock.advance(minutes=5)
        last = library.service.create()

    archives = library.service.overview().archives
    assert len(archives) == 10
    assert archives[-1].id == morning.id
    library.service.recover(morning.id, "forgeron", MARC)
    assert library.line() == "Bonjour."

    library.clock.advance(days=1)
    tomorrow = library.service.create()
    assert [archive.id for archive in library.service.overview().archives] == [tomorrow.id, last.id]


def test_two_archives_in_the_same_second_do_not_replace_each_other(library: SceneLibrary) -> None:
    """Le nom porte la seconde : la suivante prend celle d'après."""
    assert library.service.create().id != library.service.create().id
    assert len(_zips(library)) == 2


def test_undeletable_archive_is_logged(
    library: SceneLibrary, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """R4, rotation : la sauvegarde du jour réussit quand même."""
    for _ in range(14):
        library.service.create()
        library.clock.advance(days=1)
    monkeypatch.setattr(Path, "unlink", _refuse_zip(Path.unlink))
    library.service.create()
    library.clock.advance(days=1)
    library.service.create()

    assert "Ancienne archive non effaçable" in caplog.text
    assert len(library.service.overview().archives) == 16


def test_archive_unreadable_for_a_moment_survives_the_rotation(
    library: SceneLibrary, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Seule une archive vérifiée abîmée s'efface ; une erreur de lecture passagère, non."""
    library.write("forgeron", document("Bonjour."))
    monthly = library.service.create()
    library.clock.advance(days=1)
    damaged = library.service.create()
    damaged.path.write_bytes(b"PK")
    for _ in range(14):
        library.clock.advance(days=1)
        library.service.create()
    assert monthly.path.exists() and not damaged.path.exists()

    def held(path: Path) -> Any:
        if path == monthly.path:
            raise PermissionError(errno.EACCES, "Accès refusé")
        return read_archive(path)

    restarted = library.backup_service()
    with monkeypatch.context() as patch:
        patch.setattr("services.scene_backup_service.read_archive", held)
        library.clock.advance(days=1)
        restarted.create()
        assert restarted.find(monthly.id).manifest is None
    kept = {archive.id: archive.kept_as for archive in restarted.overview().archives}
    assert kept[monthly.id] == "monthly"


def _refuse_zip(unlink: Callable[..., None]) -> Callable[..., None]:
    def refuse(path: Path, missing_ok: bool = False) -> None:
        if path.suffix == ".zip":
            raise PermissionError(errno.EACCES, "Accès refusé")
        unlink(path, missing_ok=missing_ok)

    return refuse


def test_late_without_archive_then_after_three_days(library: SceneLibrary) -> None:
    """R4, retard."""
    overview = library.service.overview()
    assert (overview.late, overview.late_days) == (True, None)
    library.service.create()
    assert (library.service.overview().late, library.service.overview().late_days) == (False, 0)
    library.clock.advance(days=1)
    assert library.service.overview().late is False
    library.clock.advance(days=2)
    overview = library.backup_service().overview()
    assert (overview.late, overview.late_days) == (True, 3)


# --- Créer ----------------------------------------------------------------------------------------


def test_simultaneous_requests_share_one_backup(
    library: SceneLibrary, monkeypatch: pytest.MonkeyPatch
) -> None:
    """R4, à la demande : une seule à la fois, les deux ont son résultat."""
    library.write("forgeron", document("Bonjour."))
    entered, go = threading.Event(), threading.Event()
    calls: list[str] = []
    read = library.persistence.recovery.read_files

    def slow_read(base_dir: Path, document_id: str) -> Any:
        calls.append(document_id)
        entered.set()
        assert go.wait(10)
        return read(base_dir, document_id)

    monkeypatch.setattr(library.persistence.recovery, "read_files", slow_read)
    results: list[str] = []
    threads = [
        threading.Thread(target=lambda: results.append(library.service.create().id))
        for _ in range(2)
    ]
    threads[0].start()
    assert entered.wait(10)
    assert library.service.overview().running
    threads[1].start()
    threads[1].join(0.2)
    assert threads[1].is_alive()
    go.set()
    for thread in threads:
        thread.join(10)

    assert calls == ["forgeron"]
    assert len(results) == 2 and len(set(results)) == 1
    assert not library.service.overview().running


def test_full_disk_leaves_no_partial_archive_and_says_so(
    library: SceneLibrary, monkeypatch: pytest.MonkeyPatch
) -> None:
    """R4, à la demande : message, aucune archive partielle, alerte le lendemain, essai dans l'heure."""
    library.write("forgeron", document("Bonjour."))
    library.service.create()
    library.clock.advance(days=1)

    def full(*_: Any, **__: Any) -> None:
        raise OSError(errno.ENOSPC, "No space left on device")

    monkeypatch.setattr("services.scene_backup_archive.zipfile.ZipFile.writestr", full)
    with pytest.raises(SceneBackupError) as caught:
        library.service.create()
    assert caught.value.reason == DISK_FULL
    assert len(_zips(library)) == 1
    assert not [path for path in library.backups.iterdir() if path.name.startswith(".")]
    overview = library.service.overview()
    assert (overview.late, overview.failure) == (True, DISK_FULL)

    assert not library.service.is_due()
    library.clock.advance(hours=1)
    assert library.service.is_due()
    monkeypatch.undo()
    run_due_backup(library.service)
    assert library.service.overview().failure is None


def test_scene_that_cannot_be_read_from_disk_fails_the_backup(
    library: SceneLibrary, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Une archive incomplète passerait pour bonne."""
    library.write("forgeron", document("Bonjour."))

    def broken(*_: Any) -> None:
        raise OSError(errno.EIO, "Input/output error")

    monkeypatch.setattr(library.persistence.recovery, "read_files", broken)
    with pytest.raises(SceneBackupError) as caught:
        library.service.create()
    assert caught.value.reason == READ_FAILED
    assert _zips(library) == []


def test_vanished_scenes_folder_fails_the_backup(library: SceneLibrary) -> None:
    """Une archive vide passerait pour bonne et chasserait les autres en 14 nuits."""
    library.service.create()
    library.clock.advance(days=1)
    # Aucune scène depuis toujours : rien n'a disparu.
    assert library.service.create().manifest is not None
    library.write("forgeron", document("Bonjour."))
    library.clock.advance(days=1)
    full = library.service.create()
    library.clock.advance(days=1)
    shutil.rmtree(library.base_dir)
    library.base_dir.mkdir()

    before = _zips(library)
    restarted = library.backup_service()
    with pytest.raises(SceneBackupError) as caught:
        restarted.create()
    assert caught.value.reason == NO_SCENE_LEFT
    assert _zips(library) == before
    assert not [path for path in library.backups.iterdir() if path.name.startswith(".")]
    overview = restarted.overview()
    assert (overview.late, overview.failure) == (True, NO_SCENE_LEFT)

    restarted.recover(full.id, "forgeron", MARC)
    assert restarted.create().manifest is not None
    assert restarted.overview().failure is None


def test_burst_of_writes_is_never_refused_nor_half_archived(library: SceneLibrary) -> None:
    """R4, écriture en cours : l'archive est lisible et chaque scène y est d'un seul tenant."""
    scenes = [f"scene-{number}" for number in range(4)]
    for scene_id in scenes:
        library.write(scene_id, {**document("0"), "scene": {"brief": "0"}})
    stop = threading.Event()
    errors: list[BaseException] = []
    written = [0]

    def burst() -> None:
        try:
            while not stop.is_set():
                written[0] += 1
                text = str(written[0]) * 200
                for scene_id in scenes:
                    library.write(scene_id, {**document(text), "scene": {"brief": text}})
        except BaseException as exc:
            errors.append(exc)

    writer = threading.Thread(target=burst)
    writer.start()
    try:
        archives = []
        for _ in range(4):
            archives.append(library.service.create())
            library.clock.advance(seconds=5)
    finally:
        stop.set()
        writer.join(30)

    assert errors == [] and written[0] > 0
    for archive in archives:
        manifest = read_archive(archive.path)
        assert [scene.document_id for scene in manifest.scenes] == scenes
        assert all(scene.readable for scene in manifest.scenes)


def test_leftovers_of_a_killed_server_are_removed(library: SceneLibrary) -> None:
    """Un arrêt au milieu laisse un temporaire, jamais une archive."""
    archive = library.service.create()
    leftover = library.backups / ".scenes-20261224T030000Z.zip.abc.tmp"
    leftover.write_bytes(b"PK")
    library.backup_service().discard_leftovers()
    assert not leftover.exists() and archive.path.exists()


# --- Archive abîmée, archive déposée -----------------------------------------------------------


def test_damaged_archive_is_flagged_and_the_others_stay_usable(library: SceneLibrary) -> None:
    """R4, archive abîmée : aucune scène modifiée, l'autre archive sert."""
    library.write_complete_scene()
    good = library.service.create()
    library.clock.advance(days=1)
    bad = library.service.create()
    content = bytearray(bad.path.read_bytes())
    content[40] ^= 0xFF
    bad.path.write_bytes(content)
    library.delete()
    before = library.tree()

    listed = {archive.id: archive for archive in library.service.overview().archives}
    assert listed[bad.id].manifest is None and listed[good.id].manifest is not None
    with pytest.raises(SceneArchiveUnreadableError):
        library.service.scenes(bad.id)
    with pytest.raises(SceneArchiveUnreadableError):
        library.service.recover(bad.id, "forgeron", MARC)
    assert library.tree() == before
    assert library.service.recover(good.id, "forgeron", MARC).scene.outcome == "recreated"
    # Illisible, elle ne tient pas lieu de sauvegarde du jour.
    assert library.service.is_due()


def test_archive_dropped_by_hand_is_listed_by_its_manifest_and_never_rotated(
    library: SceneLibrary,
) -> None:
    """Après la perte du serveur, on dépose l'archive tirée du dépôt privé."""
    library.write_complete_scene()
    library.write("éthérée", document("Seule."))
    library.service.create().path.rename(library.backups / "depuis le dépôt.zip")
    library.delete()
    library.clock.advance(days=60)
    service = library.backup_service()
    assert service.is_due()
    service.create()

    dropped = service.overview().archives[1]
    assert (dropped.id, dropped.kept_as) == ("depuis le dépôt", None)
    assert dropped.day.isoformat() == "2026-12-24"
    assert service.recover("depuis le dépôt", "forgeron", MARC).scene.outcome == "recreated"


def test_unknown_archive_or_scene_is_not_found(library: SceneLibrary) -> None:
    """L'identifiant se cherche dans le dossier, il ne bâtit jamais un chemin."""
    library.write("forgeron", document("Bonjour."))
    archive = library.service.create()
    shutil.copy(archive.path, library.backups.parent / "dehors.zip")
    for archive_id in ("inconnue", "../dehors", "", ".", archive.path.name):
        with pytest.raises(SceneArchiveNotFoundError):
            library.service.find(archive_id)
    with pytest.raises(SceneArchiveNotFoundError):
        library.service.recover(archive.id, "../forgeron", MARC)


# --- Récupérer une scène absente ------------------------------------------------------------------


def test_deleted_scene_comes_back_whole_to_its_owner(library: SceneLibrary) -> None:
    """R4, scène supprimée : contenus à l'octet, propriétaire et dates d'origine, dernier auteur inconnu."""
    library.write_complete_scene()
    files = library.files()
    entry = library.index.find_by_document_id("forgeron")
    versions = library.versions.list_versions(library.base_dir, "forgeron")
    archive = library.service.create()
    library.delete()
    assert library.files() == {}

    recovery = library.service.recover(archive.id, "forgeron", LEA)

    assert (recovery.scene.outcome, recovery.scene.owner_kept) == ("recreated", True)
    assert len([name for name in files if name.endswith(".meta")]) == 3
    assert_recovered(files, library.files())
    assert entry is not None
    assert library.index.find_by_document_id("forgeron") == replace(entry, last_modified_by=None)
    current, listed = library.persistence.history.list_versions(library.base_dir, "forgeron", MARC)
    assert listed == versions
    assert current is not None and (current.at, current.by) == ("2026-12-20T17:45:12Z", None)
    modified = datetime.fromtimestamp(
        (library.base_dir / "forgeron.json").stat().st_mtime, tz=timezone.utc
    )
    assert modified == datetime(2026, 12, 20, 17, 45, 12, tzinfo=timezone.utc)
    # Et elle s'écrit de nouveau, à la suite de sa révision.
    library.write("forgeron", document("Suite."))
    assert library.line() == "Suite."


def test_scene_of_a_vanished_owner_goes_to_who_recovers_it(library: SceneLibrary) -> None:
    """R4, scène supprimée : propriétaire disparu."""
    library.write("forgeron", document("Bonjour."))
    archive = library.service.create()
    library.delete()
    library.database.execute("DELETE FROM users WHERE id = 'marc-1'")

    recovery = library.service.recover(archive.id, "forgeron", LEA)

    assert (recovery.scene.owner_kept, recovery.scene.can_open) == (False, True)
    entry = library.index.find_by_document_id("forgeron")
    assert entry is not None and (entry.owner_id, entry.last_modified_by) == ("lea-1", None)


def test_scene_archived_without_owner_goes_to_who_recovers_it(library: SceneLibrary) -> None:
    """Une scène posée à la main n'a pas d'entrée d'index, donc jamais eu de propriétaire."""
    path = library.base_dir / "forgeron.json"
    path.write_text(json.dumps(document("Bonjour.")), encoding="utf-8")
    archive = library.service.create()
    assert archive.manifest is not None and archive.manifest.scenes[0].owner_id is None
    path.unlink()

    recovery = library.service.recover(archive.id, "forgeron", LEA)

    assert (recovery.scene.outcome, recovery.scene.owner_kept, recovery.scene.can_open) == (
        "recreated",
        False,
        True,
    )
    entry = library.index.find_by_document_id("forgeron")
    assert entry is not None and (entry.owner_id, entry.last_modified_by) == ("lea-1", None)


def test_leftovers_of_another_scene_do_not_mix_with_the_recovered_one(
    library: SceneLibrary,
) -> None:
    """Des compagnons orphelins sont remplacés, pas mêlés à la scène qui revient."""
    library.write("forgeron", document("Bonjour."))
    archive = library.service.create()
    files = library.files()
    library.delete()
    orphan_sheet = library.assets / "Scenes" / "forgeron.scene.json"
    orphan_sheet.parent.mkdir(exist_ok=True)
    orphan_sheet.write_text('{"brief": "autre"}', encoding="utf-8")
    orphan_versions = scene_versions_dir(library.base_dir, "forgeron")
    orphan_versions.mkdir(parents=True)
    (orphan_versions / "index.json").write_text("[]", encoding="utf-8")

    library.service.recover(archive.id, "forgeron", MARC)
    assert_recovered(files, library.files())
    assert list((library.assets / "Versions").iterdir()) == []


def _write_from(library: SceneLibrary, line: str, revision: int, **options: Any) -> int:
    """Enregistrement d'un onglet, à la révision qu'il croit être la bonne."""
    return library.persistence.write_document(
        library.base_dir, "forgeron", document(line), revision, MARC, must_exist=True, **options
    )


def _revision(library: SceneLibrary) -> int:
    return library.persistence.read_document(library.base_dir, "forgeron", MARC).revision


def _keeps_its_scene(refused: DialogueRevisionConflictError, tab: int) -> bool:
    """Même règle que l'éditeur (`isAheadOfRecovery`) : sa scène entière, sinon une fusion."""
    return (refused.recovered_from_revision or 0) < tab < (refused.recovered_revision or 0)


def _refused(library: SceneLibrary, line: str, revision: int) -> DialogueRevisionConflictError:
    with pytest.raises(DialogueRevisionConflictError) as refused:
        _write_from(library, line, revision)
    return refused.value


def _recovered_scene(library: SceneLibrary) -> int:
    """Scène archivée tôt, écrite encore cinq fois, supprimée puis récupérée ; révision de l'onglet."""
    library.write("forgeron", document("Veille."))
    archive = library.service.create()
    for step in range(5):
        library.clock.advance(minutes=30)
        library.write("forgeron", document(f"Travail du jour {step}."))
    tab = _revision(library)
    library.delete()
    library.service.recover(archive.id, "forgeron", MARC)
    return tab


def test_a_tab_opened_before_the_recovery_never_matches_its_revision(library: SceneLibrary) -> None:
    """L'onglet est refusé avec de quoi savoir pourquoi, même quand la scène récupérée a été réécrite."""
    tab = _recovered_scene(library)

    for step in range(7):
        assert _keeps_its_scene(_refused(library, "Onglet.", tab), tab)
        library.write("forgeron", document(f"Après {step}."))


def test_the_recovered_state_goes_to_versions_when_the_tab_keeps_its_scene(
    library: SceneLibrary,
) -> None:
    """L'état récupéré reste lisible ; un autre onglet au même point se réunit alors à la scène gardée."""
    tab = _recovered_scene(library)

    _write_from(
        library,
        "Travail du jour, suite.",
        _revision(library),
        version_origin="recovery",
        recovered_from_revision=tab,
    )

    assert library.line() == "Travail du jour, suite."
    _, versions = library.persistence.history.list_versions(library.base_dir, "forgeron", MARC)
    kept = next(version for version in versions if version.origin == "recovery")
    _, state = library.persistence.history.read_version(library.base_dir, "forgeron", kept.id, MARC)
    assert state.document["nodes"][0]["line"] == "Veille."
    assert not _keeps_its_scene(_refused(library, "Autre onglet.", tab), tab)


def test_the_most_advanced_tab_wins_even_if_it_writes_last(library: SceneLibrary) -> None:
    """Un onglet en retard qui écrit le premier ne fait pas passer le travail du jour pour supprimé."""
    latest = _recovered_scene(library)
    behind = latest - 2

    refused = _refused(library, "Midi.", behind)
    assert _keeps_its_scene(refused, behind)
    _write_from(
        library, "Midi.", refused.revision, version_origin="recovery", recovered_from_revision=behind
    )
    library.write("forgeron", document("Midi, suite."))

    refused = _refused(library, "Travail du jour, suite.", latest)
    assert _keeps_its_scene(refused, latest)
    _write_from(
        library,
        "Travail du jour, suite.",
        refused.revision,
        version_origin="recovery",
        recovered_from_revision=latest,
    )
    # L'onglet du midi, rouvert sur sa vieille page, ne remplace plus rien.
    assert not _keeps_its_scene(_refused(library, "Midi.", behind), behind)


def test_a_tab_older_than_the_archive_merges_with_it(library: SceneLibrary) -> None:
    """L'archive contient déjà ce que cet onglet avait enregistré : il n'est pas plus avancé."""
    _recovered_scene(library)
    assert not _keeps_its_scene(_refused(library, "Vieil onglet.", 1), 1)


def test_a_second_recovery_still_knows_the_tabs_of_the_first(library: SceneLibrary) -> None:
    """Le travail d'un onglet d'avant la première récupération n'est dans aucune des deux archives."""
    tab = _recovered_scene(library)
    library.write("forgeron", document("Après la première."))
    library.clock.advance(minutes=30)
    archive = library.service.create()
    library.delete()
    library.service.recover(archive.id, "forgeron", MARC)
    assert _keeps_its_scene(_refused(library, "Onglet.", tab), tab)


def test_the_edit_journal_says_it_was_recovered_too(library: SceneLibrary) -> None:
    """Les options payées après l'archive ne sont plus que dans l'onglet : il doit le savoir."""
    library.write_complete_scene()
    archive = library.service.create()
    journals = library.assets / "Journal"
    scene = (library.base_dir, journals, "forgeron")
    tab = library.persistence.journal.write(*scene, {"entries": {"START": {}}}, 2, MARC)
    library.delete()
    library.service.recover(archive.id, "forgeron", MARC)

    for _ in range(3):
        with pytest.raises(DialogueRevisionConflictError) as refused:
            library.persistence.journal.write(*scene, {"entries": {}}, tab, MARC)
        assert refused.value.recovered_revision is not None
        assert tab < refused.value.recovered_revision <= refused.value.revision
        library.persistence.journal.write(
            *scene, {"entries": {}}, refused.value.revision, MARC
        )


def test_an_old_sidecar_without_recovery_stays_valid(library: SceneLibrary) -> None:
    """Un ``.meta`` d'avant ce champ, ou absent, dit « jamais récupérée »."""
    library.write("forgeron", document("Départ."))
    meta = library.base_dir / "forgeron.meta"
    meta.write_text('{"revision": 4}', encoding="utf-8")

    assert _write_from(library, "Suite.", 4) == 5
    read = library.persistence.read_document(library.base_dir, "forgeron", MARC)
    assert (read.revision, read.recovered_revision) == (5, None)
    meta.unlink()
    read = library.persistence.read_document(library.base_dir, "forgeron", MARC)
    assert (read.revision, read.recovered_revision) == (1, None)


FAILURES = ["document", "scene_file", "dates", "versions", "version_file", "index"]


def _break(library: SceneLibrary, step: str, monkeypatch: pytest.MonkeyPatch) -> None:
    """Fait échouer une seule étape de la récupération."""

    def fail(*_: Any, **__: Any) -> None:
        raise OSError(errno.EIO, "panne")

    if step == "document":
        monkeypatch.setattr(scene_recovery_service, "create_file", fail)
    elif step == "scene_file":
        replace_file = scene_recovery_service.replace_file

        def replace(path: Path, content: bytes) -> None:
            # Au dernier compagnon : les autres sont déjà écrits. Une seule fois : la remise en état passe.
            if path.name.endswith(".journal.meta") and not broken:
                broken.append(path)
                fail()
            replace_file(path, content)

        broken: list[Path] = []
        monkeypatch.setattr(scene_recovery_service, "replace_file", replace)
    elif step == "dates":
        monkeypatch.setattr(scene_recovery_service.os, "utime", fail)
    elif step == "versions":
        monkeypatch.setattr(library.versions, "installing", fail)
    elif step == "version_file":
        write_bytes = Path.write_bytes

        def write(path: Path, content: bytes) -> int:
            if path.parent.name == "forgeron.versions" and path.name == "index.json":
                fail()
            return write_bytes(path, content)

        monkeypatch.setattr(Path, "write_bytes", write)
    else:
        monkeypatch.setattr(library.index, "put", fail)


@pytest.mark.parametrize("orphans", [False, True])
@pytest.mark.parametrize("step", FAILURES)
def test_recovery_failing_midway_leaves_nothing(
    library: SceneLibrary, step: str, orphans: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Preuve exigée : ni fichier, ni dossier de versions, ni entrée d'index, à chaque étape.

    ``orphans`` : ce qui traînait d'avant (versions, entrée d'index) revient tel quel.
    """
    library.write_complete_scene()
    archive = library.service.create()
    if orphans:
        (library.base_dir / "forgeron.json").unlink()
    else:
        library.delete()
    files, folders = library.tree(), library.folders()
    entry = library.index.find_by_document_id("forgeron")
    assert (entry is not None) == orphans

    with monkeypatch.context() as patch:
        _break(library, step, patch)
        with pytest.raises(OSError):
            library.service.recover(archive.id, "forgeron", MARC)

    assert library.tree() == files
    assert library.folders() == folders
    assert library.index.find_by_document_id("forgeron") == entry
    assert library.service.recover(archive.id, "forgeron", MARC).scene.outcome == "recreated"
    assert library.line() == "Approchez."


def test_failing_search_index_or_audit_undoes_nothing(
    library: SceneLibrary, monkeypatch: pytest.MonkeyPatch
) -> None:
    """La recherche se reconstruit ; la scène, non."""

    class BrokenIndex:
        def index_document(self, *_: Any) -> None:
            raise RuntimeError("panne")

    library.write("forgeron", document("Bonjour."))
    archive = library.service.create()
    library.delete()
    monkeypatch.setattr(library.persistence, "_dialogue_index_service", BrokenIndex())
    assert library.service.recover(archive.id, "forgeron", MARC).scene.outcome == "recreated"
    assert library.line() == "Bonjour."


# --- Récupérer une scène présente -----------------------------------------------------------------


def _versions(library: SceneLibrary) -> list[tuple[str, str | None]]:
    listed = library.versions.list_versions(library.base_dir, "forgeron")
    return [(version.origin, version.name) for version in listed]


def test_existing_scene_only_gains_a_named_version(library: SceneLibrary) -> None:
    """R4, scène existante : contenu et révision intacts, sans doublon, sans droit d'édition."""
    library.write("forgeron", document("Avant."))
    archive = library.service.create()
    library.clock.advance(hours=5)
    library.write("forgeron", document("Maintenant."))
    before = {
        path: content for path, content in library.files().items() if "Versions/" not in path
    }
    entry = library.index.find_by_document_id("forgeron")

    for _ in range(2):
        recovery = library.service.recover(archive.id, "forgeron", LEA)
        assert recovery.scene.outcome == "version_added"
        assert recovery.version_name == "Sauvegarde du 24 décembre 2026"

    after = {path: content for path, content in library.files().items() if "Versions/" not in path}
    assert after == before
    assert library.index.find_by_document_id("forgeron") == entry
    versions = library.versions.list_versions(library.base_dir, "forgeron")
    assert sorted((version.origin, version.name) for version in versions if version.name) == [
        ("backup", "Sauvegarde du 24 décembre 2026")
    ]
    backup = next(version for version in versions if version.origin == "backup")
    assert backup.by is None
    _, state = library.versions.read_version(library.base_dir, "forgeron", backup.id)
    assert state.document["nodes"][0]["line"] == "Avant."


def test_a_scene_brought_back_is_closed_to_guests(library: SceneLibrary) -> None:
    """Revenue de l'archive, ou sous un nom resté à l'index : on l'ouvre de nouveau si on le veut."""
    library.write("forgeron", document("Bonjour."))
    library.index.set_guest_visible("forgeron", True)
    archive = library.service.create()
    library.delete()
    library.service.recover(archive.id, "forgeron", MARC)
    assert library.index.find_by_document_id("forgeron").guest_visible is False

    library.index.set_guest_visible("forgeron", True)
    (library.base_dir / "forgeron.json").unlink()
    library.service.recover(archive.id, "forgeron", MARC)
    assert library.index.find_by_document_id("forgeron").guest_visible is False


def test_scene_deleted_then_recreated_under_the_same_id_is_never_overwritten(
    library: SceneLibrary, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Preuve exigée : la présence se décide à l'écriture, sous verrou, d'après le fichier."""
    library.write_complete_scene()
    archive = library.service.create()
    library.delete()
    assert dict((s.document_id, here) for s, here in library.service.scenes(archive.id)) == {
        "forgeron": False
    }

    # Recréée entre la lecture de l'archive et l'écriture : l'écran la croyait absente.
    recover_scene = library.persistence.recovery.recover

    def recreated_meanwhile(*arguments: Any) -> Any:
        library.write("forgeron", document("Toute neuve."), LEA)
        return recover_scene(*arguments)

    monkeypatch.setattr(library.persistence.recovery, "recover", recreated_meanwhile)
    recovery = library.service.recover(archive.id, "forgeron", MARC)

    assert recovery.scene.outcome == "version_added"
    assert library.line() == "Toute neuve."
    entry = library.index.find_by_document_id("forgeron")
    assert entry is not None and entry.owner_id == "lea-1"
    versions = library.versions.list_versions(library.base_dir, "forgeron")
    assert [version.name for version in versions] == ["Sauvegarde du 24 décembre 2026"]


def test_scene_created_by_another_process_at_the_last_moment_is_kept(
    library: SceneLibrary, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Même sans le verrou, la création exclusive du fichier tranche."""
    library.write("forgeron", document("Avant."))
    archive = library.service.create()
    library.delete()
    create_file = scene_recovery_service.create_file

    def beaten(path: Path, content: bytes) -> None:
        path.write_text(json.dumps(document("Toute neuve.")), encoding="utf-8")
        create_file(path, content)

    monkeypatch.setattr(scene_recovery_service, "create_file", beaten)
    assert library.service.recover(archive.id, "forgeron", MARC).scene.outcome == "version_added"
    assert library.line() == "Toute neuve."


def test_backup_version_neither_shifts_the_ten_minutes_nor_hides_the_deletion_version(
    library: SceneLibrary,
) -> None:
    """Preuve exigée : les règles « quand garder » ne voient pas la version d'une archive."""
    library.write("forgeron", _long_document("Départ."))
    archive = library.service.create()
    library.clock.advance(minutes=1)
    library.write("forgeron", _long_document("Première."))
    assert _versions(library) == [("writing", None)]

    library.clock.advance(minutes=9)
    library.service.recover(archive.id, "forgeron", MARC)
    library.clock.advance(minutes=2)
    library.write("forgeron", _long_document("Onze minutes après."))
    assert sorted(origin for origin, _ in _versions(library)) == ["backup", "writing", "writing"]

    # La réplique supprimée n'est que dans la version de l'archive, pas dans la dernière gardée.
    library.clock.advance(minutes=1)
    library.write("forgeron", _long_document("Onze minutes après.", "Réécrite."))
    library.service.recover(library.service.create().id, "forgeron", MARC)
    library.write("forgeron", document("Onze minutes après."))
    assert [origin for origin, _ in _versions(library)].count("deletion") == 1


def _long_document(line: str, second: str = "Et ensuite ?") -> dict[str, Any]:
    content = document(line)
    content["nodes"].append({"id": "SUITE", "speaker": "PNJ", "line": second})
    return content


def test_backup_version_is_listed_at_the_date_of_its_state(library: SceneLibrary) -> None:
    """La liste reste chronologique, bien que la version soit la dernière ajoutée."""
    library.write("forgeron", document("Un."))
    library.database.execute("UPDATE dialogues_index SET updated_at = '2026-12-20 10:00:00'")
    archive = library.service.create()
    for day in (22, 23):
        library.database.execute(
            "UPDATE dialogues_index SET updated_at = ?", (f"2026-12-{day} 10:00:00",)
        )
        library.clock.advance(hours=1)
        library.write("forgeron", document(f"Jour {day}."))
    library.service.recover(archive.id, "forgeron", MARC)

    versions = library.versions.list_versions(library.base_dir, "forgeron")
    assert [version.at[:10] for version in versions] == ["2026-12-23", "2026-12-22", "2026-12-20"]
    assert versions[-1].origin == "backup"


def test_archived_scene_with_broken_json(library: SceneLibrary) -> None:
    """Absente : elle revient telle quelle. Présente : aucune version ne peut en être tirée."""
    library.write("forgeron", document("Bonjour."))
    path = library.base_dir / "forgeron.json"
    path.write_bytes(b'{"nodes": [')
    archive = library.service.create()
    path.write_text(json.dumps(document("Réparée.")), encoding="utf-8")
    before = library.tree()
    with pytest.raises(SceneContentUnreadableError):
        library.service.recover(archive.id, "forgeron", MARC)
    assert library.tree() == before

    library.delete()
    library.service.recover(archive.id, "forgeron", MARC)
    assert path.read_bytes() == b'{"nodes": ['


def test_guest_recovers_nothing(library: SceneLibrary) -> None:
    """Le service refuse aussi, sans compter sur la route."""
    library.write("forgeron", document("Bonjour."))
    archive = library.service.create()
    library.delete()
    before = library.tree()
    with pytest.raises(DialogueAccessDeniedError):
        library.service.recover(archive.id, "forgeron", GUEST)
    assert library.tree() == before


def test_version_name_uses_the_paris_day() -> None:
    """23 h 30 UTC le 30 novembre, c'est le 1er décembre à Paris."""
    late = datetime(2026, 11, 30, 23, 30, tzinfo=timezone.utc)
    assert backup_version_name(late) == "Sauvegarde du 1er décembre 2026"


# --- Survie au déploiement ------------------------------------------------------------------------


def test_archives_survive_a_deployment_reset(library: SceneLibrary, tmp_path: Path) -> None:
    """Critère d'acceptation : ``git reset --hard`` puis ``git clean -xfd`` sur le dossier de l'app."""

    def git(*arguments: str) -> None:
        subprocess.run(
            ["git", "-c", "user.name=t", "-c", "user.email=t@t.invalid", *arguments],
            cwd=library.assets,
            check=True,
            capture_output=True,
        )

    git("init", "--quiet")
    git("commit", "--quiet", "--allow-empty", "-m", "app")
    library.write_complete_scene()
    archive = library.service.create()
    git("reset", "--hard")
    git("clean", "-xfd")
    assert library.files() == {}

    library.base_dir.mkdir(parents=True, exist_ok=True)
    after = library.backup_service()
    assert after.overview().archives[0].manifest is not None
    after.recover(archive.id, "forgeron", MARC)
    assert library.line() == "Approchez."


def test_production_folder_is_outside_the_application(monkeypatch: pytest.MonkeyPatch) -> None:
    """Le déploiement remet le dossier de l'application à l'état du dépôt."""
    from services.configuration_service import DIALOGUE_GENERATOR_DIR, ConfigurationService

    config = ConfigurationService()
    monkeypatch.delenv("SCENE_BACKUP_DIR")
    monkeypatch.setenv("ENVIRONMENT", "production")
    assert config.get_scene_backup_dir() == Path.home() / "DialogueGenerator-sauvegardes"
    assert DIALOGUE_GENERATOR_DIR not in config.get_scene_backup_dir().parents
    monkeypatch.setenv("ENVIRONMENT", "development")
    assert config.get_scene_backup_dir() == DIALOGUE_GENERATOR_DIR / "data" / "scene_backups"
    assert config.get_scene_backup_git_url() is None


def test_written_manifest_is_what_the_list_shows(library: SceneLibrary) -> None:
    """La création nourrit le cache ; une relecture à froid dit la même chose."""
    library.write_complete_scene()
    library.service.create()
    warm = library.service.overview().archives
    assert warm == library.backup_service().overview().archives
