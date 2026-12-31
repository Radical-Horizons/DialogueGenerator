"""Interface compilée plus ancienne que l'application : dite au démarrage."""
from __future__ import annotations

from pathlib import Path

import pytest

from api.utils.frontend_build import stale_build_warning


@pytest.mark.parametrize(
    ("content", "shown"),
    [('{"version": "1.15.0"}', "1.15.0"), (None, "inconnue"), ("{", "inconnue"), ("[]", "inconnue")],
)
def test_other_or_unknown_version_is_said(tmp_path: Path, content: str | None, shown: str) -> None:
    """Un build d'une autre version, ou d'avant ``version.json``."""
    if content is not None:
        (tmp_path / "version.json").write_text(content, encoding="utf-8")

    warning = stale_build_warning(tmp_path, "1.17.1")

    assert warning is not None
    assert f"version {shown}" in warning and "npm run build" in warning


def test_build_of_the_same_version_says_nothing(tmp_path: Path) -> None:
    """Build à jour : aucun avertissement."""
    (tmp_path / "version.json").write_text('{"version": "1.17.1"}', encoding="utf-8")

    assert stale_build_warning(tmp_path, "1.17.1") is None
