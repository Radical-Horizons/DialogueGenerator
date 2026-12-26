"""Ordre des écritures d'une scène, et retour en arrière à chaque étape qui peut échouer.

Relevé au plus bas (``os``, ``Path``, dépôt de l'index) : ces tests ne savent rien du module qui écrit.
"""

from __future__ import annotations

from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeoutError
import errno
import os
from pathlib import Path
from threading import Event
from typing import Any

import pytest

from services.document_persistence_service import DocumentPersistenceService
from services.repositories.sqlite.connection import DatabaseConnection
from services.repositories.sqlite.dialogue_shares_repository import DialogueSharesRepository
from tests.fixtures.scene_backup_library import LEA, MARC, SceneLibrary, document


class Steps:
    """Note chaque écriture sous ``Assets`` ; en fait échouer une, une seule fois."""

    def __init__(self, assets: Path) -> None:
        self.assets = assets
        self.seen: list[str] = []
        self.fail_at: int | None = None

    def reach(self, label: str) -> None:
        """Passe une étape.

        Raises:
            OSError: C'est celle qui doit échouer ; la remise en état, elle, passera.
        """
        self.seen.append(label)
        if self.fail_at == len(self.seen) - 1:
            self.fail_at = None
            raise OSError(errno.EIO, f"panne : {label}")

    def on_file(self, label: str, path: object) -> None:
        """Étape sur un fichier de la scène ; les temporaires n'en sont pas."""
        name = Path(str(path))
        if name.is_relative_to(self.assets) and not name.name.startswith("."):
            self.reach(f"{label} {name.relative_to(self.assets).as_posix()}")

    def restart(self, fail_at: int | None = None) -> None:
        """Oublie les étapes vues."""
        self.seen = []
        self.fail_at = fail_at


class Bookkeeping:
    """Recherche et journal d'audit : ce qui suit une écriture réussie."""

    def __init__(self, steps: Steps) -> None:
        self._steps = steps

    def index_document(self, document_id: str, _document: dict[str, Any]) -> None:
        self._steps.reach(f"recherche {document_id}")

    def remove_document(self, document_id: str) -> None:
        self._steps.reach(f"recherche {document_id}")

    def log_dialogue_saved(self, document_id: str, *_: Any, **__: Any) -> None:
        self._steps.reach(f"audit {document_id}")

    def log_action(self, *, action: str, **_: Any) -> None:
        self._steps.reach(f"audit {action}")


@pytest.fixture
def steps(tmp_path: Path) -> Steps:
    """Relevé des étapes."""
    return Steps(tmp_path / "Assets")


@pytest.fixture
def library(
    tmp_path: Path,
    isolated_app_database: DatabaseConnection,
    steps: Steps,
    monkeypatch: pytest.MonkeyPatch,
) -> SceneLibrary:
    """Bibliothèque complète dont chaque écriture passe par ``steps``."""
    library = SceneLibrary(tmp_path, isolated_app_database)
    bookkeeping: Any = Bookkeeping(steps)
    library.persistence = DocumentPersistenceService(
        library.index,
        DialogueSharesRepository(isolated_app_database),
        bookkeeping,
        bookkeeping,
        library.versions,
    )
    library.service = library.backup_service()

    def noted(owner: Any, name: str, note: Callable[..., None]) -> None:
        real = getattr(owner, name)

        def step(*args: Any, **kwargs: Any) -> Any:
            note(*args)
            return real(*args, **kwargs)

        monkeypatch.setattr(owner, name, step)

    noted(os, "replace", lambda _source, target: steps.on_file("écrit", target))
    noted(os, "utime", lambda path, *_: steps.on_file("date", path))
    noted(Path, "unlink", lambda path, *_: steps.on_file("efface", path))
    noted(
        os,
        "open",
        lambda path, flags, *_: steps.on_file("crée", path) if flags & os.O_EXCL else None,
    )
    for name in ("create", "update_after_write", "put", "delete"):
        noted(library.index, name, lambda *_, **__: steps.reach("index"))
    for name in ("after_document_write", "after_layout_write", "delete_versions", "installing"):
        noted(library.versions, name, lambda *_: steps.reach("versions"))
    return library


SHEET = {"brief": "Une forge."}
DIALOGUE, META = "Dialogue/forgeron.json", "Dialogue/forgeron.meta"
SCENE = "Scenes/forgeron.scene.json"
LAYOUT, LAYOUT_META = "Layouts/forgeron.layout.json", "Layouts/forgeron.layout.meta"
JOURNAL, JOURNAL_META = "Journal/forgeron.journal.json", "Journal/forgeron.journal.meta"


