"""``ENVIRONMENT`` : une seule lecture, insensible à la casse."""
from __future__ import annotations

import re
from pathlib import Path

import pytest

from constants import current_environment, is_production_environment

REPO_ROOT = Path(__file__).resolve().parents[1]


@pytest.mark.parametrize(
    ("value", "expected", "production"),
    [
        (None, "development", False),
        ("", "development", False),
        ("production", "production", True),
        (" Production ", "production", True),
        ("staging", "staging", False),
    ],
)
def test_environment_is_normalised(
    monkeypatch: pytest.MonkeyPatch, value: str | None, expected: str, production: bool
) -> None:
    """Absente ou vide, la variable vaut ``development`` ; espaces et casse sont ignorés."""
    if value is None:
        monkeypatch.delenv("ENVIRONMENT", raising=False)
    else:
        monkeypatch.setenv("ENVIRONMENT", value)

    assert current_environment() == expected
    assert is_production_environment() is production


def test_no_other_module_reads_the_variable() -> None:
    """Une seconde lecture finirait par comparer autrement (casse) et rouvrir les routes de debug.

    ``SecurityConfig`` la charge par Pydantic pour ses propres validations.
    """
    pattern = re.compile(r"""(getenv|environ\.get)\(\s*["']ENVIRONMENT["']|environ\[["']ENVIRONMENT["']\]""")
    # Affichage seul, dans l'avertissement du seed administrateur ; à retirer quand il lira ``current_environment``.
    allowed = {"api/services/auth_service.py"}
    readers = {
        path.relative_to(REPO_ROOT).as_posix()
        for folder in ("api", "services", "core", "models")
        for path in (REPO_ROOT / folder).rglob("*.py")
        if pattern.search(path.read_text(encoding="utf-8"))
    }

    assert readers <= allowed
