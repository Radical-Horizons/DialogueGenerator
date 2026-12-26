"""Tests unitaires pour DialogueTreeExpansionService."""
from __future__ import annotations

import asyncio
import json
from collections import Counter
from typing import Any, List, Optional
from unittest.mock import AsyncMock, MagicMock

import pytest

from api.schemas.dialogue import ContextSelection, GenerateUnityDialogueResponse
from core.llm.answers import Answer, UnusableAnswer, UnusableReason
from core.llm.llm_client import ILLMClient
from models.dialogue_structure.unity_dialogue_node import (
    UnityDialogueChoiceContent,
    UnityDialogueGenerationResponse,
    UnityDialogueNodeContent,
)
from services.dialogue_tree_expansion_service import (
    DialogueTreeExpansionService,
    TreeExpansionError,
    TreeExpansionResult,
    _apply_connections,
    estimate_tree_llm_calls,
)
from services.graph_node_orchestrator import GenerationResult
from services.json_renderer.unity_json_renderer import UnityJsonRenderer
from services.unity_export_validation_service import validate_unity_export_document


class TestEstimateTreeLlmCalls:
    """Tests pour l'estimation du nombre d'appels LLM."""

    def test_depth_4_choices_3(self) -> None:
        assert estimate_tree_llm_calls(4, 3) == 121

    def test_depth_2_choices_2(self) -> None:
        assert estimate_tree_llm_calls(2, 2) == 7


class TestApplyConnections:
    """Tests pour l'application des connexions parent→enfant."""

    def test_sets_target_node_on_choice(self) -> None:
        parent = {
            "id": "START",
            "choices": [
                {"text": "A", "targetNode": "END"},
                {"text": "B", "targetNode": "END"},
            ],
        }
        child = {"id": "NODE_1", "line": "Réponse"}
        registry = {"START": parent}
        connections = [
            {
                "from": "START",
                "to": "NODE_1",
                "via_choice_index": 0,
                "connection_type": "choice",
            }
        ]
        new_ids = _apply_connections(registry, "START", connections, [child])
        assert new_ids == ["NODE_1"]
        assert parent["choices"][0]["targetNode"] == "NODE_1"


@pytest.mark.asyncio
async def test_expand_depth_2_choices_2() -> None:
    """BFS depth=2, choices=2 → 7 nœuds avec connexions et feuilles sans choix."""
    unity_orchestrator = MagicMock()
    start_json = json.dumps(
        [
            {
                "id": "START",
                "speaker": "PNJ",
                "line": "Bonjour",
                "choices": [
                    {"text": "Choix A", "targetNode": "END"},
                    {"text": "Choix B", "targetNode": "END"},
                ],
            }
        ]
    )
    unity_orchestrator.generate = AsyncMock(
        return_value=GenerateUnityDialogueResponse(
            json_content=start_json,
            title="Test",
            raw_prompt="prompt",
            prompt_hash="hash",
            estimated_tokens=100,
        )
    )

    graph_orchestrator = MagicMock()
    call_count = 0

    async def fake_generate(**kwargs: object) -> GenerationResult:
        nonlocal call_count
        call_count += 1
        parent_id = kwargs["parent_node_id"]
        max_choices = kwargs.get("max_choices")
        if max_choices == 0:
            leaf_a = {"id": f"LEAF_{parent_id}_A", "line": "Fin A"}
            leaf_b = {"id": f"LEAF_{parent_id}_B", "line": "Fin B"}
            return GenerationResult(
                nodes=[leaf_a, leaf_b],
                suggested_connections=[
                    {
                        "from": parent_id,
                        "to": leaf_a["id"],
                        "via_choice_index": 0,
                        "connection_type": "choice",
                    },
                    {
                        "from": parent_id,
                        "to": leaf_b["id"],
                        "via_choice_index": 1,
                        "connection_type": "choice",
                    },
                ],
                parent_node_id=str(parent_id),
                generated_choices_count=2,
            )
        node_a = {
            "id": f"NODE_{parent_id}_A",
            "line": "A",
            "choices": [
                {"text": "x", "targetNode": "END"},
                {"text": "y", "targetNode": "END"},
            ],
        }
        node_b = {
            "id": f"NODE_{parent_id}_B",
            "line": "B",
            "choices": [
                {"text": "z", "targetNode": "END"},
                {"text": "w", "targetNode": "END"},
            ],
        }
        return GenerationResult(
            nodes=[node_a, node_b],
            suggested_connections=[
                {"from": parent_id, "to": node_a["id"], "via_choice_index": 0, "connection_type": "choice"},
                {"from": parent_id, "to": node_b["id"], "via_choice_index": 1, "connection_type": "choice"},
            ],
            parent_node_id=str(parent_id),
            generated_choices_count=2,
        )

    graph_orchestrator.generate = fake_generate

    service = DialogueTreeExpansionService(graph_orchestrator=graph_orchestrator)
    context = ContextSelection(characters_full=["Uresaïr"])
    result = await service.expand(
        unity_orchestrator=unity_orchestrator,
        llm_client=MagicMock(),
        user_instructions="Scène de test",
        context_selections=context,
        max_depth=2,
        max_choices=2,
        llm_model_identifier="gpt-5.6-luna",
    )

    assert result.node_count == 7
    assert result.levels_expanded == 2
    assert result.llm_calls >= 5
    assert result.document["schemaVersion"] == "1.2.0"
    assert result.expansion_status == "complete"
    start = next(n for n in result.document["nodes"] if n["id"] == "START")
    assert start["choices"][0]["targetNode"] != "END"
    for node in result.document["nodes"]:
        for choice in node.get("choices") or []:
            assert choice.get("choiceId"), f"choiceId manquant sur {node.get('id')}"


