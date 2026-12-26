"""Base des fournisseurs « chat à outils » (Mistral, OpenRouter) : une demande, un outil imposé, une réponse d'un bloc.

Messages, schéma d'outil, relances, usage et erreurs sont ici, une seule fois. Un fournisseur n'apporte que
son SDK, son appel et ce qui, dans sa réponse, s'écarte de la forme commune. OpenAI reste à part : il parle
la Responses API et diffuse ses réponses.
"""
from __future__ import annotations

import asyncio
import json
import logging
import time
from abc import abstractmethod
from dataclasses import replace
from functools import partial
from typing import Any, ClassVar, Dict, List, Optional, Type

from pydantic import BaseModel

from core.llm.answers import (
    Answer,
    CallUsage,
    UnusableAnswer,
    UnusableReason,
    has_usable_answer,
    read_structured_answer,
)
from core.llm.errors import LLMProviderError
from core.llm.llm_client import ILLMClient
from core.llm.provider_call import call_provider
from core.llm.tracking_format import STRUCTURED_OUTPUT_INSTRUCTION_SUFFIX, STRUCTURED_TOOL_NAME
from core.llm.usage_recording import (
    cancellation_reason,
    cancelled_in_flight,
    claim_cancelled_call,
    record_off_loop,
)
from services.context_truncator import count_literal_tokens

logger = logging.getLogger(__name__)

DEFAULT_SYSTEM_PROMPT = "Tu es un assistant expert en écriture de dialogues pour jeux de rôle (RPG)."

# Fins qui laissent une réponse inachevée ; ``model_length`` : contexte du modèle plein (Mistral).
_UNFINISHED = {
    "length": UnusableReason.OUTPUT_LIMIT,
    "model_length": UnusableReason.OUTPUT_LIMIT,
    "content_filter": UnusableReason.INTERRUPTED,
    "error": UnusableReason.INTERRUPTED,
}


