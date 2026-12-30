"""Accord d'un nombre et de son nom dans les phrases montrées à l'auteur."""
from __future__ import annotations

import pytest

from utils.french_text import counted


@pytest.mark.parametrize(("count", "expected"), [(0, "0 réplique"), (1, "1 réplique"), (3, "3 répliques")])
def test_plain_noun(count: int, expected: str) -> None:
    """Le « s » ne vient qu'à partir de deux."""
    assert counted(count, "réplique") == expected


def test_given_plural() -> None:
    """Un groupe de plusieurs mots s'accorde en entier."""
    assert counted(2, "fiche mise à jour", "fiches mises à jour") == "2 fiches mises à jour"
