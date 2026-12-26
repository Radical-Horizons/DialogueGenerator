"""Archivage des reports clos : rien ne se perd, les entrées ouvertes ne bougent pas."""

from pathlib import Path

import pytest

from scripts.archive_deferred_work import ARCHIVE_NAME, archive

HEADER = "# Travail reporté\n\nRègle de clôture.\n\n"
OPEN_FIRST = "- source_spec: `a.md`\n  summary: Ouverte.\n  evidence: |\n    status: cité dans une preuve\n\n"
CLOSED = "- source_plan: `b.md`\n  summary: Livrée.\n  status: done (2026-12-26) — preuve\n\n"
TITLED = "## Revue du 2026-08-16\n\n- source_spec: `c.md`\n  summary: Doublon.\n  status: sans objet\n\n"
RESOLVED = "# RESOLVED 2026-08-04 — corrigé\n# - source_spec: ancienne entrée\n"
OPEN_LAST = "- source_plan: `d.md`\n  summary: Ouverte aussi.\n"


@pytest.fixture
def ledger(tmp_path: Path) -> Path:
    """Journal mêlant entrées ouvertes et closes sous les trois formes rencontrées."""
    path = tmp_path / "deferred-work.md"
    path.write_text(
        HEADER + OPEN_FIRST + CLOSED + TITLED + RESOLVED + OPEN_LAST, encoding="utf-8"
    )
    return path


def test_closed_entries_move_and_open_ones_stay_untouched(ledger: Path) -> None:
    """Le journal garde son en-tête et ses entrées ouvertes, octet pour octet."""
    assert archive(ledger) == 3

    assert ledger.read_text(encoding="utf-8") == HEADER + OPEN_FIRST + OPEN_LAST
    archived = ledger.with_name(ARCHIVE_NAME).read_text(encoding="utf-8")
    assert archived.endswith(CLOSED + TITLED + RESOLVED + "\n")


def test_second_run_appends_after_the_first(ledger: Path) -> None:
    """L'archive s'allonge : une clôture plus tardive n'écrase pas les précédentes."""
    archive(ledger)
    assert archive(ledger) == 0

    late = "- source_spec: `e.md`\n  summary: Close plus tard.\n  status: done\n"
    ledger.write_text(ledger.read_text(encoding="utf-8") + late, encoding="utf-8")
    assert archive(ledger) == 1

    archived = ledger.with_name(ARCHIVE_NAME).read_text(encoding="utf-8")
    assert archived.index(CLOSED) < archived.index(late)
