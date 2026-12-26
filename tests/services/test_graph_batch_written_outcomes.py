"""Lot de génération : une issue de test déjà écrite n'est jamais régénérée.

Un choix testé ne porte pas de ``targetNode`` réel, ses suites vivent dans les champs
``test*Node`` : un lot qui ne regarde que ``targetNode`` les réécrit et les repaie.
Vrai service de génération, client LLM factice : on compte les appels facturables.
"""
from __future__ import annotations

import asyncio
from typing import Any, Dict, List, Optional, Tuple
from unittest.mock import AsyncMock, MagicMock

import pytest

from core.llm.errors import LLMProviderError
from models.dialogue_structure.unity_dialogue_node import (
    UnityDialogueChoiceContent,
    UnityDialogueGenerationResponse,
    UnityDialogueNodeContent,
)
from services.graph_generation_service import GraphGenerationService
from services.unity_dialogue_generation_service import UnityDialogueGenerationService

OUTCOME_FIELDS = (
    "testCriticalFailureNode",
    "testFailureNode",
    "testSuccessNode",
    "testCriticalSuccessNode",
)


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


def _parent(*choices: Dict[str, Any]) -> Dict[str, Any]:
    return {"id": "P", "speaker": "PNJ", "line": "Alors ?", "choices": list(choices)}


def _tested(**outcomes: Optional[str]) -> Dict[str, Any]:
    return {"text": "Tenter", "test": "Force:10", **outcomes}


async def _run(parent: Dict[str, Any], llm_client: MagicMock, **options: Any) -> Dict[str, Any]:
    service = GraphGenerationService(UnityDialogueGenerationService())
    return await service.generate_nodes_for_all_choices(
        parent_node=parent,
        instructions="Continue",
        llm_client=llm_client,
        **options,
    )


@pytest.mark.asyncio
@pytest.mark.parametrize("target", [None, "END"], ids=["sans-targetNode", "targetNode-END"])
async def test_fully_written_test_choice_is_not_regenerated(
    target: Optional[str], llm_client: MagicMock
) -> None:
    """Les 4 issues écrites : aucun appel, le choix compte comme connecté."""
    choice = _tested(**{name: f"NODE_{name}" for name in OUTCOME_FIELDS})
    if target:
        choice["targetNode"] = target

    result = await _run(_parent(choice), llm_client)

    assert llm_client.generate_variants.await_count == 0
    assert result["nodes"] == []
    assert result["connections"] == []
    assert result["connected_choices_count"] == 1


@pytest.mark.asyncio
async def test_only_empty_test_outcomes_are_generated(llm_client: MagicMock) -> None:
    """2 issues écrites, 2 vides (absente et END) : 2 appels, 2 liens, rien d'écrasé."""
    choice = _tested(
        testCriticalFailureNode="NODE_CF",
        testFailureNode="END",
        testSuccessNode="NODE_S",
    )

    result = await _run(_parent(choice), llm_client)

    assert llm_client.generate_variants.await_count == 2
    assert len(result["nodes"]) == 2
    assert sorted(c["connection_type"] for c in result["connections"]) == [
        "test-critical-success",
        "test-failure",
    ]
    assert {c["to"] for c in result["connections"]} == {n["id"] for n in result["nodes"]}
    assert {c["from"] for c in result["connections"]} == {"test-node-P-choice-0"}


@pytest.mark.asyncio
async def test_batch_pays_one_call_per_open_slot(llm_client: MagicMock) -> None:
    """Test rempli + test vide + choix simple : 5 appels, un par emplacement."""
    filled = _tested(**{name: f"NODE_{name}" for name in OUTCOME_FIELDS})

    result = await _run(_parent(filled, _tested(), {"text": "Partir"}), llm_client)

    assert llm_client.generate_variants.await_count == 5
    assert len(result["nodes"]) == 5
    assert result["connected_choices_count"] == 1
    assert not any(c["from"] == "test-node-P-choice-0" for c in result["connections"])


@pytest.mark.asyncio
async def test_failed_outcome_keeps_the_others_and_is_reported(llm_client: MagicMock) -> None:
    """Une issue sur quatre échoue : trois nœuds reliés, et la réponse comptée en échec."""
    written = llm_client.generate_variants.return_value
    llm_client.generate_variants = AsyncMock(
        side_effect=[written, LLMProviderError(503), written, written]
    )

    result = await _run(_parent(_tested()), llm_client)

    assert len(result["nodes"]) == 3
    assert {c["to"] for c in result["connections"]} == {n["id"] for n in result["nodes"]}
    assert result["failed_choices_count"] == 1
    error = result["failed_choices"][0]["error"]
    assert "Échec" in error and str(LLMProviderError(503)) in error


