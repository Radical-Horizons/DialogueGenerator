#!/usr/bin/env python3
"""Partie déterministe de la boucle de stories : choisir, vérifier, se souvenir.

Bibliothèque standard, plus `uv` pour lancer `tickets.py` (BMAD 7). Tout se lit dans
git (une ref, jamais l'arbre de travail) : les stories livrées mais pas encore
fusionnées ne sont visibles que sur leur branche.
"""

from __future__ import annotations

import argparse
import io
import json
import re
import subprocess
import sys
import tarfile
import tempfile
import time
import tomllib
from pathlib import Path

# Arbre de tickets BMAD 7 : la file et les preuves de livraison se lisent par
# `tickets.py`, sur une copie de la ref extraite par `git archive`.
OUTPUT = "_bmad-output"
TICKETS = "_bmad/method/scripts/tickets.py"
TREE_PATHS = ("_bmad", OUTPUT)
# Ancien nom du skill, gardé exprès : une série commencée sous ce nom doit rester visible,
# sinon sa story en cours serait relancée dans une deuxième session.
JOURNAL_NAME = "boucle-stories.json"

# Clé d'une story au journal avant la migration v7 (`20-12-remplir-…`) : lue comme `20.12`.
V6_KEY = re.compile(r"^(\d+)-(\d+[a-z]?)-")

ACTIONABLE = {"planned", "backlog"}
INTERRUPTED = {"in-progress", "review"}


class LoopError(Exception):
    """Erreur à montrer telle quelle à l'orchestrateur."""


def git(*args: str) -> str:
    """Exécute git et rend sa sortie ; lève LoopError en cas d'échec."""
    result = subprocess.run(["git", *args], capture_output=True, text=True, encoding="utf-8")
    if result.returncode != 0:
        raise LoopError(f"git {' '.join(args)} : {result.stderr.strip()}")
    return result.stdout


def ref_of(key: str) -> str:
    """Référence `<epic>.<entrée>` d'une clé du journal, ancienne (v6) ou nouvelle."""
    base = key.split("#", 1)[0]
    match = V6_KEY.match(base)
    return f"{match.group(1)}.{match.group(2)}" if match else base


def branch_of(ref: str) -> str:
    """Nom de branche d'une story : `story-20-12`."""
    return "story-" + ref.replace(".", "-")


def extract_tree(ref: str, into: Path) -> None:
    """Copie `_bmad/` et `_bmad-output/` tels qu'ils sont sur `ref`."""
    result = subprocess.run(
        ["git", "archive", "--format=tar", ref, "--", *TREE_PATHS], capture_output=True
    )
    if result.returncode != 0:
        raise LoopError(f"git archive {ref} : {result.stderr.decode('utf-8', 'replace').strip()}")
    with tarfile.open(fileobj=io.BytesIO(result.stdout)) as archive:
        archive.extractall(into, filter="data")


def run_tickets(root: Path, *args: str) -> dict:
    """Exécute `tickets.py` sur l'arbre de `root` et rend son JSON."""
    command = ["uv", "run", "-q", str(root / TICKETS), "--project-root", str(root), *args]
    result = subprocess.run(command, capture_output=True, text=True, encoding="utf-8")
    if result.returncode != 0:
        raise LoopError(f"tickets.py {' '.join(args)} : {(result.stderr or result.stdout).strip()}")
    return json.loads(result.stdout)


def entry_notes(root: Path, status: dict) -> dict[str, list[str]]:
    """Notes de chaque entrée (`notes` des `tickets.toml`), par référence."""
    tree = root / OUTPUT / status["folder"] / "tickets"
    notes: dict[str, list[str]] = {}
    for epic in status["epics"]:
        epic_id, table = epic["id"], tree / epic["folder"] / "tickets" / "tickets.toml"
        if not table.is_file():
            continue
        for entry in tomllib.loads(table.read_text(encoding="utf-8")).get("entry", []):
            if entry.get("notes"):
                notes[f"{epic_id}.{entry['id']}"] = list(entry["notes"])
    return notes


def tree_at(ref: str, *args: str) -> tuple[dict, dict[str, list[str]]]:
    """`tickets.py <args>` et les notes des entrées, sur l'arbre de `ref`."""
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        extract_tree(ref, root)
        status = run_tickets(root, *args)
        notes = entry_notes(root, status) if "epics" in status else {}
        if "plan" in status and status.get("plan"):
            status["plan"] = Path(status["plan"]).resolve().relative_to(root.resolve()).as_posix()
    return status, notes


