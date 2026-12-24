"""Tour d'appels d'outils des clients LLM, avec de vrais objets du SDK OpenAI."""
from __future__ import annotations

import asyncio
import json
import threading
from contextlib import nullcontext
from pathlib import Path
from typing import Any, Dict, List, Optional
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from openai.types.responses import (
    Response, ResponseFunctionToolCall, ResponseOutputMessage, ResponseOutputText, ResponseReasoningItem, ResponseUsage,
)
from openai.types.responses.response_usage import InputTokensDetails, OutputTokensDetails

from core.llm.fallback_client import FallbackLLMClient
from core.llm.llm_client import DummyLLMClient, ILLMClient
from core.llm.openai.client import OpenAIClient
from core.llm.tool_calling import ToolCall, ToolCallingUnsupportedError, ToolTurn, ToolTurnError, ToolTurnUsage
from models.llm_usage import SELECT_CONTEXT_ENDPOINT
from services.llm_usage_service import LLMUsageService
from services.repositories.llm_usage_repository import FileLLMUsageRepository

TOOLS = [{"type": "function", "name": "count", "parameters": {"type": "object", "properties": {}}, "strict": True}]


def response(output: Optional[List[Any]] = None, status: str = "completed", **extra: Any) -> Response:
    """Réponse de l'API : raisonnement, deux appels parallèles, un texte."""
    items = output if output is not None else [
        ResponseReasoningItem(id="rs_1", type="reasoning", summary=[], encrypted_content="chiffré"),
        ResponseFunctionToolCall(type="function_call", id="fc_1", call_id="c1", name="count", arguments="{}"),
        ResponseFunctionToolCall(type="function_call", id="fc_2", call_id="c2", name="count", arguments='{"a":1}'),
        ResponseOutputMessage(
            id="msg_1", type="message", role="assistant", status="completed",
            content=[ResponseOutputText(type="output_text", text="Je cherche.", annotations=[])],
        ),
    ]
    return Response(
        id="resp_1", created_at=0.0, model="gpt-6-luna", object="response", parallel_tool_calls=True,
        tool_choice="required", tools=[], output=items, status=status,
        usage=ResponseUsage(
            input_tokens=1000, output_tokens=50, total_tokens=1050,
            input_tokens_details=InputTokensDetails.model_validate({"cached_tokens": 400, "cache_write_tokens": 0}),
            output_tokens_details=OutputTokensDetails(reasoning_tokens=20),
        ),
        **extra,
    )


@pytest.fixture
def usage(tmp_path: Path) -> LLMUsageService:
    """Suivi d'usage sur disque temporaire."""
    return LLMUsageService(repository=FileLLMUsageRepository(storage_dir=str(tmp_path / "usage")))


@pytest.fixture
def client(usage: LLMUsageService) -> OpenAIClient:
    """Client OpenAI du modèle économique, sans réseau."""
    return OpenAIClient(
        api_key="sk-test-not-used", config={"default_model": "gpt-6-luna", "max_tokens": 32000},
        usage_service=usage, request_id="req-1", endpoint=SELECT_CONTEXT_ENDPOINT,
    )


async def run(target: ILLMClient, **overrides: Any) -> ToolTurn:
    """Un tour standard."""
    request: Dict[str, Any] = {
        "instructions": "Cherche.", "input_items": [{"role": "user", "content": "Une scène"}], "tools": TOOLS,
        "tool_choice": "required", "max_output_tokens": 2000, "reasoning_effort": "low", **overrides,
    }
    return await target.run_tool_turn(**request)


async def test_turn_returns_parallel_calls_and_replayable_items(client: OpenAIClient) -> None:
    """Tous les items reviennent, dans l'ordre, sans champ vide ; appels, texte et usage à part."""
    with patch.object(client.client.responses, "create", AsyncMock(return_value=response())) as create:
        turn = await run(client)

    assert turn.tool_calls == [ToolCall("c1", "count", "{}"), ToolCall("c2", "count", '{"a":1}')]
    assert [item["type"] for item in turn.output_items] == ["reasoning", "function_call", "function_call", "message"]
    assert turn.output_items[0]["encrypted_content"] == "chiffré"
    assert turn.output_items[1] == {
        "type": "function_call", "id": "fc_1", "call_id": "c1", "name": "count", "arguments": "{}",
    }
    assert turn.text == "Je cherche."
    assert turn.usage == ToolTurnUsage(1000, 50, 1050)
    params = create.call_args.kwargs
    assert params["model"] == "gpt-6-luna" and params["parallel_tool_calls"] is True
    assert params["reasoning"]["effort"] == "low" and params["max_output_tokens"] == 2000
    assert "temperature" not in params and "top_p" not in params


async def test_turn_is_recorded_out_of_node_generation(client: OpenAIClient, usage: LLMUsageService) -> None:
    """Un record par tour sous l'étiquette de la sélection, sans raisonnement chiffré ni compte de nœud."""
    with patch.object(client.client.responses, "create", AsyncMock(return_value=response())):
        await run(client)
        await run(client)

    records = usage.repository.get_all()
    assert len(records) == 2
    record = records[0]
    assert record.endpoint == "context/select-context" and record.success is True
    assert (record.prompt_tokens, record.completion_tokens, record.cached_tokens) == (1000, 50, 400)
    assert record.estimated_cost > 0 and client.last_call_cost == pytest.approx(record.estimated_cost)
    assert "chiffré" not in (record.response or "")