def _orphan_sheet(library: SceneLibrary) -> None:
    sheet = library.assets / SCENE
    sheet.parent.mkdir(parents=True, exist_ok=True)
    sheet.write_text('{"brief": "resté là"}', encoding="utf-8")


def _written(library: SceneLibrary) -> None:
    library.write_complete_scene()
    library.clock.advance(minutes=20)


def _deleted_after_a_backup(library: SceneLibrary) -> None:
    _written(library)
    library.service.create()
    library.delete()


def _create(library: SceneLibrary, **options: Any) -> None:
    library.persistence.write_document(
        library.base_dir, "forgeron", document("Bonjour."), 1, MARC, **options
    )


def _save(library: SceneLibrary, scene: dict[str, Any] | None) -> None:
    library.write("forgeron", {**document("Reparti."), "scene": scene})


def _write_layout(library: SceneLibrary) -> None:
    library.persistence.write_layout(
        library.base_dir, library.assets / "Layouts", "forgeron", {"nodesLR": {}}, 1, MARC
    )


def _write_journal(library: SceneLibrary) -> None:
    library.persistence.journal.write(
        library.base_dir, library.assets / "Journal", "forgeron", {"entries": {"A": {}}}, 2, MARC
    )


def _share(library: SceneLibrary) -> None:
    _written(library)
    DialogueSharesRepository(library.database).create(
        document_id="forgeron", user_id=str(LEA["id"]), permission="writer"
    )


def _recover(library: SceneLibrary) -> None:
    [archive] = library.backups.glob("*.zip")
    library.service.recover(archive.stem, "forgeron", MARC)


Act = Callable[[SceneLibrary], None]
#: Ce qui précède, l'écriture, ses étapes que tout échec défait, puis ses suites, qui n'en défont aucune.
CASES: dict[str, tuple[Act, Act, list[str], list[str]]] = {
    "création": (
        _orphan_sheet,
        _create,
        [f"écrit {DIALOGUE}", f"efface {SCENE}", f"écrit {META}", "index"],
        ["versions", "recherche forgeron", "audit forgeron"],
    ),
    "enregistrement avec fiche": (
        _written,
        lambda library: _save(library, SHEET),
        [f"écrit {DIALOGUE}", f"écrit {SCENE}", f"écrit {META}", "index"],
        ["versions", "recherche forgeron", "audit forgeron"],
    ),
    "enregistrement qui vide la fiche": (
        _written,
        lambda library: _save(library, None),
        [f"écrit {DIALOGUE}", f"efface {SCENE}", f"écrit {META}", "index"],
        ["versions", "recherche forgeron", "audit forgeron"],
    ),
    "enregistrement sans parler de la fiche": (
        _written,
        lambda library: library.write("forgeron", document("Reparti.")),
        [f"écrit {DIALOGUE}", f"écrit {META}", "index"],
        ["versions", "recherche forgeron", "audit forgeron"],
    ),
    "positions": (
        _written,
        _write_layout,
        [f"écrit {LAYOUT}", f"écrit {LAYOUT_META}", "index"],
        ["versions"],
    ),
    "journal d'édition": (
        _written,
        _write_journal,
        [f"écrit {JOURNAL}", f"écrit {JOURNAL_META}"],
        [],
    ),
    "suppression": (
        _share,
        lambda library: library.delete(),
        [
            f"efface {DIALOGUE}",
            f"efface {META}",
            "efface Dialogue/forgeron.seq",
            f"efface {SCENE}",
            f"efface {LAYOUT}",
            f"efface {LAYOUT_META}",
            f"efface {JOURNAL}",
            f"efface {JOURNAL_META}",
            "index",
        ],
        ["versions", "recherche forgeron", "audit dialogue.deleted", "audit dialogue.share.revoked"],
    ),
    "récupération": (
        _deleted_after_a_backup,
        _recover,
        [
            f"crée {DIALOGUE}",
            f"écrit {META}",
            "efface Dialogue/forgeron.seq",
            f"écrit {SCENE}",
            f"écrit {LAYOUT}",
            f"écrit {LAYOUT_META}",
            f"écrit {JOURNAL}",
            f"écrit {JOURNAL_META}",
            f"date {DIALOGUE}",
            "versions",
            "index",
        ],
        ["recherche forgeron", "audit dialogue.recovered"],
    ),
}


def _without_versions(seen: list[str]) -> list[str]:
    """Étapes hors du dossier des versions, que ``versions`` résume."""
    return [step for step in seen if "Versions/" not in step]


@pytest.mark.parametrize("case", CASES)
def test_scene_files_are_written_in_this_order(
    library: SceneLibrary, steps: Steps, case: str
) -> None:
    """Le texte d'abord, sa révision ensuite, l'index en dernier ; puis seulement les suites."""
    prepare, act, undone, after = CASES[case]
    prepare(library)
    steps.restart()

    act(library)

    assert _without_versions(steps.seen) == [*undone, *after]


