"""Tests du calcul breakdown tokens contexte (FR20)."""
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from models.context_optimization import ContextOptimizationRules
from models.context_selection import ContextSelection
from constants import Defaults
from models.prompt_structure import (
    ContextCategory,
    ContextItem,
    PromptMetadata,
    PromptSection,
    PromptStructure,
)
from services import context_token_budget
from services.context_token_budget import (
    clear_context_metrics_cache,
    compute_context_selection_token_metrics,
)
from services.context_selection_optimizer import optimize_context_selection
from tests.fixtures.mini_gdd import GUILDE, REPUTATION
from tests.fixtures.racing_cache import RacingCache
from tests.fixtures.scene_search import build_scene_gdd, chosen, scene_selections


@pytest.fixture(autouse=True)
def _clear_metrics_cache() -> None:
    """Isole chaque test du cache LRU module-level (mémoïsation par révision GDD)."""
    clear_context_metrics_cache()
    yield
    clear_context_metrics_cache()


def _built_context(*, selected_elements: dict, element_modes: dict, **_kwargs: object) -> PromptStructure:
    """Contexte de 42 tokens, partagés entre les fiches demandées, comme le rend ``ContextBuilder``."""
    categories = [
        ContextCategory(
            type=category,
            title=category.upper(),
            items=[
                ContextItem(
                    id=name,
                    name=name,
                    tokenCount=10,
                    metadata={"mode": element_modes[category][name]},
                )
                for name in selected_elements[category]
            ],
        )
        for category in ("characters", "locations")
        if selected_elements.get(category)
    ]
    sections = [PromptSection(type="context", title="", content="", categories=categories)]
    return PromptStructure(
        sections=sections if categories else [],
        metadata=PromptMetadata(
            totalTokens=42, generatedAt="2026-01-01T00:00:00", organizationMode="narrative"
        ),
    )


@pytest.fixture
def mock_builder() -> MagicMock:
    b = MagicMock()
    b.gdd_revision = 1
    b.build_context_json.side_effect = _built_context
    b.serialize_context_to_text.return_value = "context-text"
    return b


def test_compute_selection_tokens_full(mock_builder: MagicMock) -> None:
    """Sélection avec personnage → selection_tokens et au moins une ligne breakdown."""
    sel = ContextSelection(
        characters_full=["Alice"],
        characters_excerpt=[],
        locations_full=[],
        locations_excerpt=[],
        items_full=[],
        items_excerpt=[],
        species_full=[],
        species_excerpt=[],
        communities_full=[],
        communities_excerpt=[],
        dialogues_examples=[],
    )
    metrics = compute_context_selection_token_metrics(
        mock_builder,
        full_selection=sel,
        user_instructions=" ",
        field_configs=None,
        organization_mode="narrative",
        measurement_max_tokens=Defaults.MAX_CONTEXT_TOKENS,
    )
    assert metrics.selection_tokens == 42
    assert metrics.context_tokens == 42
    assert len(metrics.breakdown) == 1
    assert metrics.breakdown[0].entity_type == "characters"
    assert metrics.breakdown[0].mode == "full"
    assert "somme" in metrics.breakdown_note.lower() or "en-têtes" in metrics.breakdown_note.lower()


def test_compute_selection_empty(mock_builder: MagicMock) -> None:
    """Sélection vide → breakdown vide."""
    sel = ContextSelection()
    metrics = compute_context_selection_token_metrics(
        mock_builder,
        full_selection=sel,
        user_instructions=" ",
        field_configs=None,
        organization_mode="narrative",
        measurement_max_tokens=Defaults.MAX_CONTEXT_TOKENS,
    )
    assert metrics.selection_tokens == 42
    assert metrics.context_tokens == 42
    assert metrics.breakdown == []


def test_one_build_gives_the_total_and_every_line(mock_builder: MagicMock) -> None:
    """Plusieurs types et modes → un seul build, une ligne par type et mode."""
    sel = ContextSelection(
        characters_full=["Alice", "Bob"], characters_excerpt=["Carl"], locations_full=["Forest"]
    )

    metrics = compute_context_selection_token_metrics(
        mock_builder,
        full_selection=sel,
        user_instructions=" ",
        field_configs=None,
        organization_mode="narrative",
        measurement_max_tokens=Defaults.MAX_CONTEXT_TOKENS,
    )

    assert metrics.selection_tokens == 42
    assert [(row.entity_type, row.mode, row.token_count) for row in metrics.breakdown] == [
        ("characters", "full", 20),
        ("characters", "excerpt", 10),
        ("locations", "full", 10),
    ]
    assert mock_builder.build_context_json.call_count == 1