@pytest.mark.parametrize(("served", "factor"), [("fast", 2.0), ("default", 1.0)])
async def test_fast_turn_is_priced_at_the_tier_actually_served(
    client: OpenAIClient, usage: LLMUsageService, served: str, factor: float
) -> None:
    """Fast mode : prix double, sauf si le fournisseur a servi l'appel en standard."""
    answer = response()
    with patch.object(client.client.responses, "create", AsyncMock(return_value=answer)) as create:
        await run(client)
        assert "service_tier" not in create.call_args.kwargs
        answer.service_tier = served  # type: ignore[assignment]
        await run(client, service_tier="fast")
        assert create.call_args.kwargs["service_tier"] == "fast"

    standard, fast = sorted(usage.repository.get_all(), key=lambda record: record.timestamp)
    assert (standard.service_tier, fast.service_tier) == (None, served)
    assert fast.estimated_cost == pytest.approx(factor * standard.estimated_cost)
    assert client.last_call_cost == pytest.approx(fast.estimated_cost)


async def test_api_error_is_raised_and_recorded(client: OpenAIClient, usage: LLMUsageService) -> None:
    """Contrairement à ``generate_variants``, l'erreur remonte ; l'échec est enregistré."""
    with patch.object(client, "_make_api_call_with_protection", AsyncMock(side_effect=RuntimeError("panne"))):
        with pytest.raises(RuntimeError, match="panne"):
            await run(client)

    records = usage.repository.get_all()
    assert [(r.success, r.error_message) for r in records] == [(False, "panne")]


async def test_turn_is_recorded_off_the_loop(client: OpenAIClient, usage: LLMUsageService) -> None:
    """L'inscription d'un tour, historique compris, ne fige pas la boucle."""
    threads: List[int] = []
    save = usage.repository.save

    def recording(record: Any) -> None:
        threads.append(threading.get_ident())
        save(record)

    with (
        patch.object(usage.repository, "save", recording),
        patch.object(client.client.responses, "create", AsyncMock(return_value=response())),
    ):
        await run(client)

    assert len(threads) == 1 and threads != [threading.get_ident()]
    assert client.last_usage_prompt_tokens == 1000


@pytest.mark.parametrize("status", ["completed", "failed"])
async def test_caller_knows_the_answer_is_there_before_it_is_recorded(
    client: OpenAIClient, usage: LLMUsageService, status: str
) -> None:
    """``on_received`` précède l'inscription, réponse en échec comprise : elle est facturée aussi."""
    steps: List[str] = []
    save = usage.repository.save

    def recording(record: Any) -> None:
        steps.append("inscrit")
        save(record)

    with (
        patch.object(usage.repository, "save", recording),
        patch.object(client.client.responses, "create", AsyncMock(return_value=response(status=status))),
        nullcontext() if status == "completed" else pytest.raises(ToolTurnError),
    ):
        await run(client, on_received=lambda: steps.append("reçu"))

    assert steps == ["reçu", "inscrit"]


async def test_cancelled_turn_is_recorded_with_its_estimated_input(
    client: OpenAIClient, usage: LLMUsageService
) -> None:
    """Tour annulé en vol : entrée estimée, comptée au budget, et l'annulation remonte."""
    with patch.object(client, "_make_api_call_with_protection", AsyncMock(side_effect=asyncio.CancelledError())):
        with pytest.raises(asyncio.CancelledError):
            await run(client, input_items=[{"role": "user", "content": "Une scène <|endoftext|> " * 100}])

    [record] = usage.repository.get_all()
    assert record.success is False and "interrompu" in (record.error_message or "")
    assert record.prompt_tokens == record.total_tokens > 300 and record.completion_tokens == 0
    assert record.estimated_cost > 0


async def test_truncated_response_is_an_error_that_keeps_its_usage(
    client: OpenAIClient, usage: LLMUsageService
) -> None:
    """Une réponse coupée ne se rejoue pas, mais elle a été facturée."""
    cut = response(status="incomplete", incomplete_details={"reason": "max_output_tokens"})
    with patch.object(client.client.responses, "create", AsyncMock(return_value=cut)):
        with pytest.raises(ToolTurnError, match="max_output_tokens") as error:
            await run(client)

    assert error.value.usage == ToolTurnUsage(1000, 50, 1050)
    assert error.value.output_limit_reached is True
    assert usage.repository.get_all()[0].total_tokens == 1050


async def test_response_cut_for_another_reason_is_not_an_output_limit(client: OpenAIClient) -> None:
    """Filtre de contenu : réponse incomplète, mais pas par ``max_output_tokens``."""
    cut = response(status="incomplete", incomplete_details={"reason": "content_filter"})
    with patch.object(client.client.responses, "create", AsyncMock(return_value=cut)):
        with pytest.raises(ToolTurnError) as error:
            await run(client)

    assert error.value.output_limit_reached is False


async def test_clients_without_tools_say_so() -> None:
    """Client factice : exception dédiée, pas une fausse réponse."""
    with pytest.raises(ToolCallingUnsupportedError, match="DummyLLMClient"):
        await run(DummyLLMClient())


async def test_fallback_client_uses_the_first_client_only() -> None:
    """Aucun changement de modèle en cours de boucle : l'erreur du premier client remonte."""
    first, second = MagicMock(spec=ILLMClient), MagicMock(spec=ILLMClient)
    first.run_tool_turn = AsyncMock(side_effect=[ToolTurn(text="ok"), RuntimeError("panne")])
    second.run_tool_turn = AsyncMock()
    clients = {"gpt-6-luna": first, "gpt-6.2-sol": second}
    chain = FallbackLLMClient(
        model_ids=list(clients), create_client_fn=lambda model_id, **_: clients[model_id],
        create_client_kwargs={"config": {}, "available_models": []}, usage_service=MagicMock(),
    )

    assert (await run(chain)).text == "ok"
    with pytest.raises(RuntimeError, match="panne"):
        await run(chain)
    assert json.dumps(first.run_tool_turn.call_args.kwargs["tools"]) == json.dumps(TOOLS)
    second.run_tool_turn.assert_not_called()
