"""Copie des archives dans un dépôt Git : toujours un dépôt nu local (story 10.3, R4)."""

from __future__ import annotations

from datetime import datetime
import json
import logging
import os
from pathlib import Path
import subprocess
from typing import Any

import pytest

from services import scene_backup_remote
from services.author_data_backup import DATABASE_PATH
from services.repositories.sqlite.connection import DatabaseConnection
from services.scene_backup_archive import read_author_data, read_outside_tree
from services.scene_backup_remote import (
    ACCESS_DENIED,
    CLONE_DIRECTORY,
    GIT_MISSING,
    PUSH_REFUSED,
    SEND_FAILED,
    UNREACHABLE,
    SceneBackupRemote,
    SceneBackupRemoteError,
    _reason_of,
)
from services.scene_backup_scheduler import run_due_backup
from services.scene_backup_service import SceneBackupService
from tests.fixtures.scene_backup_library import MARC, SceneLibrary, assert_recovered, document


def _git(folder: Path, *arguments: str) -> bytes:
    environment = {name: value for name, value in os.environ.items() if not name.startswith("GIT_")}
    return subprocess.run(
        ["git", "-c", "user.name=t", "-c", "user.email=t@t.invalid", *arguments],
        cwd=folder,
        check=True,
        capture_output=True,
        env=environment,
    ).stdout


@pytest.fixture
def library(tmp_path: Path, isolated_app_database: DatabaseConnection) -> SceneLibrary:
    """Bibliothèque vide."""
    return SceneLibrary(tmp_path, isolated_app_database)


@pytest.fixture
def depot(tmp_path: Path) -> Path:
    """Dépôt privé vide, comme GitHub en crée un."""
    path = tmp_path / "dépôt privé.git"
    path.mkdir()
    _git(path, "init", "--quiet", "--bare", "--initial-branch=main")
    return path


def _service(library: SceneLibrary, depot: Path) -> SceneBackupService:
    return library.backup_service(SceneBackupRemote(library.backups, str(depot)))


def _run(service: SceneBackupService) -> None:
    run_due_backup(service)
    service.wait_for_sending(120)


def _subjects(depot: Path) -> list[str]:
    return _git(depot, "log", "--reverse", "--format=%s", "main").decode("utf-8").splitlines()


def test_two_days_then_unreachable_repository(
    library: SceneLibrary, depot: Path, caplog: pytest.LogCaptureFixture
) -> None:
    """R4, hors du serveur : deux états, puis l'échec et sa date, puis la reprise d'elle-même."""
    caplog.set_level(logging.DEBUG)
    service = _service(library, depot)
    assert service.overview().remote.status == "pending"
    library.write_complete_scene("forgeron")
    library.write("éthérée", document("Seule."))
    library.clock.now = library.clock.now.replace(hour=3, minute=0)
    _run(service)
    first = service.overview()
    assert (first.remote.status, first.remote.at) == ("sent", library.clock.now)

    library.delete("éthérée")
    library.clock.advance(days=1)
    _run(service)
    assert _subjects(depot) == [
        "Sauvegarde du 2026-12-24T03:00:00Z",
        "Sauvegarde du 2026-12-25T03:00:00Z",
    ]
    # Chaque état est l'arbre exact de son archive ; la scène supprimée reste dans l'historique.
    for revision, archive in zip(("main", "main~1"), service.overview().archives, strict=True):
        tree = read_outside_tree(archive.path)
        names = _git(depot, "ls-tree", "-r", "-z", "--name-only", revision).decode("utf-8")
        assert set(names.strip("\0").split("\0")) == {*tree, ".gitattributes"}
        for name, content in tree.items():
            assert _git(depot, "cat-file", "blob", f"{revision}:{name}") == content

    away = depot.rename(depot.with_name("ailleurs.git"))
    library.clock.advance(days=1)
    _run(service)
    overview = service.overview()
    assert (overview.remote.status, overview.remote.at) == ("failed", library.clock.now)
    assert overview.remote.reason == UNREACHABLE
    assert len(overview.archives) == 3 and not overview.late
    # L'état survit au redémarrage, sans adresse ni chemin.
    restarted = _service(library, depot)
    assert restarted.overview().remote == overview.remote
    state = (library.backups / "state.json").read_text(encoding="utf-8")
    for text in (state, caplog.text):
        assert "privé" not in text and depot.name not in text

    assert not restarted.send_is_due()
    library.clock.advance(hours=1)
    assert restarted.send_is_due()
    away.rename(depot)
    _run(restarted)
    assert restarted.overview().remote.status == "sent"
    assert len(_subjects(depot)) == 3


