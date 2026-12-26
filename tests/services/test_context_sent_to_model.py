"""Contexte GDD tel qu'il part au modèle : figé, et propre à chaque requête.

Le « dialogue précédent » restait sur le ``ContextBuilder`` partagé et revenait dans les réponses
suivantes, pour tous les comptes (retiré le 2026-12-24). Son texte n'atteignait jamais le modèle.
"""
from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Dict, Optional
from unittest.mock import MagicMock

import pytest

from api.routers.dialogues import _build_prompt_from_request
from api.schemas.dialogue import EstimateTokensRequest
from models.context_selection import ContextSelection
from core.context.context_builder import ContextBuilder
from core.prompt.prompt_engine import BuiltPrompt, PromptEngine
from models.prompt_structure import PromptStructure
from services.context_truncator import clear_token_count_cache
from tests.fixtures.context_gdd import build_context_gdd

REFERENCE_PATH = Path(__file__).parents[1] / "fixtures" / "context_prompt_reference.json"
"""Rendu de la révision 703078c51, encore dotée du dialogue précédent ; jamais régénéré avec le code testé."""

BUDGETS = {"normal": 40000, "serre": 260}
SECRET = "Réplique d'un autre auteur"


def _build(
    builder: ContextBuilder, *, budget: int = BUDGETS["normal"], previous: Optional[str] = None
) -> tuple[BuiltPrompt, PromptStructure]:
    """Prompt d'une requête, par le chemin de l'aperçu et de l'estimation."""
    skills, traits = MagicMock(), MagicMock()
    skills.load_skills.return_value = []
    traits.get_trait_labels.return_value = []
    request = EstimateTokensRequest(
        context_selections=ContextSelection(
            characters_full=["La Veilleuse", "Le Passeur"],
            locations_full=["Phare du Détroit"],
            items_full=["Lanterne de sel"],
        ),
        user_instructions="Il demande le passage.",
        npc_speaker_id="La Veilleuse",
        player_character_id="Le Passeur",
        previous_dialogue_preview=previous,
    ).model_copy(update={"max_context_tokens": budget})  # sous le minimum du schéma : mini-GDD
    engine = PromptEngine(system_prompt_template="système", context_builder=builder)
    service: Any = SimpleNamespace(context_builder=builder)
    return _build_prompt_from_request(request, service, engine, skills, traits)


def rendered_contexts(builder: ContextBuilder) -> Dict[str, str]:
    """Bloc ``<context>`` du prompt final, au budget habituel puis coupé (forme plate)."""
    contexts: Dict[str, str] = {}
    for name, budget in BUDGETS.items():
        raw = _build(builder, budget=budget)[0].raw_prompt
        contexts[name] = raw[raw.index("<context>") : raw.rindex("</context>")]
    return contexts


@pytest.fixture
def builder(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> ContextBuilder:
    """Vrai ``ContextBuilder`` sur le mini-GDD."""
    monkeypatch.setenv("GDD_DISK_CACHE", "false")
    return build_context_gdd(tmp_path / "gdd")


def test_context_sent_to_the_model_is_unchanged(builder: ContextBuilder) -> None:
    """À l'octet près, le contexte d'avant, que les comptes de tokens soient à faire ou déjà en cache."""
    reference = json.loads(REFERENCE_PATH.read_text(encoding="utf-8"))
    clear_token_count_cache()

    assert rendered_contexts(builder) == reference
    assert rendered_contexts(builder) == reference


@pytest.mark.parametrize("budget", BUDGETS.values(), ids=BUDGETS.keys())
def test_previous_dialogue_of_a_request_is_ignored_and_never_kept(builder: ContextBuilder, budget: int) -> None:
    """Un vieil onglet peut encore envoyer le champ : rien n'en part au modèle, rien n'en reste ensuite."""
    plain, plain_structure = _build(builder, budget=budget)
    old_tab, old_tab_structure = _build(builder, budget=budget, previous=SECRET)
    after, after_structure = _build(builder, budget=budget)

    assert old_tab.raw_prompt == after.raw_prompt == plain.raw_prompt
    assert plain_structure.metadata.totalTokens > 0
    for structure in (old_tab_structure, after_structure):
        assert SECRET not in structure.model_dump_json()
        assert structure.metadata.totalTokens == plain_structure.metadata.totalTokens
