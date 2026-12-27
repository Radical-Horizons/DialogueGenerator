"""Base commune des clients « chat à outils », jouée par Mistral et par OpenRouter avec les objets de leur SDK."""

from __future__ import annotations

import json
from typing import Any, Dict, List, Optional
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from mistralai.models import ChatCompletionResponse, SDKError
from openai import APIStatusError
from openai.types.chat import ChatCompletion
from pydantic import BaseModel

from api.routers.graph_router_helpers import apply_reasoning_effort
from core.llm.answers import CallUsage, UnusableAnswer, UnusableReason
from core.llm.chat_tools_client import ChatToolsClient
from core.llm.errors import LLMProviderError
from core.llm.mistral_client import MistralClient
from core.llm.openrouter_client import OpenRouterClient
from models.dialogue_structure.unity_dialogue_node import UnityDialogueGenerationResponse

USAGE = {"prompt_tokens": 100, "completion_tokens": 20, "total_tokens": 120}


class Line(BaseModel):
    """Schéma demandé au modèle."""

    title: str
    content: str


class Provider:
    """Un client de la base et le faux SDK qui lui répond, dans la forme du vrai."""

    def __init__(self, kind: str) -> None:
        """Crée le client ``mistral`` ou ``openrouter``, suivi d'usage factice compris."""
        self.kind = kind
        self.usage = MagicMock()
        self.usage.pricing_service.calculate_cost.return_value = 0.5
        self.client: ChatToolsClient = (
            MistralClient(api_key="test", usage_service=self.usage)
            if kind == "mistral"
            else OpenRouterClient(api_key="test", usage_service=self.usage)
        )
        self.call = AsyncMock()
        sdk = MagicMock()
        sdk.chat.complete_async = self.call
        sdk.chat.completions.create = self.call
        self.client.client = sdk

    def replies(self, *outcomes: Any) -> None:
        """Prépare les réponses (ou les erreurs) des prochains appels."""
        self.call.side_effect = list(outcomes)

    def answer(
        self,
        content: Any = None,
        *,
        arguments: Any = None,
        tool: str = "generate_interaction",
        finish_reason: str = "stop",
    ) -> Any:
        """Réponse du SDK : un texte, ou un appel d'outil."""
        message: Dict[str, Any] = {"role": "assistant", "content": content}
        if arguments is not None:
            message["tool_calls"] = [
                {"id": "call_1", "type": "function", "function": {"name": tool, "arguments": arguments}}
            ]
        body = {
            "id": "cmpl",
            "object": "chat.completion",
            "created": 0,
            "model": "m",
            "usage": USAGE,
            "choices": [{"index": 0, "message": message, "finish_reason": "stop"}],
        }
        sdk_type = ChatCompletionResponse if self.kind == "mistral" else ChatCompletion
        response = sdk_type.model_validate(body)
        # Posée après : les SDK ne valident pas les réponses, et leurs types n'ont pas toutes les fins d'OpenRouter.
        response.choices[0].finish_reason = finish_reason
        return response

    def refusal(self, status: int) -> Exception:
        """Erreur du SDK pour ce statut."""
        reply = httpx.Response(status, request=httpx.Request("POST", "https://fournisseur.test"))
        if self.kind == "mistral":
            return SDKError("refus", reply)
        return APIStatusError("refus", response=reply, body=None)

    @property
    def rows(self) -> List[Dict[str, Any]]:
        """Lignes d'usage inscrites."""
        return [call.kwargs for call in self.usage.track_usage.call_args_list]


@pytest.fixture(params=["mistral", "openrouter"])
def provider(request: pytest.FixtureRequest) -> Provider:
    """Chaque fournisseur de la base, tour à tour."""
    return Provider(request.param)