def test_archive_drawn_from_the_private_history_is_readable(
    library: SceneLibrary, depot: Path, tmp_path: Path
) -> None:
    """Critère d'acceptation : l'historique du dépôt est la seule copie restante."""
    service = _service(library, depot)
    library.write_complete_scene("forgeron")
    path = library.base_dir / "forgeron.json"
    # Fins de ligne et octets hors UTF-8 : rien ne doit être converti.
    path.write_bytes(path.read_bytes().replace(b"\n", b"\r\n"))
    library.write("L'éthérée — acte 2", document("Seule."))
    files = library.files()
    library.clock.now = library.clock.now.replace(hour=3, minute=0)
    _run(service)
    library.delete()
    library.clock.advance(days=1)
    _run(service)

    clone = tmp_path / "clone"
    _git(tmp_path, "-c", "core.autocrlf=true", "clone", "--quiet", str(depot), str(clone))
    for archive in service.overview().archives:
        archive.path.unlink()
    _git(clone, "config", "core.autocrlf", "true")
    _git(
        clone, "archive", "--format=zip", "-o", str(library.backups / "scenes-du-24.zip"), "main~1"
    )

    after = library.backup_service()
    dropped = after.find("scenes-du-24")
    assert dropped.manifest is not None and dropped.day.isoformat() == "2026-12-24"
    assert after.recover(dropped.id, "forgeron", MARC).scene.outcome == "recreated"
    assert_recovered(files, library.files())


def test_history_of_the_repository_is_kept_when_the_clone_is_lost_or_damaged(
    library: SceneLibrary, depot: Path
) -> None:
    """Un clone abîmé se refait ; l'historique distant sert de point de départ."""
    service = _service(library, depot)
    library.write("forgeron", document("Bonjour."))
    for day in range(3):
        if day:
            clone = library.backups / CLONE_DIRECTORY
            (clone / "HEAD").write_text("n'importe quoi", encoding="utf-8")
            library.clock.advance(days=1)
        _run(service)
        assert service.overview().remote.status == "sent"
    assert len(_subjects(depot)) == 3


def test_repository_with_other_commits_keeps_them(
    library: SceneLibrary, depot: Path, tmp_path: Path
) -> None:
    """Un README posé à la création, sur une autre branche par défaut, ne bloque pas l'envoi."""
    _git(depot, "symbolic-ref", "HEAD", "refs/heads/trunk")
    seed = tmp_path / "seed"
    seed.mkdir()
    _git(seed, "init", "--quiet", "--initial-branch=trunk")
    (seed / "README.md").write_text("Scènes", encoding="utf-8")
    _git(seed, "add", ".")
    _git(seed, "commit", "--quiet", "-m", "Premier")
    _git(seed, "push", "--quiet", str(depot), "trunk")
    service = _service(library, depot)
    _run(service)
    assert service.overview().remote.status == "sent"
    subjects = _git(depot, "log", "--format=%s", "trunk").decode("utf-8").splitlines()
    assert len(subjects) == 2 and subjects[-1] == "Premier"
    assert not _git(depot, "branch", "--list", "main").strip()


def test_first_setup_sends_the_archives_already_there(library: SceneLibrary, depot: Path) -> None:
    """Le dépôt réglé après coup reçoit un commit par archive, dans l'ordre, une seule fois."""
    for _ in range(3):
        library.service.create()
        library.clock.advance(days=1)
    library.clock.advance(days=-1)
    service = _service(library, depot)
    _run(service)
    assert _subjects(depot) == [f"Sauvegarde du 2026-12-{day}T03:00:00Z" for day in (24, 25, 26)]
    service.send()
    assert len(_subjects(depot)) == 3


def test_repository_that_refuses_the_push(library: SceneLibrary, depot: Path) -> None:
    """Refus dit en clair, archive locale intacte, clone gardé."""
    hook = depot / "hooks" / "pre-receive"
    hook.parent.mkdir(exist_ok=True)
    hook.write_text("#!/bin/sh\nexit 1\n", encoding="utf-8", newline="\n")
    hook.chmod(0o755)
    service = _service(library, depot)
    _run(service)
    overview = service.overview()
    assert (overview.remote.status, overview.remote.reason) == ("failed", PUSH_REFUSED)
    assert overview.archives[0].manifest is not None


