"""Hors lot : ce que « générer » écrit sous un choix testé dont des issues existent déjà.

Vrai service de génération, client LLM factice : on compte les appels facturables.
"""
from __future__ import annotations

from typing import Any, Dict
from unittest.mock import AsyncMock, MagicMock

import pytest

from models.dialogue_structure.unity_dialogue_node import (
    UnityDialogueGenerationResponse,
    UnityDialogueNodeContent,
)
from services.graph_choice_slots import ALL_OUTCOMES_WRITTEN
from services.graph_node_orchestrator import GenerationResult, GraphNodeOrchestrator

FILLED = {
    "testCriticalFailureNode": "NODE_CF",
    "testFailureNode": "NODE_F",
    "testSuccessNode": "NODE_S",
    "testCriticalSuccessNode": "NODE_CS",
}


@pytest.fixture
def llm_client() -> MagicMock:
    """Client LLM factice."""
    client = MagicMock()
    client.generate_variants = AsyncMock(
        return_value=[
            UnityDialogueGenerationResponse(
                title="Suite",
                node=UnityDialogueNodeContent(speaker="PNJ", line="« Soit. »"),
            )
        ]
    )
    return client


def _choice(outcomes: Dict[str, str]) -> Dict[str, Any]:
    return {"text": "Tenter", "test": "Force:10", **outcomes}


def _dialogue_node(outcomes: Dict[str, str]) -> Dict[str, Any]:
    return {"id": "P", "speaker": "PNJ", "line": "Alors ?", "choices": [_choice(outcomes)]}


async def _from_choice(outcomes: Dict[str, str], llm_client: MagicMock) -> GenerationResult:
    """Geste « Générer » sur le choix testé du nœud de dialogue."""
    node = _dialogue_node(outcomes)
    return await GraphNodeOrchestrator().generate(
        llm_client=llm_client,
        parent_node_id="P",
        parent_node_content=node,
        user_instructions="Continue",
        target_choice_index=0,
        dialogue_nodes=[node],
    )


async def _from_test_node(outcomes: Dict[str, str], llm_client: MagicMock) -> GenerationResult:
    """Geste « Générer la suite pour ce test » sur la barre de test."""
    return await GraphNodeOrchestrator().generate(
        llm_client=llm_client,
        parent_node_id="test-node-P-choice-0",
        parent_node_content={"type": "testNode", "test": "Force:10", "line": "Tenter"},
        user_instructions="Continue",
        dialogue_nodes=[_dialogue_node(outcomes)],
    )


GESTURES = pytest.mark.parametrize(
    "generate", [_from_choice, _from_test_node], ids=["choix", "barre-de-test"]
)


@GESTURES
@pytest.mark.asyncio
async def test_only_empty_outcomes_are_written(generate: Any, llm_client: MagicMock) -> None:
    """2 issues écrites : 2 appels, aucune connexion vers une issue déjà remplie."""
    result = await generate(
        {"testCriticalFailureNode": "NODE_CF", "testSuccessNode": "NODE_S"}, llm_client
    )

    assert llm_client.generate_variants.await_count == 2
    assert sorted(c["connection_type"] for c in result.suggested_connections) == [
        "test-critical-success",
        "test-failure",
    ]


@GESTURES
@pytest.mark.asyncio
async def test_fully_written_test_calls_nothing(generate: Any, llm_client: MagicMock) -> None:
    """4 issues écrites : un message, rien n'est repayé ni rebranché."""
    with pytest.raises(ValueError, match=ALL_OUTCOMES_WRITTEN):
        await generate(dict(FILLED), llm_client)

    assert llm_client.generate_variants.await_count == 0


@pytest.mark.asyncio
async def test_test_node_copy_counts_without_dialogue_nodes(llm_client: MagicMock) -> None:
    """Sans le graphe, la copie portée par la barre de test protège les issues écrites."""
    await GraphNodeOrchestrator().generate(
        llm_client=llm_client,
        parent_node_id="test-node-P-choice-0",
        parent_node_content={"type": "testNode", "test": "Force:10", "successNode": "NODE_S"},
        user_instructions="Continue",
    )

    assert llm_client.generate_variants.await_count == 3