async def test_text_answer_carries_the_conversation(provider: Provider) -> None:
    """Texte libre : instructions, messages précédents puis prompt, sans outil ; usage inscrit en succès."""
    provider.client.max_tokens = 900
    provider.replies(provider.answer(" Bonsoir. "))

    answers = await provider.client.generate_variants(
        "Et ensuite ?",
        previous_dialogue_context=[{"role": "assistant", "content": "Avant."}],
        user_system_prompt_override="Consigne",
    )

    assert answers == ["Bonsoir."]
    sent = provider.call.call_args.kwargs
    assert sent["messages"] == [
        {"role": "system", "content": "Consigne"},
        {"role": "assistant", "content": "Avant."},
        {"role": "user", "content": "Et ensuite ?"},
    ]
    assert sent["max_tokens"] == 900
    assert "tools" not in sent
    (row,) = provider.rows
    assert (row["success"], row["total_tokens"], json.loads(row["prompt"])) == (True, 120, sent["messages"])
    assert provider.client.last_call_cost == 0.5
    assert provider.client.last_usage_prompt_tokens == 100


async def test_reasoning_settings_are_accepted_and_not_sent(provider: Provider) -> None:
    """Réglages de raisonnement d'une session : ces modèles n'en ont pas, l'appel part sans eux."""
    apply_reasoning_effort(provider.client, "high")
    provider.client.reasoning_summary = "auto"
    provider.replies(provider.answer("Bonsoir."))

    await provider.client.generate_variants("Écris")

    assert set(provider.call.call_args.kwargs) == {"model", "messages", "temperature", "max_tokens"}


async def test_structured_answer_is_forced_through_the_tool(provider: Provider) -> None:
    """Schéma demandé : l'outil est imposé, ses arguments sont validés."""
    provider.replies(provider.answer(arguments='{"title": "T", "content": "C"}', finish_reason="tool_calls"))

    answers = await provider.client.generate_variants("Écris", response_model=Line)

    assert answers == [Line(title="T", content="C")]
    sent = provider.call.call_args.kwargs
    assert sent["tools"][0]["function"]["parameters"]["required"] == ["title", "content"]
    assert sent["tool_choice"] == provider.client.tool_choice


async def test_consequences_given_as_a_list_are_accepted(provider: Provider) -> None:
    """``node.consequences`` en liste malgré le schéma : réponse gardée, pas refacturée."""
    arguments = '{"title": "T", "node": {"line": "Bonjour.", "consequences": [{"flag": "VU"}]}}'
    provider.replies(provider.answer(arguments=arguments))

    (answer,) = await provider.client.generate_variants("Écris", response_model=UnityDialogueGenerationResponse)

    assert isinstance(answer, UnityDialogueGenerationResponse)
    assert answer.node.consequences.flag == "VU"


@pytest.mark.parametrize(
    ("reply", "model", "reason"),
    [
        ({"arguments": '{"title": "T"}'}, Line, UnusableReason.INVALID),
        ({"arguments": '{"title": "T", "cont'}, Line, UnusableReason.INVALID),
        ({"arguments": "{}", "tool": "autre"}, Line, UnusableReason.UNSTRUCTURED),
        ({"content": "Voici la réplique."}, Line, UnusableReason.UNSTRUCTURED),
        ({"content": ""}, Line, UnusableReason.EMPTY),
        ({"content": None}, None, UnusableReason.EMPTY),
        ({"content": "Début de rép", "finish_reason": "length"}, None, UnusableReason.OUTPUT_LIMIT),
        ({"arguments": '{"title": "T"', "finish_reason": "length"}, Line, UnusableReason.OUTPUT_LIMIT),
        ({"content": "Début de rép", "finish_reason": "content_filter"}, None, UnusableReason.INTERRUPTED),
        ({"content": "Début de rép", "finish_reason": "error"}, None, UnusableReason.INTERRUPTED),
    ],
    ids=[
        "champ absent",
        "JSON coupé",
        "autre outil",
        "texte",
        "vide",
        "vide en texte",
        "texte coupé",
        "outil coupé",
        "filtre de contenu",
        "erreur en cours de réponse",
    ],
)
async def test_unusable_answer_is_returned_with_its_reason_and_billed(
    provider: Provider, reply: Dict[str, Any], model: Optional[type[BaseModel]], reason: UnusableReason
) -> None:
    """Réponse facturée inutilisable : raison et tokens rendus à l'appelant, une ligne d'usage en échec."""
    provider.replies(provider.answer(**reply))

    (answer,) = await provider.client.generate_variants("Écris", response_model=model)

    assert isinstance(answer, UnusableAnswer)
    assert answer.reason is reason
    assert answer.usage == CallUsage(100, 20, 120)
    (row,) = provider.rows
    assert (row["success"], row["total_tokens"]) == (False, 120)
    assert row["error_message"] == str(answer)
    assert provider.client.last_call_cost == 0.5