def build_queue(
    status: dict,
    epic: int | None = None,
    limit: int | None = None,
    journal: dict | None = None,
    notes: dict[str, list[str]] | None = None,
) -> dict:
    """Prochaines stories actionnables et stories interrompues d'un epic.

    `status` est la sortie de `tickets.py status`. L'ordre est celui de `ready_entries`
    (prérequis respectés, ordre de build) ; une story dont un prérequis n'est pas fait
    reste dans `waiting`.
    """
    epics = {e["id"]: e for e in status["epics"]}
    if epic is None:
        epic = next((e["id"] for e in status["epics"] if e["status"] == "in-progress"), None)
        if epic is None:
            raise LoopError("aucun epic `in-progress` : préciser --epic")
    if epic not in epics:
        raise LoopError(f"epic {epic} absent de l'arbre de tickets")
    slug = epics[epic]["slug"]
    rows = [t for t in status["tickets"] if t["epic"] == slug]
    # Une story lancée reste `planned` hors de sa branche : seul le journal le sait,
    # et la relancer ouvrirait une deuxième session sur le même travail.
    launched: dict[str, str] = {}
    unfinished: dict[str, str] = {}
    for key, entry in (journal or {}).items():
        if key.startswith("_") or "#" in key:
            continue
        if entry.get("etat"):
            launched[ref_of(key)] = entry["etat"]
        if entry.get("lots_restants"):
            unfinished[ref_of(key)] = entry["lots_restants"]
    refs = {t["ref"] for t in rows}
    ready = [r for r in status.get("ready_entries", []) if r in refs]

    def card(row: dict) -> dict:
        """Ce que l'orchestrateur lit d'une story."""
        ref = row["ref"]
        return {
            "key": ref,
            "title": row["title"],
            "branch": branch_of(ref),
            "notes": (notes or {}).get(ref, []),
            "after": row["after"],
        }

    by_ref = {t["ref"]: t for t in rows}
    todo = [t for t in rows if t["state"] in ACTIONABLE and t["ref"] not in launched]
    next_rows = [by_ref[r] for r in ready if r in {t["ref"] for t in todo}]
    return {
        "epic": epic,
        "a_finir": {r: lots for r, lots in unfinished.items() if r in refs},
        "interrupted": [card(t) for t in rows if t["state"] in INTERRUPTED],
        "next": [card(t) for t in (next_rows[:limit] if limit else next_rows)],
        "waiting": [card(t) for t in todo if t["ref"] not in ready],
        "remaining": len(todo),
        "launched": {r: launched[r] for r in by_ref if r in launched},
    }


def succeeds(*args: str) -> bool:
    """Vrai si la commande git réussit."""
    return subprocess.run(["git", *args], capture_output=True).returncode == 0


def verify(branch: str, key: str, base: str, intermediate: bool = False) -> dict:
    """Contrôle ce qu'une session fille affirme avoir livré, sans la croire."""
    problems: list[str] = []
    # La référence livrée est la branche distante : un workflow peut y pousser une
    # fusion de `main` après la session, la locale est alors seulement en retard.
    remote = f"refs/remotes/origin/{branch}"
    if not succeeds("rev-parse", "--verify", "-q", remote):
        problems.append("branche pas poussée")
        delivered = branch
    else:
        delivered = remote
        local = f"refs/heads/{branch}"
        if succeeds("rev-parse", "--verify", "-q", local) and not succeeds(
            "merge-base", "--is-ancestor", local, remote
        ):
            problems.append("commits locaux non poussés")

    diff = git("-c", "core.quotepath=false", "diff", "--name-only", "-z", f"{base}...{delivered}")
    changed = [path for path in diff.split("\0") if path]

    ref = ref_of(key)
    ticket, _ = tree_at(delivered, "find", ref)
    plan = ticket.get("plan")
    # Avant son dernier lot, un plan marqué `done` sortirait la story de la file.
    expected = "in-progress" if intermediate else "done"
    if ticket.get("status") != expected:
        problems.append(f"plan de {ref} : statut `{ticket.get('status') or 'aucun'}`, attendu `{expected}`")
    if not plan or plan not in changed:
        problems.append(f"plan de {ref} absent du diff ({plan or 'aucun plan'})")

    code = [path for path in changed if not path.startswith(f"{OUTPUT}/")]
    if not code:
        problems.append("aucun changement hors _bmad-output : rien n'a été implémenté")

    return {"ok": not problems, "problems": problems, "plan": plan, "files": len(changed)}


def ci_verdict(runs: list[dict]) -> str:
    """Verdict des exécutions de CI d'un même commit.

    `action_required` n'est pas une attente : GitHub crée ces exécutions pour un
    push du bot et ne les démarre jamais.
    """
    live = [r for r in runs if r.get("conclusion") not in ("action_required", "skipped")]
    done = [r["conclusion"] for r in live if r["status"] == "completed"]
    if any(c not in ("success", "neutral", "cancelled") for c in done):
        return "rouge"
    if len(done) < len(live):
        return "en-cours"
    return "verte" if "success" in done else "absente"


