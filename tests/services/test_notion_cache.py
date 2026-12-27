"""Cache des pages Notion : son dossier par défaut."""

from pathlib import Path

from services.notion_cache import DEFAULT_CACHE_DIR


def test_default_cache_stays_in_the_repository() -> None:
    """Calculé depuis l'emplacement du module, il sortait du dépôt quand le module changeait de dossier."""
    assert DEFAULT_CACHE_DIR == Path(__file__).resolve().parents[2] / "data" / "notion_cache"
