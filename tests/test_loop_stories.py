"""Partie déterministe du skill `loop-stories`."""

import importlib.util
import subprocess
from collections.abc import Callable
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / ".claude/skills/loop-stories/scripts/loop.py"
SPEC = importlib.util.spec_from_file_location("loop_stories", SCRIPT)
assert SPEC is not None and SPEC.loader is not None
loop = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(loop)

import shutil


def _row(ref: str, state: str, after: list | None = None, epic: str = "epic-scene") -> dict:
    """Ligne minimale de `tickets.py status`."""
    return {"epic": epic, "ref": ref, "title": f"Story {ref}", "state": state, "after": after or []}


STATUS = {
    "folder": "initiative-x",
    "epics": [
        {"id": 6, "slug": "epic-ancien", "folder": "epic-ancien", "status": "done"},
        {"id": 20, "slug": "epic-scene", "folder": "epic-scene", "status": "in-progress"},
        {"id": 10, "slug": "epic-plus-tard", "folder": "epic-plus-tard", "status": ""},
    ],
    "tickets": [
        _row("6.1", "done", epic="epic-ancien"),
        _row("20.1", "done"),
        _row("20.2", "planned"),
        _row("20.4", "backlog"),
        _row("20.6", "review"),
        _row("20.7", "planned", after=[8]),
        _row("20.8", "planned"),
        _row("10.1", "planned", epic="epic-plus-tard"),
    ],
    # Ordre de build de tickets.py : il fait foi, pas l'ordre des lignes.
    "ready_entries": ["20.4", "20.2", "20.8", "10.1"],
}


def test_queue_follows_the_build_order_of_the_tree() -> None:
    """Premier epic en cours, ordre de `ready_entries`, prérequis non faits en attente."""
    queue = loop.build_queue(STATUS, notes={"20.4": ["après 20.3"]})

    assert queue["epic"] == 20
    assert [s["key"] for s in queue["next"]] == ["20.4", "20.2", "20.8"]
    assert queue["next"][0]["notes"] == ["après 20.3"]
    assert queue["next"][0]["branch"] == "story-20-4"
    assert [s["key"] for s in queue["waiting"]] == ["20.7"]
    assert [s["key"] for s in queue["interrupted"]] == ["20.6"]


def test_queue_limit_keeps_the_total() -> None:
    """La limite ne masque pas le reste à faire."""
    queue = loop.build_queue(STATUS, epic=20, limit=1)

    assert len(queue["next"]) == 1
    assert queue["remaining"] == 4


def test_queue_never_offers_a_story_already_launched() -> None:
    """Une story au journal n'est pas relancée, même `planned` sur la ref ; clé v6 comprise."""
    journal = {"20-4-preuve": {"etat": "bloquee"}, "20.2": {"etat": "en-cours"}, "_boucle": {"max": "3"}}

    queue = loop.build_queue(STATUS, journal=journal)

    assert [s["key"] for s in queue["next"]] == ["20.8"]
    assert queue["launched"] == {"20.2": "en-cours", "20.4": "bloquee"}


def test_queue_reports_lots_left_to_build() -> None:
    """Une story découpée reste à finir, même quand son premier lot est fusionné."""
    journal = {
        "20.6": {"etat": "fusionnee", "lot": "A", "lots_restants": "B,C"},
        "20.6#A": {"etat": "fusionnee", "lots_restants": "ignoré"},
        "20.1": {"etat": "fusionnee"},
    }

    queue = loop.build_queue(STATUS, journal=journal)

    assert queue["a_finir"] == {"20.6": "B,C"}


def test_queue_rejects_unknown_epic() -> None:
    """Un epic absent est une erreur."""
    with pytest.raises(loop.LoopError):
        loop.build_queue(STATUS, epic=99)


@pytest.mark.parametrize(
    ("key", "expected"),
    [("20.12", "20.12"), ("20-12-remplir-en-serie", "20.12"), ("18-5a-champ", "18.5a"), ("20.6#B", "20.6")],
)
def test_ref_of_reads_old_and_new_keys(key: str, expected: str) -> None:
    """Le journal d'avant la migration v7 reste lisible."""
    assert loop.ref_of(key) == expected


Repo = tuple[Callable[..., None], Callable[[str, str], None], Callable[[str], None]]