@pytest.mark.asyncio
async def test_expand_fail_fast_on_parent_error() -> None:
    """Sans allow_partial, un échec parent lève TreeExpansionError."""
    unity_orchestrator = MagicMock()
    start_json = json.dumps(
        [
            {
                "id": "START",
                "line": "Bonjour",
                "choices": [{"text": "Choix A", "targetNode": "END"}],
            }
        ]
    )
    unity_orchestrator.generate = AsyncMock(
        return_value=GenerateUnityDialogueResponse(
            json_content=start_json,
            title="Test",
            raw_prompt="prompt",
            prompt_hash="hash",
            estimated_tokens=100,
        )
    )
    unity_orchestrator.dialogue_service.context_builder.get_characters_names.return_value = [
        "Uresaïr"
    ]

    graph_orchestrator = MagicMock()

    async def failing_generate(**kwargs: object) -> GenerationResult:
        raise ValueError("validation simulée")

    graph_orchestrator.generate = failing_generate

    service = DialogueTreeExpansionService(graph_orchestrator=graph_orchestrator)
    context = ContextSelection(characters_full=["Uresaïr"])

    with pytest.raises(TreeExpansionError, match="START"):
        await service.expand(
            unity_orchestrator=unity_orchestrator,
            llm_client=MagicMock(),
            user_instructions="Scène de test",
            context_selections=context,
            max_depth=1,
            max_choices=1,
            llm_model_identifier="gpt-5.6-luna",
            allow_partial=False,
        )


def _start_with(choices: int) -> MagicMock:
    """Orchestrateur dont le START porte ``choices`` réponses sans suite."""
    orchestrator = MagicMock()
    start = {
        "id": "START",
        "line": "Bonjour",
        "choices": [{"text": f"Choix {i}", "targetNode": "END"} for i in range(choices)],
    }
    orchestrator.generate = AsyncMock(
        return_value=GenerateUnityDialogueResponse(
            json_content=json.dumps([start]),
            title="Test",
            raw_prompt="prompt",
            prompt_hash="hash",
            estimated_tokens=100,
        )
    )
    orchestrator.dialogue_service.context_builder.get_characters_names.return_value = ["Uresaïr"]
    return orchestrator


@pytest.mark.asyncio
@pytest.mark.parametrize(("allow_partial", "started_parents"), [(False, 2), (True, 4)])
async def test_first_blocking_failure_stops_the_sibling_calls(
    allow_partial: bool, started_parents: int
) -> None:
    """Deux parents à la fois, le premier échoue : les suivants ne partent pas, celui en vol s'arrête.

    En mode partiel, au contraire, chaque parent est écrit.
    """
    after_failure: List[str] = []
    started: List[str] = []
    cancelled: List[str] = []

    async def generate(**kwargs: Any) -> GenerationResult:
        parent_id = kwargs["parent_node_id"]
        if parent_id == "START":
            children = [
                {"id": f"N{i}", "line": "…", "choices": [{"text": "a", "targetNode": "END"}] * 4}
                for i in range(4)
            ]
            return GenerationResult(
                nodes=children,
                suggested_connections=[
                    {"from": "START", "to": child["id"], "via_choice_index": i, "connection_type": "choice"}
                    for i, child in enumerate(children)
                ],
                parent_node_id="START",
                generated_choices_count=4,
            )
        started.append(parent_id)
        if parent_id == "N0":
            await asyncio.sleep(0)
            raise ValueError("Réponse du modèle tronquée.")
        try:
            await asyncio.sleep(0.02)
        except asyncio.CancelledError:
            cancelled.append(parent_id)
            raise
        after_failure.append(parent_id)
        return GenerationResult(
            nodes=[], suggested_connections=[], parent_node_id=parent_id, generated_choices_count=0
        )

    graph_orchestrator = MagicMock()
    graph_orchestrator.generate = generate
    expansion = DialogueTreeExpansionService(graph_orchestrator=graph_orchestrator).expand(
        unity_orchestrator=_start_with(4),
        llm_client=MagicMock(),
        user_instructions="Scène de test",
        context_selections=ContextSelection(characters_full=["Uresaïr"]),
        max_depth=2,
        max_choices=4,
        llm_model_identifier="gpt-6-luna",
        max_concurrency=2,
        allow_partial=allow_partial,
    )

    if allow_partial:
        assert (await expansion).failed_parents == ["N0"]
    else:
        with pytest.raises(TreeExpansionError, match="N0"):
            await expansion
        await asyncio.sleep(0.05)
        assert (cancelled, after_failure) == (["N1"], [])

    assert len(started) == started_parents