async def test_unusable_variant_does_not_lose_the_others(provider: Provider) -> None:
    """Une variante inutilisable garde sa place ; les autres, payées, sont rendues."""
    provider.replies(
        provider.answer("Une"), provider.answer("Coup", finish_reason="length"), provider.answer("Trois")
    )

    first, second, third = await provider.client.generate_variants("Écris", k=3)

    assert (first, third) == ("Une", "Trois")
    assert isinstance(second, UnusableAnswer)
    assert [row["success"] for row in provider.rows] == [True, False, True]


async def test_provider_failure_keeps_the_paid_variants(provider: Provider) -> None:
    """Le fournisseur refuse la deuxième variante : la première, payée, est rendue ; le reste n'est pas demandé."""
    provider.replies(provider.answer("Une"), provider.refusal(400))

    assert await provider.client.generate_variants("Écris", k=3) == ["Une"]
    assert provider.call.await_count == 2
    assert [row["success"] for row in provider.rows] == [True, False]


async def test_provider_failure_is_raised_when_nothing_is_usable(provider: Provider) -> None:
    """Rien d'exploitable avant le refus : l'erreur remonte, un modèle de repli peut prendre la suite."""
    provider.replies(provider.answer(""), provider.refusal(400))

    with pytest.raises(LLMProviderError) as caught:
        await provider.client.generate_variants("Écris", k=2)

    assert (caught.value.status, caught.value.retryable) == (400, False)


async def test_recording_failure_does_not_lose_the_answer(provider: Provider) -> None:
    """Suivi d'usage en panne : la réponse, déjà payée, est rendue quand même."""
    provider.usage.track_usage.side_effect = OSError("disque plein")
    provider.replies(provider.answer("Bonsoir."))

    assert await provider.client.generate_variants("Écris") == ["Bonsoir."]


async def test_mistral_text_and_arguments_in_their_other_forms() -> None:
    """Mistral rend parfois un texte en morceaux typés et des arguments déjà décodés."""
    provider = Provider("mistral")
    provider.replies(
        provider.answer([{"type": "text", "text": "Bon"}, {"type": "text", "text": "soir."}]),
        provider.answer(arguments={"title": "T", "content": "C"}),
    )

    assert await provider.client.generate_variants("Écris") == ["Bonsoir."]
    assert await provider.client.generate_variants("Écris", response_model=Line) == [Line(title="T", content="C")]


def test_settings_come_from_the_model_config() -> None:
    """Modèle, température, longueur et instructions : ceux de la configuration, avec leurs défauts."""
    with patch("core.llm.mistral_client.Mistral") as sdk:
        client = MistralClient(
            api_key="test-key", config={"default_model": "mistral-large", "temperature": 0.2, "max_tokens": 16000}
        )

    sdk.assert_called_once_with(api_key="test-key")
    assert (client.model_name, client.temperature, client.max_tokens) == ("mistral-large", 0.2, 16000)
    assert MistralClient(api_key="test-key").model_name == "labs-mistral-small-creative"
    assert OpenRouterClient(api_key="test-key").model_name == "aion-labs/aion-2.0"


@pytest.mark.parametrize(
    ("client_class", "variable"),
    [(MistralClient, "Clé API Mistral non fournie"), (OpenRouterClient, "OPENROUTER_API_KEY")],
)
def test_missing_key_is_refused(
    client_class: type[ChatToolsClient], variable: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Sans clé, l'initialisation le dit."""
    monkeypatch.delenv("MISTRAL_API_KEY", raising=False)
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)

    with pytest.raises(ValueError, match=variable):
        client_class(api_key="")


async def test_real_sdk_clients_can_be_closed() -> None:
    """Fermeture avec les vrais SDK : celui de Mistral n'a pas de ``close``."""
    await MistralClient(api_key="test").close()
    await OpenRouterClient(api_key="test").close()
