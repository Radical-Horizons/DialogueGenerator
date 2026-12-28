"""Champs des fiches, organisation, vocabulaire et guides : ce que chaque réglage change au prompt."""
from __future__ import annotations

from typing import Any, Dict, Optional

import pytest

from services.opening_request import BasePromptRequest
from services.prompt_settings import PromptSettings

CONFIG: Dict[str, Any] = {
    "character": {"1": [{"path": "Nom", "essential": True}], "2": [{"path": "Voix"}]},
}


@pytest.fixture(autouse=True)
def essentials(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        "services.prompt_settings.default_field_paths", lambda _config: ({}, {"character": ["Nom"]})
    )


@pytest.mark.parametrize(
    ("chosen", "expected"),
    [
        (None, None),
        ({}, None),
        ({"character": ["Voix", "Nom"]}, {"character": ["Nom", "Voix"]}),
        ({"character": []}, {"character": ["Nom"]}),
        ({"item": ["Usage"]}, {"item": ["Usage"]}),
    ],
    ids=["aucun-choix", "vide", "essentiels-en-tete", "tout-decoche", "sans-essentiel"],
)
def test_chosen_fields_always_carry_the_essentials(
    chosen: Optional[Dict[str, Any]], expected: Optional[Dict[str, Any]]
) -> None:
    assert PromptSettings(field_configs=chosen).chosen_fields(CONFIG) == expected


def test_context_is_only_read_for_an_automatic_level() -> None:
    assert not PromptSettings().reads_context_for_vocabulary()
    assert not PromptSettings(vocabulary_config={"Mondialement": "all"}).reads_context_for_vocabulary()
    assert PromptSettings(vocabulary_config={"Occulte": "auto"}).reads_context_for_vocabulary()


def test_a_request_gives_back_its_settings_alone() -> None:
    asked = PromptSettings(
        field_configs={"character": ["Voix"]},
        organization_mode="minimal",
        vocabulary_config={"Localement": "all"},
        include_narrative_guides=False,
    )
    request = BasePromptRequest.model_construct(user_instructions="x", **asked.model_dump())
    assert request.prompt_settings() == asked