def test_metrics_cache_hit_avoids_rebuild(mock_builder: MagicMock) -> None:
    """Deux appels identiques → un seul build (2e résolu par le cache)."""
    sel = ContextSelection(characters_full=["Alice"])
    kwargs = dict(
        full_selection=sel,
        user_instructions=" ",
        field_configs=None,
        organization_mode="narrative",
        measurement_max_tokens=Defaults.MAX_CONTEXT_TOKENS,
    )
    first = compute_context_selection_token_metrics(mock_builder, **kwargs)
    second = compute_context_selection_token_metrics(mock_builder, **kwargs)
    assert first is second
    assert mock_builder.build_context_json.call_count == 1


def test_cached_metrics_survive_an_eviction_by_another_estimate(
    mock_builder: MagicMock, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Une autre estimation chasse la mesure pendant qu'on la relit : l'estimation ne tombe pas."""
    cache = RacingCache()
    monkeypatch.setattr(context_token_budget, "_METRICS_CACHE", cache)
    monkeypatch.setattr(context_token_budget, "_METRICS_CACHE_MAXSIZE", 1)

    def measured(name: str) -> context_token_budget.ContextSelectionTokenMetrics:
        return compute_context_selection_token_metrics(
            mock_builder,
            full_selection=ContextSelection(characters_full=[name]),
            user_instructions=" ",
            field_configs=None,
            organization_mode="narrative",
            measurement_max_tokens=Defaults.MAX_CONTEXT_TOKENS,
        )

    first = measured("Alice")
    cache.rival = lambda: measured("Bob")

    assert measured("Alice") is first
    assert cache.rival_thread is not None
    cache.rival_thread.join(timeout=5.0)
    assert len(cache) == 1


def test_metrics_cache_invalidated_on_revision_change(mock_builder: MagicMock) -> None:
    """Un changement de révision GDD force un nouveau build (cache invalidé)."""
    sel = ContextSelection(characters_full=["Alice"])
    kwargs = dict(
        full_selection=sel,
        user_instructions=" ",
        field_configs=None,
        organization_mode="narrative",
        measurement_max_tokens=Defaults.MAX_CONTEXT_TOKENS,
    )
    compute_context_selection_token_metrics(mock_builder, **kwargs)
    mock_builder.gdd_revision = 2
    compute_context_selection_token_metrics(mock_builder, **kwargs)
    assert mock_builder.build_context_json.call_count == 2


def test_metrics_reuses_prebuilt_structure(mock_builder: MagicMock) -> None:
    """prebuilt_structure fourni → aucun build_context_json (chemin /dialogues)."""
    sel = ContextSelection(characters_full=["Alice"])
    prebuilt = PromptStructure(
        sections=[],
        metadata=PromptMetadata(
            totalTokens=50,
            generatedAt="2026-01-01T00:00:00",
            organizationMode="narrative",
        ),
    )
    metrics = compute_context_selection_token_metrics(
        mock_builder,
        full_selection=sel,
        user_instructions=" ",
        field_configs=None,
        organization_mode="narrative",
        measurement_max_tokens=Defaults.MAX_CONTEXT_TOKENS,
        prebuilt_structure=prebuilt,
    )
    assert metrics.selection_tokens == 50
    assert mock_builder.build_context_json.call_count == 0


@pytest.mark.parametrize("kept", [
    {"communities": {"Guilde des Prêteurs": chosen(GUILDE, "full")}},
    {"game_systems": {"Réputation": chosen(REPUTATION, "full", reason="system_rule")}},
], ids=["fiche", "regle-du-jeu"])
def test_optimizer_counts_the_kept_fiches(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, kept: dict) -> None:
    """Une fiche gardée pèse dans la sélection mesurée : « budget respecté » en tient compte."""
    monkeypatch.setenv("GDD_DISK_CACHE", "false")
    builder = build_scene_gdd(tmp_path / "gdd")

    def measured(selections: dict, budget: int):
        return optimize_context_selection(
            builder, initial_selection=ContextSelection.model_validate(selections), user_instructions="",
            field_configs=None, organization_mode="narrative", budget_tokens=budget, rules=ContextOptimizationRules(),
        )

    bare = measured(scene_selections(), 50000).selection_tokens_before
    with_kept = measured(scene_selections({"selected_elements": kept, "searched": False}), bare)

    assert with_kept.selection_tokens_before > bare
    assert with_kept.no_op is False
