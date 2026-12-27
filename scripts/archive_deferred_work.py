"""Déplace les reports clos de ``deferred-work.md`` vers ``deferred-work-archive.md``.

Une entrée est close dès qu'elle porte une ligne ``  status:``, quel que soit le motif
(livrée, sans objet, annulée). Les entrées ouvertes ne sont ni triées ni réécrites :
plusieurs branches écrivent dans ce fichier en même temps, et un diff limité aux entrées
closes se fusionne.

Usage : ``node scripts/getPythonPath.js scripts/archive_deferred_work.py``
"""

import re
from pathlib import Path

LEDGER = (
    Path(__file__).resolve().parents[1]
    / "_bmad-output"
    / "initiative-dialoguegenerator"
    / "deferred-work.md"
)
ARCHIVE_NAME = "deferred-work-archive.md"
ARCHIVE_HEADER = """# Reports clos

Entrées sorties telles quelles de `deferred-work.md` par `scripts/archive_deferred_work.py`,
dans l'ordre de leur clôture. En lecture seule : un sujet qui revient s'ouvre comme une
nouvelle entrée de `deferred-work.md`.

"""

_BLOCK_START = re.compile(r"- source_|# RESOLVED |## ")
_CLOSED = re.compile(r"^(?:  status:|# RESOLVED )", re.MULTILINE)


def split_ledger(text: str) -> tuple[str, list[str], list[str]]:
    """Sépare l'en-tête, les entrées ouvertes et les entrées closes, sans rien réécrire.

    Un titre ``##`` reste attaché à l'entrée qui le suit.
    """
    blocks = [""]
    for line in text.splitlines(keepends=True):
        heading_alone = blocks[-1].startswith("## ") and not blocks[-1].partition("\n")[2].strip()
        if _BLOCK_START.match(line) and not heading_alone:
            blocks.append("")
        blocks[-1] += line
    header, *entries = blocks
    closed = [entry for entry in entries if _CLOSED.search(entry)]
    opened = [entry for entry in entries if not _CLOSED.search(entry)]
    return header, opened, closed


def archive(ledger: Path = LEDGER) -> int:
    """Archive les entrées closes et retourne leur nombre."""
    header, opened, closed = split_ledger(ledger.read_text(encoding="utf-8"))
    if not closed:
        return 0
    target = ledger.with_name(ARCHIVE_NAME)
    archived = target.read_text(encoding="utf-8") if target.exists() else ARCHIVE_HEADER
    target.write_text(
        archived + "".join(entry.rstrip("\n") + "\n\n" for entry in closed),
        encoding="utf-8",
        newline="\n",
    )
    ledger.write_text(header + "".join(opened), encoding="utf-8", newline="\n")
    return len(closed)


if __name__ == "__main__":
    print(f"{archive()} report(s) archivé(s).")
