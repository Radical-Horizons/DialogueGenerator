"""Fixtures communes aux tests de services."""
from __future__ import annotations

from pathlib import Path

import pytest

from services.element_repository import ElementRepository
from services.gdd_loader import GDDLoader
from services.gdd_system_pages import GddSystemPagesReader
from tests.fixtures.mini_gdd import write_mini_gdd


@pytest.fixture
def mini_gdd_root(tmp_path: Path) -> Path:
    """Dossier ``GDD_categories`` d'un mini-GDD."""
    return write_mini_gdd(tmp_path)


@pytest.fixture
def mini_repository(mini_gdd_root: Path, monkeypatch: pytest.MonkeyPatch) -> ElementRepository:
    """Fiches narratives du mini-GDD, lues par le vrai chargeur."""
    monkeypatch.setenv("GDD_DISK_CACHE", "false")
    loader = GDDLoader(categories_path=mini_gdd_root, import_path=mini_gdd_root.parent)
    return ElementRepository(loader.load_all())


@pytest.fixture
def mini_system_pages(mini_gdd_root: Path) -> GddSystemPagesReader:
    """Pages système du mini-GDD."""
    return GddSystemPagesReader(mini_gdd_root)
