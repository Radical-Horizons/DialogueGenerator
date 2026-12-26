"""Dates de synchro des fiches (``.dates_synchro``)."""
from __future__ import annotations

from pathlib import Path

import pytest

from services.gdd_notion_sync_dates import SYNC_DATES_FILE, read_sync_dates, record_synced


def test_a_refused_read_does_not_erase_the_other_dates(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Fichier tenu par un autre processus : la synchro échoue au lieu de réécrire une seule base."""
    record_synced(tmp_path, "Lieux.json")
    recorded = read_sync_dates(tmp_path / SYNC_DATES_FILE)

    def refuse(*_args: object, **_kwargs: object) -> str:
        raise PermissionError(13, "Fichier tenu par un autre processus")

    with monkeypatch.context() as patch:
        patch.setattr(Path, "read_text", refuse)
        with pytest.raises(PermissionError):
            record_synced(tmp_path, "Personnages.json")

    assert read_sync_dates(tmp_path / SYNC_DATES_FILE) == recorded