@pytest.mark.parametrize(
    ("case", "failing"),
    [(case, step) for case, (_, _, undone, _) in CASES.items() for step in range(len(undone))],
)
def test_a_failing_step_puts_everything_back(
    library: SceneLibrary, steps: Steps, case: str, failing: int
) -> None:
    """Quelle que soit l'étape qui échoue : mêmes fichiers, même index, même partage, puis ça repasse."""
    prepare, act, undone, after = CASES[case]
    prepare(library)
    files, entry = library.tree(), library.index.find_by_document_id("forgeron")
    shares = DialogueSharesRepository(library.database).list_for_document("forgeron")
    steps.restart(fail_at=failing)

    with pytest.raises(OSError, match="panne"):
        act(library)

    assert steps.seen[: failing + 1] == undone[: failing + 1]
    assert not set(steps.seen) & (set(after) - set(undone))
    assert library.tree() == files
    assert library.index.find_by_document_id("forgeron") == entry
    assert DialogueSharesRepository(library.database).list_for_document("forgeron") == shares

    steps.restart()
    act(library)
    assert _without_versions(steps.seen) == [*undone, *after]


def test_a_creation_only_write_starts_with_the_exclusive_file(
    library: SceneLibrary, steps: Steps
) -> None:
    """« Nouvelle scène » : le fichier du dialogue se crée sans jamais pouvoir en écraser un."""
    steps.restart()

    _create(library, create_only=True)

    assert steps.seen[:3] == [f"crée {DIALOGUE}", f"efface {SCENE}", f"écrit {META}"]


@pytest.mark.parametrize("failing", [1, 2, 3])
def test_a_failed_creation_only_write_leaves_no_file(
    library: SceneLibrary, steps: Steps, failing: int
) -> None:
    """Le fichier créé avant l'échec repart avec le reste."""
    _orphan_sheet(library)
    files = library.tree()
    steps.restart(fail_at=failing)

    with pytest.raises(OSError, match="panne"):
        _create(library, create_only=True)

    assert library.tree() == files
    assert library.index.find_by_document_id("forgeron") is None


@pytest.mark.parametrize(
    ("case", "broken"),
    [
        ("enregistrement avec fiche", "versions"),
        ("enregistrement avec fiche", "recherche forgeron"),
        ("positions", "versions"),
        ("suppression", "versions"),
        ("suppression", "recherche forgeron"),
        ("récupération", "recherche forgeron"),
    ],
)
def test_versions_and_search_never_undo_a_save(
    library: SceneLibrary, steps: Steps, case: str, broken: str
) -> None:
    """Une version non gardée ou une recherche en panne ne coûte pas le texte de l'auteur."""
    prepare, act, undone, after = CASES[case]
    prepare(library)
    steps.restart(fail_at=len(undone) + after.index(broken))

    act(library)

    assert steps.fail_at is None
    assert _without_versions(steps.seen) == [*undone, *after]


@pytest.mark.parametrize(
    "other",
    [
        lambda library: library.persistence.read_document(library.base_dir, "forgeron", MARC),
        _write_layout,
        _write_journal,
        lambda library: library.persistence.journal.read_option_calls(
            library.assets / "Journal", "forgeron"
        ),
        lambda library: library.persistence.history.list_versions(
            library.base_dir, "forgeron", MARC
        ),
        lambda library: library.persistence.recovery.read_files(library.base_dir, "forgeron"),
    ],
    ids=["document", "positions", "journal", "options", "versions", "archive"],
)
def test_everything_about_a_scene_waits_for_the_write_in_progress(
    library: SceneLibrary, steps: Steps, monkeypatch: pytest.MonkeyPatch, other: Act
) -> None:
    """Un seul verrou : personne ne lit ni n'écrit la scène entre son texte et sa révision."""
    _written(library)
    text_is_written, may_finish = Event(), Event()
    reach = steps.reach

    def held(label: str) -> None:
        if label == f"écrit {META}":
            text_is_written.set()
            assert may_finish.wait(timeout=5)
        reach(label)

    monkeypatch.setattr(steps, "reach", held)
    with ThreadPoolExecutor(max_workers=2) as executor:
        save = executor.submit(_save, library, SHEET)
        assert text_is_written.wait(timeout=5)
        waiting = executor.submit(other, library)
        try:
            with pytest.raises(FutureTimeoutError):
                waiting.result(timeout=0.2)
        finally:
            may_finish.set()
        save.result(timeout=5)
        waiting.result(timeout=5)