def gh_json(*args: str) -> dict | list:
    """Exécute gh et rend son JSON ; lève LoopError en cas d'échec."""
    result = subprocess.run(["gh", *args], capture_output=True, text=True, encoding="utf-8")
    if result.returncode != 0:
        raise LoopError(f"gh {' '.join(args)} : {result.stderr.strip()}")
    return json.loads(result.stdout)


def ci(pr: str) -> dict:
    """État de la CI sur le dernier commit d'une PR, lu dans les exécutions.

    La liste de contrôles de la PR ne suffit pas : une CI relancée par
    `workflow_dispatch` n'y apparaît pas.
    """
    view = gh_json("pr", "view", pr, "--json", "headRefOid,mergeable")
    head = view["headRefOid"]
    fields = "status,conclusion,event,url"
    runs = gh_json("run", "list", "--workflow", "ci.yml", "--commit", head, "--json", fields)
    verdict = ci_verdict(runs)
    return {
        "ok": verdict == "verte",
        "verdict": verdict,
        "head": head,
        "mergeable": view["mergeable"],
        "runs": runs,
    }


def ci_wait(pr: str, interval: int, grace: int = 300) -> dict:
    """Relit la CI jusqu'à ce qu'elle ne soit plus `en-cours`, puis rend son état.

    Lancé en arrière-plan par la conversation cheffe : sa fin la réveille, que la CI
    soit verte ou rouge. Une erreur passagère de gh ne l'arrête pas. `absente` est
    une attente pendant `grace` secondes : juste après un push, GitHub n'a pas encore
    enregistré l'exécution (vécu le 2026-12-09, PR 159 : la veille s'arrêtait aussitôt).
    """
    deadline = time.monotonic() + grace
    while True:
        try:
            result = ci(pr)
        except LoopError as exc:
            print(f"relecture de la CI ratée, nouvel essai : {exc}", file=sys.stderr)
        else:
            verdict = result["verdict"]
            if verdict == "absente" and time.monotonic() < deadline:
                pass
            elif verdict != "en-cours":
                return result
        time.sleep(interval)


def journal_path() -> Path:
    """Emplacement du journal de la boucle."""
    # Dans le .git commun : partagé entre worktrees, jamais commité, ne salit rien.
    return Path(git("rev-parse", "--git-common-dir").strip()).resolve() / JOURNAL_NAME


def journal_update(path: Path, key: str | None, pairs: list[str]) -> dict:
    """Applique des champ=valeur à une story et rend le journal entier."""
    data = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    if key:
        entry = data.setdefault(key, {})
        for pair in pairs:
            name, sep, value = pair.partition("=")
            if not sep:
                raise LoopError(f"attendu champ=valeur, reçu : {pair}")
            if value:
                entry[name] = value
            else:
                entry.pop(name, None)
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return data


def main(argv: list[str] | None = None) -> int:
    """Point d'entrée ; code 1 si la vérification échoue, 2 si erreur."""
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)

    queue = commands.add_parser("queue", help="prochaines stories d'un epic (arbre de tickets)")
    queue.add_argument("--ref", default="origin/main")
    queue.add_argument("--epic", type=int)
    queue.add_argument("--limit", type=int)

    check = commands.add_parser("verify", help="contrôler la branche d'une story")
    check.add_argument("branch")
    check.add_argument("key")
    check.add_argument("--base", default="origin/main")
    check.add_argument("--lot-intermediaire", action="store_true", dest="intermediate")

    checks = commands.add_parser("ci", help="CI du dernier commit d'une PR")
    checks.add_argument("pr")
    checks.add_argument("--attendre", action="store_true", dest="wait")
    checks.add_argument("--intervalle", type=int, default=60, dest="interval")

    journal = commands.add_parser("journal", help="lire, ou écrire champ=valeur")
    journal.add_argument("key", nargs="?")
    journal.add_argument("pairs", nargs="*")

    args = parser.parse_args(argv)
    try:
        if args.command == "queue":
            status, notes = tree_at(args.ref, "status")
            known = journal_update(journal_path(), None, [])
            result = build_queue(status, args.epic, args.limit, known, notes)
        elif args.command == "verify":
            result = verify(args.branch, args.key, args.base, args.intermediate)
        elif args.command == "ci":
            result = ci_wait(args.pr, args.interval) if args.wait else ci(args.pr)
        else:
            result = journal_update(journal_path(), args.key, args.pairs)
    except LoopError as exc:
        print(f"erreur : {exc}", file=sys.stderr)
        return 2

    # Écriture en octets : la console Windows n'est pas en UTF-8.
    output = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    sys.stdout.buffer.write(output.encode("utf-8"))
    return 0 if result.get("ok", True) else 1


if __name__ == "__main__":
    sys.exit(main())