class ChatToolsClient(ILLMClient):
    """Client d'un fournisseur « chat à outils » ; voir ``_complete`` pour ce qu'une sous-classe apporte."""

    default_model: ClassVar[str]
    tool_choice: ClassVar[Any]
    """Façon du fournisseur d'imposer l'outil de la réponse structurée."""

    def __init__(
        self,
        sdk_client: Any,
        config: Optional[Dict[str, Any]] = None,
        usage_service: Optional[Any] = None,
        request_id: Optional[str] = None,
        endpoint: Optional[str] = None,
    ) -> None:
        """Garde le SDK et les réglages du modèle.

        Args:
            sdk_client: Client du SDK, sans relance propre : ``call_provider`` est la seule couche.
            config: Réglages du modèle (``default_model``, ``temperature``, ``max_tokens``…).
            usage_service: Suivi d'usage (coût, budget, provenance).
            request_id: Requête, pour le suivi.
            endpoint: Libellé d'usage.
        """
        settings = config or {}
        self.client = sdk_client
        self.model_name = settings.get("default_model", self.default_model)
        self.temperature = settings.get("temperature", 0.7)
        self.max_tokens: int = settings.get("max_tokens", 32000)
        self.system_prompt_template: str = settings.get("system_prompt_template", DEFAULT_SYSTEM_PROMPT)
        self.usage_service = usage_service
        self.request_id = request_id or "unknown"
        self.endpoint = endpoint or "unknown"
        logger.info("%s initialisé, modèle %s", type(self).__name__, self.model_name)

    # -- ce qu'un fournisseur apporte --------------------------------------

    @abstractmethod
    async def _complete(self, params: Dict[str, Any]) -> Any:
        """Fait un appel, sans relance ni suivi.

        Args:
            params: ``model``, ``messages``, ``temperature``, ``max_tokens``, et ``tools`` avec
                ``tool_choice`` pour une réponse structurée.
        """

    def _text_of(self, message: Any) -> str:
        """Texte libre d'un message, vide s'il n'en a pas."""
        return (message.content or "").strip()

    # -- demande -----------------------------------------------------------

    async def generate_variants(
        self,
        prompt: str,
        k: int = 1,
        response_model: Optional[Type[BaseModel]] = None,
        previous_dialogue_context: Optional[List[Dict[str, Any]]] = None,
        user_system_prompt_override: Optional[str] = None,
    ) -> List[Answer]:
        """Demande ``k`` variantes, l'une après l'autre (contrat : ``ILLMClient.generate_variants``)."""
        instructions = user_system_prompt_override or self.system_prompt_template
        if response_model:
            instructions += STRUCTURED_OUTPUT_INSTRUCTION_SUFFIX
        params: Dict[str, Any] = {
            "model": self.model_name,
            "messages": [
                {"role": "system", "content": instructions},
                *(previous_dialogue_context or []),
                {"role": "user", "content": prompt},
            ],
            "temperature": self.temperature,
            "max_tokens": self.max_tokens,
        }
        if response_model:
            params["tools"] = [_tool_definition(response_model)]
            params["tool_choice"] = self.tool_choice

        answers: List[Answer] = []
        for rank in range(1, k + 1):
            try:
                answers.append(await self._ask(params, response_model, k))
            except LLMProviderError as exc:
                if not has_usable_answer(answers):
                    raise
                logger.warning("Variantes %d à %d non rendues, les précédentes sont gardées : %s", rank, k, exc)
                break
        return answers

    async def _ask(
        self, params: Dict[str, Any], response_model: Optional[Type[BaseModel]], k: int
    ) -> Answer:
        """Un appel et son inscription à l'usage, quelle que soit son issue.

        Raises:
            LLMProviderError: Le fournisseur n'a pas rendu de réponse.
        """
        sent = json.dumps(params["messages"], ensure_ascii=False)
        started = time.monotonic()
        usage = CallUsage()
        received: Optional[str] = None
        failure: Optional[str] = None
        by_author = False
        try:
            response = await call_provider(self.model_name, lambda: self._complete(params))
            received = response.model_dump_json()
            usage = _usage_of(response)
            answer = self._read(response, response_model)
            if isinstance(answer, UnusableAnswer):
                answer = replace(answer, usage=usage)
                failure = str(answer)
                logger.warning(
                    "Réponse inutilisable du modèle %s (%d tokens), %s", self.model_name, usage.total_tokens, answer
                )
            return answer
        except asyncio.CancelledError as exc:
            failure, by_author = cancellation_reason()
            if cancelled_in_flight(exc):
                usage = _estimated_input(sent)
            claim_cancelled_call()
            raise
        except LLMProviderError as exc:
            failure = exc.provider_detail
            if exc.timed_out:
                usage = _estimated_input(sent)
                exc.recorded = True
            raise
        except Exception as exc:
            failure = str(exc)
            raise
        finally:
            await self._record(
                usage,
                duration_ms=int((time.monotonic() - started) * 1000),
                k=k,
                failure=failure,
                interrupted=by_author,
                prompt=sent,
                response=received,
            )

    def _read(
        self, response: Any, response_model: Optional[Type[BaseModel]]
    ) -> Answer:
        """Lit la réponse : texte libre sans ``response_model``, sinon les arguments de l'outil imposé."""
        choice = response.choices[0] if response.choices else None
        if choice is None:
            return UnusableAnswer(UnusableReason.EMPTY, "Aucun choix dans la réponse")
        if choice.finish_reason in _UNFINISHED:
            return UnusableAnswer(_UNFINISHED[choice.finish_reason], f"Réponse coupée ({choice.finish_reason})")
        if response_model and choice.message.tool_calls:
            function = choice.message.tool_calls[0].function
            if function.name == STRUCTURED_TOOL_NAME:
                return read_structured_answer(function.arguments, response_model)
            return UnusableAnswer(UnusableReason.UNSTRUCTURED, f"Outil inattendu : {function.name}")
        text = self._text_of(choice.message)
        if not text:
            return UnusableAnswer(UnusableReason.EMPTY, "Ni texte ni appel d'outil")
        if response_model:
            return UnusableAnswer(UnusableReason.UNSTRUCTURED, f"Texte à la place de l'outil : {text[:500]}")
        return text

    async def _record(
        self,
        usage: CallUsage,
        *,
        duration_ms: int,
        k: int,
        failure: Optional[str],
        interrupted: bool,
        prompt: str,
        response: Optional[str],
    ) -> None:
        """Inscrit l'appel ; un suivi en échec ne perd pas la réponse, déjà payée."""
        self.last_usage_prompt_tokens = usage.prompt_tokens
        self.last_usage_completion_tokens = usage.completion_tokens
        self.last_call_cost = 0.0
        if self.usage_service is None:
            return
        try:
            self.last_call_cost = self.usage_service.pricing_service.calculate_cost(
                model_name=self.model_name,
                prompt_tokens=usage.prompt_tokens,
                completion_tokens=usage.completion_tokens,
            )
            await record_off_loop(
                partial(
                    self.usage_service.track_usage,
                    request_id=self.request_id,
                    model_name=self.model_name,
                    prompt_tokens=usage.prompt_tokens,
                    completion_tokens=usage.completion_tokens,
                    total_tokens=usage.total_tokens,
                    duration_ms=duration_ms,
                    success=failure is None,
                    endpoint=self.endpoint,
                    k_variants=k,
                    error_message=failure,
                    interrupted=interrupted,
                    prompt=prompt,
                    response=response,
                )
            )
        except Exception:
            logger.exception("Appel %s non inscrit à l'usage", self.model_name)


def _tool_definition(response_model: Type[BaseModel]) -> Dict[str, Any]:
    """Outil dont les arguments suivent le schéma de ``response_model``."""
    schema = response_model.model_json_schema()
    parameters: Dict[str, Any] = {
        "type": "object",
        "properties": schema.get("properties", {}),
        "required": schema.get("required", []),
    }
    if "$defs" in schema:
        parameters["$defs"] = schema["$defs"]
    return {
        "type": "function",
        "function": {
            "name": STRUCTURED_TOOL_NAME,
            "description": "Génère une interaction de dialogue structurée.",
            "parameters": parameters,
        },
    }


def _usage_of(response: Any) -> CallUsage:
    """Tokens annoncés par la réponse, zéro sans son champ ``usage``."""
    usage = response.usage
    if not usage:
        return CallUsage()
    return CallUsage(
        prompt_tokens=int(usage.prompt_tokens or 0),
        completion_tokens=int(usage.completion_tokens or 0),
        total_tokens=int(usage.total_tokens or 0),
    )


def _estimated_input(sent: str) -> CallUsage:
    """Entrée d'un appel parti et resté sans réponse : facturée, sa sortie reste inconnue."""
    tokens = count_literal_tokens(sent)
    return CallUsage(prompt_tokens=tokens, total_tokens=tokens)