@pytest.fixture
def repo(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Repo:
    """Dépôt jetable avec une branche `story`."""
    monkeypatch.chdir(tmp_path)

    def run(*args: str) -> None:
        subprocess.run(["git", *args], check=True, capture_output=True)

    def write(path: str, content: str) -> None:
        target = tmp_path / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")

    def commit(message: str) -> None:
        run("add", ".")
        run("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-m", message)

    run("init", "-b", "main")
    write("README.md", "base\n")
    commit("base")
    run("switch", "-c", "story")
    return run, write, commit


PLAN = "_bmad-output/initiative-x/tickets/epic-scene/tickets/story-perf-plan.md"


def _fake_find(monkeypatch: pytest.MonkeyPatch, status: str) -> list[tuple[str, tuple[str, ...]]]:
    """Remplace `tickets.py find` : le plan de 20.2 porte `status`."""
    calls: list[tuple[str, tuple[str, ...]]] = []

    def fake(ref: str, *args: str) -> tuple[dict, dict]:
        calls.append((ref, args))
        return {"ref": "20.2", "status": status, "plan": PLAN}, {}

    monkeypatch.setattr(loop, "tree_at", fake)
    return calls


def test_verify_accepts_a_delivered_story(repo: Repo, monkeypatch: pytest.MonkeyPatch) -> None:
    """Livraison complète et poussée : plan `done` dans le diff, code, branche à jour."""
    run, write, commit = repo
    calls = _fake_find(monkeypatch, "done")
    write(PLAN, "---\nstatus: done\n---\n")
    write("frontend/perf.ts", "export {}\n")
    commit("livraison")
    run("update-ref", "refs/remotes/origin/story", "HEAD")

    assert loop.verify("story", "20.2", "main")["problems"] == []
    assert calls == [("refs/remotes/origin/story", ("find", "20.2"))]


@pytest.mark.parametrize(("status", "ok"), [("in-progress", True), ("done", False)])
def test_verify_intermediate_lot_keeps_the_story_open(
    repo: Repo, monkeypatch: pytest.MonkeyPatch, status: str, ok: bool
) -> None:
    """Avant le dernier lot, la story ne doit pas sortir de la file."""
    run, write, commit = repo
    _fake_find(monkeypatch, status)
    write(PLAN, f"---\nstatus: {status}\n---\n")
    write("frontend/perf.ts", "export {}\n")
    commit("lot A")
    run("update-ref", "refs/remotes/origin/story", "HEAD")

    assert loop.verify("story", "20-2-perf", "main", intermediate=True)["ok"] is ok


def test_verify_lists_every_missing_proof(repo: Repo, monkeypatch: pytest.MonkeyPatch) -> None:
    """Chaque preuve manquante est listée."""
    _, write, commit = repo
    _fake_find(monkeypatch, "built")
    write("_bmad-output/autre.md", "x\n")
    commit("à moitié")

    result = loop.verify("story", "20.2", "main")

    assert result["ok"] is False
    assert len(result["problems"]) == 4


def test_verify_reads_the_pushed_branch(repo: Repo, monkeypatch: pytest.MonkeyPatch) -> None:
    """Locale en retard sur origin : la livraison se lit sur la branche poussée."""
    run, write, commit = repo
    _fake_find(monkeypatch, "done")
    write(PLAN, "---\nstatus: done\n---\n")
    write("frontend/qualité.ts", "export {}\n")
    commit("livraison")
    write("fusion-de-main.txt", "x\n")
    commit("poussé par le workflow")
    run("update-ref", "refs/remotes/origin/story", "HEAD")
    run("reset", "--hard", "HEAD~1")

    result = loop.verify("story", "20.2", "main")

    assert result["problems"] == []
    assert result["plan"] == PLAN


@pytest.mark.skipif(shutil.which("uv") is None, reason="tickets.py se lance par uv")
def test_tree_at_reads_the_real_tree_of_a_ref() -> None:
    """`tickets.py` tourne sur l'arbre extrait de HEAD : l'epic 20 et ses plans s'y lisent."""
    root = Path(__file__).resolve().parents[1]
    if not (root / loop.TICKETS).is_file():
        pytest.skip("pas d'installation BMAD 7 dans ce dépôt")
    status, notes = loop.tree_at("HEAD", "status")
    ticket, _ = loop.tree_at("HEAD", "find", "20.1")

    assert any(e["id"] == 20 for e in status["epics"])
    assert isinstance(notes, dict)
    assert ticket["status"] == "done"
    assert ticket["plan"].startswith("_bmad-output/") and (root / ticket["plan"]).is_file()


def test_journal_sets_and_clears_fields(tmp_path: Path) -> None:
    """Écrit, efface et relit le journal."""
    path = tmp_path / "journal.json"

    loop.journal_update(path, "20-2-perf", ["session=local_1", "pr=7"])
    data = loop.journal_update(path, "20-2-perf", ["pr="])

    assert data == {"20-2-perf": {"session": "local_1"}}
    assert loop.journal_update(path, None, []) == data


def _run(conclusion: str, status: str = "completed") -> dict:
    """Exécution de CI minimale."""
    return {"status": status, "conclusion": conclusion}


@pytest.mark.parametrize(
    ("runs", "expected"),
    [
        # Vécu sur la PR 119 : exécution fantôme du bot à côté de la vraie CI verte.
        ([_run("action_required"), _run("success")], "verte"),
        ([_run("action_required")], "absente"),
        ([], "absente"),
        ([_run("success"), _run("", "in_progress")], "en-cours"),
        ([_run("success"), _run("failure")], "rouge"),
        ([_run("failure"), _run("", "queued")], "rouge"),
        ([_run("cancelled"), _run("success")], "verte"),
        ([_run("cancelled")], "absente"),
    ],
)
def test_ci_verdict(runs: list[dict], expected: str) -> None:
    """Le verdict ignore ce qui n'a jamais démarré et ne cache aucun échec."""
    assert loop.ci_verdict(runs) == expected


def test_ci_wait_tolere_une_ci_pas_encore_enregistree(monkeypatch: pytest.MonkeyPatch) -> None:
    """Juste après un push, `absente` n'arrête pas la veille avant la fin du délai de grâce."""
    verdicts = iter(["absente", "absente", "en-cours", "verte"])
    monkeypatch.setattr(loop, "ci", lambda pr: {"verdict": next(verdicts)})
    monkeypatch.setattr(loop.time, "sleep", lambda seconds: None)

    assert loop.ci_wait("1", interval=0, grace=300)["verdict"] == "verte"


def test_ci_wait_rend_absente_apres_le_delai(monkeypatch: pytest.MonkeyPatch) -> None:
    """Une CI toujours absente au-delà du délai (diff ignoré par la CI) est rendue telle quelle."""
    clock = iter([0.0, 10.0, 400.0])
    monkeypatch.setattr(loop.time, "monotonic", lambda: next(clock))
    monkeypatch.setattr(loop, "ci", lambda pr: {"verdict": "absente"})
    monkeypatch.setattr(loop.time, "sleep", lambda seconds: None)

    assert loop.ci_wait("1", interval=0, grace=300)["verdict"] == "absente"
