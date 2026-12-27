"""Champs par défaut lus dans ``context_config.json``, y compris abîmé à la main."""
from __future__ import annotations

from typing import Any

import pytest

from services.context_field_defaults import default_field_paths


def test_short_and_never_truncated_fields_are_essential() -> None:
    """Toutes les priorités comptent ; un champ long reste par défaut sans être essentiel."""
    config = {
        "character": {
            "1": [{"path": "Nom"}, {"path": "Résumé", "truncate": 200}],
            "2": [{"path": "Histoire", "truncate": 201}],
        }
    }

    assert default_field_paths(config) == (
        {"character": ["Nom", "Résumé", "Histoire"]},
        {"character": ["Nom", "Résumé"]},
    )


@pytest.mark.parametrize(
    ("config", "expected"),
    [
        (None, {}),
        ({"character": ["Nom"]}, {}),
        ({"character": {"1": "Nom", "2": [{"path": "Alias"}]}}, {"character": ["Alias"]}),
        ({"character": {"1": ["Nom", {"truncate": 10}, {"path": "Alias"}]}}, {"character": ["Alias"]}),
    ],
)
def test_a_malformed_entry_does_not_hide_the_others(config: Any, expected: dict[str, list[str]]) -> None:
    """Une entrée illisible est ignorée, les autres champs restent proposés."""
    assert default_field_paths(config)[0] == expected
