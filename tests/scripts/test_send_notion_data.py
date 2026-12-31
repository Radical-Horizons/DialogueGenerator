"""Données de Notion envoyées au serveur : la décision, puis l'écriture dans un faux serveur local."""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import pytest

from scripts import send_notion_data as sender
from scripts.send_notion_data import Copy, make_plan
from services.gdd_image_service import IMAGE_VARIANTS

VOCABULARY = "notion_cache/vocabulary.json"
IMAGE = "gdd_images/" + "a" * 32


def _cache(data: Path, content: str, date: float, name: str = VOCABULARY) -> Path:
    """Écrit un fichier de cache daté."""
    path = data / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"terms": [content]}), encoding="utf-8")
    os.utime(path, (date, date))
    return path


def _image(data: Path, content: str, day: int, source: str = "notion") -> Path:
    """Écrit l'image d'une fiche, datée par son ``meta.json``."""
    folder = data / IMAGE
    folder.mkdir(parents=True, exist_ok=True)
    for variant in IMAGE_VARIANTS:
        (folder / f"{variant}.webp").write_bytes(f"{variant} {content}".encode())
    meta = {"source": source, "version": "v", "updated_at": f"2026-12-{day:02}T10:00:00+00:00"}
    (folder / "meta.json").write_text(json.dumps(meta), encoding="utf-8")
    return folder


@pytest.fixture
def sides(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Path, Path]:
    """``data/`` du poste et ``data/`` du serveur, reliés sans ``ssh``."""
    local, server = tmp_path / "poste", tmp_path / "serveur" / "data"
    local.mkdir()
    server.mkdir(parents=True)

    def ask(target: str, server_path: str, role: str, payload: str = "") -> dict[str, Copy]:
        if role == "recevoir":
            sender.receive(Path(server_path) / "data", payload)
        return sender.inventory(Path(server_path) / "data")

    monkeypatch.setattr(sender, "_ask_server", ask)
    return local, server


def _send(sides: tuple[Path, Path]) -> str:
    """Envoie du poste au faux serveur et rend le compte rendu."""
    return "\n".join(sender.send(sides[0], "hote", str(sides[1].parent)))


@pytest.mark.parametrize(
    ("mine", "theirs", "sent"),
    [
        (Copy("a", 2), None, True),
        (Copy("a", 2), Copy("a", 1), False),
        (Copy("a", 2), Copy("b", 1), True),
        (Copy("a", 1), Copy("b", 2), False),
        (Copy("a", 1), Copy("b", 1), False),
        (Copy("a", 2), Copy("b", 1, manual=True), False),
        (Copy("a", 2, manual=True), Copy("b", 1, manual=True), True),
    ],
)
def test_only_a_missing_or_older_server_copy_is_replaced(
    mine: Copy, theirs: Copy | None, sent: bool
) -> None:
    """À date égale ou devant un dépôt d'auteur, le serveur garde sa copie, et le plan dit pourquoi."""
    plan = make_plan({VOCABULARY: mine}, {VOCABULARY: theirs} if theirs else {})

    assert plan.send == ([VOCABULARY] if sent else [])
    differs = theirs is not None and theirs.fingerprint != mine.fingerprint
    assert list(plan.kept) == ([VOCABULARY] if differs and not sent else [])


def test_images_are_dated_by_their_content_not_by_the_file(sides: tuple[Path, Path]) -> None:
    """Un dossier d'images recopié a des dates de fichier neuves : seul ``updated_at`` compte."""
    local, server = sides
    folder = _image(local, "vieille", day=10)
    kept = _image(server, "neuve", day=20)
    for file in kept.iterdir():
        os.utime(file, (1, 1))

    assert "Garde sur le serveur" in _send(sides)
    assert (kept / "portrait.webp").read_bytes() == b"portrait neuve"

    _image(local, "plus neuve encore", day=21)

    assert f"Envoye, empreinte verifiee : {IMAGE}" in _send(sides)
    assert {f.name: f.read_bytes() for f in kept.iterdir()} == {
        f.name: f.read_bytes() for f in folder.iterdir()
    }


def test_cache_sync_date_wins_over_the_file_date(sides: tuple[Path, Path]) -> None:
    """``synced_at`` du vocabulaire compte avant la date du fichier, qu'une recopie rajeunit."""
    local, server = sides
    for data, day, file_date in ((local, 10, 2e9), (server, 20, 1)):
        path = _cache(data, "", 0)
        path.write_text(json.dumps({"synced_at": f"2026-12-{day}T10:00:00+00:00"}), encoding="utf-8")
        os.utime(path, (file_date, file_date))

    assert "Garde sur le serveur" in _send(sides)


