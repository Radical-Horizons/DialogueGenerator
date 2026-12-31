"""Cache des pages Notion : son dossier par défaut, et ce qui reste d'une écriture interrompue."""
from __future__ import annotations

import os
from pathlib import Path

import pytest

from services.notion_cache import DEFAULT_CACHE_DIR, NotionCache


def test_default_cache_stays_in_the_repository() -> None:
    """Calculé depuis l'emplacement du module, il sortait du dépôt quand le module changeait de dossier."""
    assert DEFAULT_CACHE_DIR == Path(__file__).resolve().parents[2] / "data" / "notion_cache"


def test_a_failed_write_keeps_the_previous_content_and_says_so(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Régression : le fichier était vidé d'abord, et l'échec restait au journal seul."""
    cache = NotionCache(tmp_path)
    cache.set("vocabulary", {"terms": ["ancien"]})

    def interrupted(*_args: object) -> None:
        raise OSError("disque plein")

    monkeypatch.setattr("services.atomic_io.os.fsync", interrupted)
    with pytest.raises(OSError, match="disque plein"):
        cache.set("vocabulary", {"terms": ["nouveau"]})

    assert cache.get("vocabulary") == {"terms": ["ancien"]}


@pytest.mark.parametrize("content", [b'{"terms": [', b'"tronqu\xc3'], ids=["JSON", "encodage"])
def test_an_unreadable_cache_reads_as_absent(tmp_path: Path, content: bytes) -> None:
    """Un fichier coupé au milieu d'un caractère accentué faisait échouer la génération."""
    (tmp_path / "vocabulary.json").write_bytes(content)

    assert NotionCache(tmp_path).get("vocabulary") is None


def test_an_older_cache_is_dated_by_its_file(tmp_path: Path) -> None:
    """Un cache d'avant ``synced_at`` montre une date sans attendre la prochaine synchronisation."""
    cache = NotionCache(tmp_path)
    cache.set("vocabulary", {"terms": []})
    os.utime(tmp_path / "vocabulary.json", (0, 0))

    assert cache.synced_at("vocabulary") == "1970-01-01T00:00:00+00:00"
    assert cache.synced_at("dialogue_guide") is None