@pytest.mark.asyncio
async def test_provider_outage_on_every_choice_is_raised(llm_client: MagicMock) -> None:
    """Fournisseur en panne pour tout le lot : son erreur remonte, pas un « voir les logs »."""
    llm_client.generate_variants = AsyncMock(side_effect=LLMProviderError(429))

    with pytest.raises(LLMProviderError):
        await _run(_parent(_tested(), {"text": "Partir"}), llm_client)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "options", [{"choices_mode": "free"}, {"max_choices": 3}], ids=["libre", "plafond"]
)
async def test_outcomes_with_answers_are_kept(llm_client: MagicMock, options: Dict[str, Any]) -> None:
    """Une issue suit le nombre de réponses demandé : ses réponses ne la font pas rejeter."""
    llm_client.generate_variants.return_value = [
        UnityDialogueGenerationResponse(
            title="Suite",
            node=UnityDialogueNodeContent(
                speaker="PNJ",
                line="« Soit. »",
                choices=[UnityDialogueChoiceContent(text=text) for text in ("Oui", "Non")],
            ),
        )
    ]

    result = await _run(_parent(_tested()), llm_client, **options)

    assert len(result["nodes"]) == 4
    assert result["failed_choices_count"] == 0


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("options", "ceiling"),
    [
        ({"choices_mode": "free", "max_choices": 3}, None),
        ({"choices_mode": "capped", "max_choices": 3}, 3),
        ({"choices_mode": "free", "max_choices": 0}, 0),
    ],
    ids=["libre", "plafond", "feuille"],
)
async def test_every_call_gets_the_same_ceiling(
    llm_client: MagicMock, options: Dict[str, Any], ceiling: Optional[int]
) -> None:
    """Le mode libre lève le plafond demandé, sauf zéro : une feuille reste une feuille."""
    rendered: List[Tuple[str, Optional[int]]] = []

    def render(body: str, max_choices: Optional[int]) -> str:
        rendered.append((body, max_choices))
        return f"<prompt>{body}</prompt>"

    result = await _run(_parent(_tested(), {"text": "Partir"}), llm_client, render_prompt=render, **options)

    assert len(result["nodes"]) == 5
    assert [max_choices for _, max_choices in rendered] == [ceiling] * 5
    followups = [body for body, _ in rendered if "Partir" in body]
    assert len(followups) == 1 and "Alors ?" in followups[0] and "Continue" in followups[0]


@pytest.mark.asyncio
async def test_batch_reports_progress_and_keeps_the_order_of_the_choices(llm_client: MagicMock) -> None:
    """La première réponse finit la dernière ; un suivi en panne n'annule rien."""
    written = llm_client.generate_variants.return_value
    second_done = asyncio.Event()

    async def answer(**options: Any) -> Any:
        if "Rester" in options["prompt"]:
            await second_done.wait()
        else:
            second_done.set()
        return written

    llm_client.generate_variants = AsyncMock(side_effect=answer)
    progress: List[Tuple[int, int]] = []

    def report(completed: int, total: int) -> None:
        progress.append((completed, total))
        raise RuntimeError("suivi fermé")

    result = await _run(
        _parent({"text": "Rester"}, {"text": "Partir"}), llm_client, progress_callback=report
    )

    assert [c["via_choice_index"] for c in result["connections"]] == [0, 1]
    assert progress == [(1, 2), (2, 2)]


@pytest.mark.asyncio
async def test_first_failure_stops_a_batch_that_wants_everything(llm_client: MagicMock) -> None:
    """Sans ``allow_partial``, l'erreur de la réponse remonte telle quelle et annule les autres appels."""
    cancelled: List[bool] = []

    async def answer(**options: Any) -> Any:
        if "Rester" in options["prompt"]:
            try:
                await asyncio.Event().wait()
            except asyncio.CancelledError:
                cancelled.append(True)
                raise
        raise LLMProviderError(503)

    llm_client.generate_variants = AsyncMock(side_effect=answer)

    with pytest.raises(LLMProviderError):
        await _run(_parent({"text": "Rester"}, {"text": "Partir"}), llm_client, allow_partial=False)

    assert cancelled == [True]