def test_only_known_files_leave_and_a_second_run_sends_nothing(sides: tuple[Path, Path]) -> None:
    """Base, budgets, jeton, dossiers de travail : rien d'autre que la liste ne part."""
    local, server = sides
    _cache(local, "neuf", 100)
    _image(local, "x", day=1)
    for name in (
        "app.db", "cost_budgets.json", "gdd_notion_sync/notion_token.secret",
        "notion_cache/metadata.json", "gdd_images/.tmp-reste/meta.json", f"{IMAGE}/filigrane.webp",
    ):  # fmt: skip
        (local / name).parent.mkdir(parents=True, exist_ok=True)
        (local / name).write_text("{}", encoding="utf-8")

    report = _send(sides)

    assert "Absent ou illisible sur ce poste : data/notion_cache/dialogue_guide.json" in report
    assert {f.relative_to(server).as_posix() for f in server.rglob("*") if f.is_file()} == {
        VOCABULARY, *sender.item_files(IMAGE),
    }  # fmt: skip
    assert (server / VOCABULARY).stat().st_mtime == pytest.approx(100)
    assert "Rien a envoyer : 2 element(s) identique(s)" in _send(sides)


def test_unreadable_local_copy_never_replaces_the_server_one(sides: tuple[Path, Path]) -> None:
    """Un fichier abîmé sur le poste, même plus récent, compte comme absent."""
    local, server = sides
    _cache(local, "neuf", 200).write_text('{"terms": [', encoding="utf-8")
    _cache(server, "ancien", 100)

    assert "Rien a envoyer" in _send(sides)
    assert "ancien" in (server / VOCABULARY).read_text(encoding="utf-8")


@pytest.mark.parametrize("name", ["app.db", "../.env", "gdd_images/../../x", VOCABULARY + "\n"])
def test_server_refuses_any_other_path(tmp_path: Path, name: str) -> None:
    """Le serveur ne construit aucun chemin sur un nom hors liste, et n'écrit rien."""
    payload = json.dumps({name: {"copy": {"fingerprint": "", "date": 1}, "files": [""]}})

    data = tmp_path / "serveur" / "data"
    data.mkdir(parents=True)

    with pytest.raises(ValueError, match="element refuse"):
        sender.receive(data, payload)
    assert [path.name for path in (tmp_path / "serveur").rglob("*")] == ["data"]


def test_damaged_transfer_writes_nothing(sides: tuple[Path, Path]) -> None:
    """Contenu altéré ou envoi tronqué : refus avant la première écriture."""
    local, server = sides
    _cache(local, "neuf", 200)
    items = sender.load_items(local)
    copies = sender.inventory(local)
    payload = sender.pack(items, copies, [VOCABULARY])

    with pytest.raises(ValueError, match="empreinte fausse"):
        sender.receive(server, payload.replace(copies[VOCABULARY].fingerprint, "0" * 64))
    with pytest.raises(ValueError):
        sender.receive(server, payload[:-20])
    assert not list(server.iterdir())


def test_copy_changed_on_the_server_meanwhile_is_kept_and_reported(
    sides: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Une écriture arrivée entre l'inventaire et l'envoi reste, et l'envoi n'est pas dit vérifié."""
    local, server = sides
    _cache(local, "neuf", 200)
    receive = sender.receive

    def late(data: Path, payload: str) -> None:
        _cache(server, "ecrit entre-temps", 300)
        receive(data, payload)

    monkeypatch.setattr(sender, "receive", late)

    with pytest.raises(OSError, match="empreinte differente apres l'envoi"):
        _send(sides)
    assert "entre-temps" in (server / VOCABULARY).read_text(encoding="utf-8")


def test_failed_replacement_leaves_the_old_file_alone(
    sides: tuple[Path, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Écriture atomique : l'ancien contenu reste entier, sans fichier temporaire."""
    local, server = sides
    _cache(local, "neuf", 200)
    _cache(server, "ancien", 100)

    def refuse(source: Path, target: Path) -> None:
        raise PermissionError("disque refuse")

    monkeypatch.setattr(sender, "replace_with_retry", refuse)

    with pytest.raises(PermissionError):
        _send(sides)
    assert [f.name for f in (server / "notion_cache").iterdir()] == ["vocabulary.json"]
    assert "ancien" in (server / VOCABULARY).read_text(encoding="utf-8")


@pytest.mark.skipif(sys.platform == "win32", reason="droits POSIX")
def test_permissions_are_kept(sides: tuple[Path, Path]) -> None:
    """Un fichier remplacé garde ses droits ; un neuf est lisible par le service."""
    local, server = sides
    _cache(local, "neuf", 200)
    _image(local, "x", day=1)
    _cache(server, "ancien", 100).chmod(0o640)

    _send(sides)

    assert (server / VOCABULARY).stat().st_mode & 0o777 == 0o640
    assert (server / IMAGE / "cover.webp").stat().st_mode & 0o777 == 0o644
    assert (server / IMAGE).stat().st_mode & 0o777 == 0o755


def test_every_served_image_file_is_sent() -> None:
    """Une variante ajoutée à l'application doit partir aussi."""
    assert set(sender.IMAGE_FILES) == {*(f"{variant}.webp" for variant in IMAGE_VARIANTS), "meta.json"}