async def _loop_turns(count: int) -> None:
    """Attente en tours de boucle : l'ordre des appels ne dépend pas de la charge de la machine."""
    for _ in range(count):
        await asyncio.sleep(0)


class _CountingClient(ILLMClient):
    """Modèle dont une seule réponse, la ``failing_call``-ième, est inutilisable ; il compte ses appels.

    Les appels du même niveau finissent après elle : partis avant l'échec, ils sont en vol.
    """

    model_name = "gpt-6-luna"

    def __init__(self, failing_call: int, *, level_start: int, tested: bool) -> None:
        """Chaque nœud rendu porte trois réponses ; ``tested`` : la première est à test."""
        self.failing_call = failing_call
        self.level_start = level_start
        self.first_choice = UnityDialogueChoiceContent(
            text="Choix 0", test="Raison+Diplomatie:8" if tested else None
        )
        self.calls = 0
        self.failed = asyncio.Event()
        self.started_after_failure: List[int] = []
        self.finished_after_failure: List[int] = []

    async def generate_variants(self, *_args: Any, **_kwargs: Any) -> List[Answer]:
        """Répond ; les parents du niveau en échec ne finissent pas tous ensemble."""
        self.calls += 1
        rank = self.calls
        if self.failed.is_set():
            self.started_after_failure.append(rank)
        if rank == self.failing_call:
            await _loop_turns(50)
            self.failed.set()
            return [UnusableAnswer(UnusableReason.OUTPUT_LIMIT, "coupée")]
        if rank >= self.level_start:
            await self.failed.wait()
            await _loop_turns(200 * (1 + rank // 3 % 3))
        if self.failed.is_set():
            self.finished_after_failure.append(rank)
        choices = [self.first_choice, *(UnityDialogueChoiceContent(text=f"Choix {i}") for i in (1, 2))]
        return [
            UnityDialogueGenerationResponse(
                title="Suite", node=UnityDialogueNodeContent(speaker="PNJ", line="« Soit. »", choices=choices)
            )
        ]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("tested", "level_start", "failing_call"),
    [(False, 4, 5), (False, 13, 14), (False, 13, 18), (True, 4, 5), (True, 22, 24)],
    ids=["réponse, niveau 2", "réponse, niveau 3", "autre parent, niveau 3", "issue, niveau 2", "issue, niveau 3"],
)
async def test_first_unusable_answer_stops_every_call(
    tested: bool, level_start: int, failing_call: int
) -> None:
    """Vrai service du graphe : une seule réponse en échec, et plus aucun appel ne part ni ne va à son terme."""
    client = _CountingClient(failing_call, level_start=level_start, tested=tested)

    with pytest.raises(TreeExpansionError, match="coupée"):
        await DialogueTreeExpansionService().expand(
            unity_orchestrator=_start_with(3),
            llm_client=client,
            user_instructions="Scène de test",
            context_selections=ContextSelection(characters_full=["Uresaïr"]),
            max_depth=3,
            max_choices=3,
            llm_model_identifier="gpt-6-luna",
        )

    assert (client.started_after_failure, client.finished_after_failure) == ([], [])
    assert asyncio.all_tasks() == {asyncio.current_task()}


OUTCOME_FIELDS = (
    "testCriticalFailureNode",
    "testFailureNode",
    "testSuccessNode",
    "testCriticalSuccessNode",
)


async def _expand_with_tests(
    max_depth: int,
    *,
    max_llm_calls: Optional[int] = None,
    failing_call: Optional[int] = None,
    allow_partial: bool = True,
) -> tuple[TreeExpansionResult, MagicMock]:
    """Arbre à 2 réponses par nœud, la première à test : vrai service, modèle factice."""
    unity_orchestrator = MagicMock()
    unity_orchestrator.generate = AsyncMock(
        return_value=GenerateUnityDialogueResponse(
            json_content=json.dumps(
                [
                    {
                        "id": "START",
                        "speaker": "PNJ",
                        "line": "Bonjour",
                        "choices": [
                            {"text": "Tenter", "test": "Raison+Diplomatie:8", "targetNode": "END"},
                            {"text": "Partir", "targetNode": "END"},
                        ],
                    }
                ]
            ),
            title="Test",
            raw_prompt="prompt",
            prompt_hash="hash",
            estimated_tokens=100,
        )
    )
    unity_orchestrator.dialogue_service.context_builder.get_characters_names.return_value = ["Uresaïr"]

    client = MagicMock()

    async def write_node(*_args: Any, **_kwargs: Any) -> List[UnityDialogueGenerationResponse]:
        if client.generate_variants.await_count == failing_call:
            raise ValueError("Réponse du modèle tronquée.")
        return [
            UnityDialogueGenerationResponse(
                title="Suite",
                node=UnityDialogueNodeContent(
                    speaker="PNJ",
                    line="« Soit. »",
                    choices=[
                        UnityDialogueChoiceContent(text="Tenter", test="Raison+Diplomatie:8"),
                        UnityDialogueChoiceContent(text="Partir"),
                    ],
                ),
            )
        ]

    client.generate_variants = AsyncMock(side_effect=write_node)
    result = await DialogueTreeExpansionService().expand(
        unity_orchestrator=unity_orchestrator,
        llm_client=client,
        user_instructions="Scène de test",
        context_selections=ContextSelection(characters_full=["Uresaïr"]),
        max_depth=max_depth,
        max_choices=2,
        llm_model_identifier="gpt-6-luna",
        max_llm_calls=max_llm_calls,
        allow_partial=allow_partial,
    )
    return result, client


def _unreachable(document: dict[str, Any]) -> set[str]:
    """Nœuds qu'aucun chemin ne relie à ``START``."""
    nodes = {node["id"]: node for node in document["nodes"]}
    seen: set[str] = set()
    stack = ["START"]
    while stack:
        node_id = stack.pop()
        if node_id in seen or node_id not in nodes:
            continue
        seen.add(node_id)
        for choice in nodes[node_id].get("choices") or []:
            stack.extend(choice[f] for f in ("targetNode", *OUTCOME_FIELDS) if choice.get(f))
    return set(nodes) - seen


@pytest.mark.asyncio
@pytest.mark.parametrize(("max_depth", "llm_calls"), [(1, 6), (2, 11), (3, 16)])
async def test_expand_keeps_test_outcomes_as_linked_leaves(max_depth: int, llm_calls: int) -> None:
    """Les 4 issues d'un test sont reliées et ne se développent pas : pas d'arbre qui explose."""
    result, client = await _expand_with_tests(max_depth)

    assert client.generate_variants.await_count + 1 == llm_calls
    assert result.llm_calls == llm_calls
    assert result.node_count == llm_calls
    assert _unreachable(result.document) == set()
    start = next(node for node in result.document["nodes"] if node["id"] == "START")
    outcomes = Counter(start["choices"][0][field] for field in OUTCOME_FIELDS)
    assert len(outcomes) == 4
    assert result.expansion_status == "complete"
    assert validate_unity_export_document(result.document).is_valid
    assert UnityJsonRenderer().validate_nodes(result.document["nodes"]) == (True, [])


@pytest.mark.asyncio
async def test_expand_stops_at_the_call_ceiling() -> None:
    """Un parent qui ferait dépasser le plafond n'est pas développé ; le statut le dit."""
    result, client = await _expand_with_tests(3, max_llm_calls=12)

    assert client.generate_variants.await_count + 1 == 11
    assert result.llm_calls == 11
    assert _unreachable(result.document) == set()
    assert result.expansion_status == "partial"
    assert result.failed_parents == []


@pytest.mark.asyncio
async def test_expand_reports_an_unwritten_outcome_and_keeps_the_others() -> None:
    """Une issue en échec : les trois autres restent dans l'arbre, et le statut le dit."""
    result, _client = await _expand_with_tests(1, failing_call=1)

    assert result.expansion_status == "partial"
    assert result.failed_parents == ["START"]
    assert "Réponse du modèle tronquée." in result.failed_parent_details[0].error
    start = next(node for node in result.document["nodes"] if node["id"] == "START")
    assert sum(1 for field in OUTCOME_FIELDS if start["choices"][0].get(field)) == 3
    assert _unreachable(result.document) == set()


@pytest.mark.asyncio
async def test_expand_without_partial_refuses_a_missing_outcome() -> None:
    """Sans ``allow_partial``, un arbre incomplet n'est pas rendu comme complet."""
    with pytest.raises(TreeExpansionError, match="Réponse du modèle tronquée"):
        await _expand_with_tests(1, failing_call=1, allow_partial=False)