def test_database_over_the_size_limit_does_not_stop_the_scenes(
    library: SceneLibrary, depot: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """GitHub refuse tout l'envoi pour un seul gros fichier : la base part coupée, et se rassemble."""
    limit = 32 * 1024
    hook = depot / "hooks" / "pre-receive"
    hook.parent.mkdir(exist_ok=True)
    hook.write_text(
        "#!/bin/sh\nread before after name\n"
        f"git ls-tree -r -l $after | awk '$4 > {limit} {{ exit 1 }}'\n",
        encoding="utf-8",
        newline="\n",
    )
    hook.chmod(0o755)
    library.write("forgeron", document("Bonjour."))
    service = _service(library, depot)
    archive = service.create()
    expected = read_outside_tree(archive.path)
    assert len(expected[DATABASE_PATH]) > 2 * limit
    service.send()
    assert service.overview().remote.reason == PUSH_REFUSED

    monkeypatch.setattr("services.author_data_backup.PART_BYTES", limit)
    service.send()

    assert service.overview().remote.status == "sent"
    copy = tmp_path / "archive.zip"
    _git(depot, "archive", "--format=zip", "-o", str(copy), "main")
    assert read_author_data(copy)[DATABASE_PATH] == expected[DATABASE_PATH]
    # Cette archive, remise dans le dossier des sauvegardes, repart de la même façon.
    assert read_outside_tree(copy).keys() == read_outside_tree(archive.path).keys()


def test_status_of_another_repository_does_not_count(library: SceneLibrary, depot: Path) -> None:
    """Changer d'adresse repart de zéro."""
    _run(_service(library, depot))
    other = library.backup_service(SceneBackupRemote(library.backups, str(depot) + "-autre"))
    assert other.overview().remote.status == "pending"
    assert other.send_is_due()
    assert library.backup_service().overview().remote.status == "off"


def test_no_repository_sends_nothing(library: SceneLibrary) -> None:
    """Réglage absent : aucun clone, aucun envoi."""
    _run(library.service)
    assert library.service.overview().remote.status == "off"
    assert not (library.backups / CLONE_DIRECTORY).exists()


def test_neither_address_nor_key_appears_in_the_commands(
    library: SceneLibrary, depot: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Environnement fermé : pas de question, clé seule, variables Git héritées retirées."""
    calls: list[tuple[list[str], dict[str, str]]] = []
    popen = subprocess.Popen

    def record(arguments: list[str], **options: Any) -> subprocess.Popen[bytes]:
        calls.append((arguments, options["env"]))
        return popen(arguments, **options)

    monkeypatch.setattr(scene_backup_remote.subprocess, "Popen", record)
    monkeypatch.setenv("GIT_DIR", "/ailleurs")
    monkeypatch.setenv("GIT_INDEX_FILE", "/ailleurs/index")
    remote = SceneBackupRemote(library.backups, str(depot), Path("/home/moi/clé d'envoi"))
    library.service.create()
    remote.send([(library.clock.now, library.service.overview().archives[0].path)])

    assert calls
    for arguments, environment in calls:
        assert not any(depot.name in argument for argument in arguments)
        assert "--force" not in arguments and not any(part.startswith("+") for part in arguments)
        assert "GIT_DIR" not in environment and "GIT_INDEX_FILE" not in environment
        assert environment["GIT_TERMINAL_PROMPT"] == "0"
        ssh = environment["GIT_SSH_COMMAND"]
        for option in ("BatchMode=yes", "IdentitiesOnly=yes", "StrictHostKeyChecking=accept-new"):
            assert option in ssh
        assert "'/home/moi/clé d'\"'\"'envoi'" in ssh


def test_missing_git_is_said(
    library: SceneLibrary, depot: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """``git`` introuvable : une raison, pas une trace."""
    monkeypatch.setattr(scene_backup_remote.shutil, "which", lambda *_, **__: None)
    service = _service(library, depot)
    _run(service)
    assert service.overview().remote.reason == GIT_MISSING


def test_hung_repository_is_abandoned(
    library: SceneLibrary, depot: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Délai borné : git est arrêté et le dépôt dit injoignable."""

    def hang(*_: Any, **__: Any) -> Any:
        raise subprocess.TimeoutExpired("git", 1)

    remote = SceneBackupRemote(library.backups, str(depot))
    killed: list[bool] = []
    monkeypatch.setattr(remote, "_kill", lambda process: (process.wait(30), killed.append(True)))
    monkeypatch.setattr(scene_backup_remote.subprocess.Popen, "communicate", hang)
    with pytest.raises(SceneBackupRemoteError) as caught:
        remote.send([])
    assert (caught.value.reason, killed) == (UNREACHABLE, [True])


@pytest.mark.parametrize(
    ("message", "reason"),
    [
        (
            "ssh: Could not resolve hostname github.com\nfatal: Could not read from remote "
            "repository.\nPlease make sure you have the correct access rights",
            UNREACHABLE,
        ),
        (
            "git@github.com: Permission denied (publickey).\nfatal: Could not read from remote "
            "repository.",
            ACCESS_DENIED,
        ),
        ("ERROR: Repository not found.\nfatal: Could not read from remote repository.", ACCESS_DENIED),
        ("ERROR: The key you are authenticating with has been marked as read only.", ACCESS_DENIED),
        ("fatal: could not read Username for 'https://h': terminal prompts disabled", ACCESS_DENIED),
        ("ssh: connect to host h port 22: Connection timed out", UNREACHABLE),
        (" ! [rejected]        main -> main (fetch first)", PUSH_REFUSED),
        (" ! [remote rejected] main -> main (pre-receive hook declined)", PUSH_REFUSED),
        ("fatal: bad object HEAD", SEND_FAILED),
    ],
)
def test_git_errors_become_a_plain_reason(message: str, reason: str) -> None:
    """Message simple, sans adresse ni identifiant."""
    assert _reason_of(message.encode("utf-8")) == reason


def test_state_written_by_a_send_holds_only_dates_and_a_digest(
    library: SceneLibrary, depot: Path
) -> None:
    """``state.json`` : ni adresse, ni chemin."""
    _run(_service(library, depot))
    state = json.loads((library.backups / "state.json").read_text(encoding="utf-8"))
    assert set(state["remote"]) == {"key", "sent_at", "until"}
    assert datetime.fromisoformat(state["remote"]["until"]) == library.clock.now
