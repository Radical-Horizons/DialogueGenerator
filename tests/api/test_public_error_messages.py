"""Texte d'un échec de génération montré à l'auteur."""
from __future__ import annotations

import json

import pytest

from api.exceptions import ValidationException
from core.errors import INTERNAL_ERROR_MESSAGE
from core.llm.errors import TIMED_OUT_MESSAGE
from services.generation_stream import describe_generation_error


def _json_error() -> Exception:
    try:
        json.loads("{")
    except json.JSONDecodeError as exc:
        return exc
    raise AssertionError("JSON invalide accepté")


@pytest.mark.parametrize(
    ("exc", "expected"),
    [
        (ValueError("Aucune suite à écrire sur cette réplique."), "Aucune suite à écrire sur cette réplique."),
        (ValidationException(message="Budget atteint."), "Budget atteint."),
        (TimeoutError(), TIMED_OUT_MESSAGE),
        (RuntimeError("/opt/app/secret.json introuvable"), INTERNAL_ERROR_MESSAGE),
        (_json_error(), INTERNAL_ERROR_MESSAGE),
        (UnicodeDecodeError("utf-8", b"\\xff", 0, 1, "invalid start byte"), INTERNAL_ERROR_MESSAGE),
        (ValueError(), INTERNAL_ERROR_MESSAGE),
    ],
)
def test_only_messages_meant_for_the_author_leave_the_server(
    exc: Exception, expected: str
) -> None:
    assert describe_generation_error(exc)[0] == expected
