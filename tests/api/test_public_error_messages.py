"""Texte d'un échec de génération montré à l'auteur, en production."""
from __future__ import annotations

import json

import pytest

from api.exceptions import INTERNAL_ERROR_MESSAGE, ValidationException, generation_error_message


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
        (TimeoutError(), "Le modèle n'a pas répondu à temps."),
        (RuntimeError("/opt/app/secret.json introuvable"), INTERNAL_ERROR_MESSAGE),
        (_json_error(), INTERNAL_ERROR_MESSAGE),
        (UnicodeDecodeError("utf-8", b"\\xff", 0, 1, "invalid start byte"), INTERNAL_ERROR_MESSAGE),
        (ValueError(), INTERNAL_ERROR_MESSAGE),
    ],
)
def test_only_messages_meant_for_the_author_leave_the_server(
    monkeypatch: pytest.MonkeyPatch, exc: Exception, expected: str
) -> None:
    monkeypatch.setenv("ENVIRONMENT", "production")
    assert generation_error_message(exc) == expected
