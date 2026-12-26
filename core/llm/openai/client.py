"""Client OpenAI refactorisé utilisant Responses API uniquement."""

import asyncio
import inspect
import json
import logging
import os
import time
from dataclasses import replace
from functools import partial
from typing import Any, AsyncGenerator, AsyncIterator, Callable, Coroutine, Dict, List, Optional, Tuple, Type, Union
from pydantic import BaseModel
from openai import AsyncOpenAI

from core.llm.answers import (
    Answer,
    CallUsage,
    UnusableAnswer,
    UnusableReason,
    has_usable_answer,
    read_structured_answer,
)
from core.llm.errors import LLMProviderError, failed_response_error
from core.llm.llm_client import ILLMClient
from core.llm.provider_call import call_deadline, call_provider, read_provider_stream
from core.llm.tracking_format import (
    STRUCTURED_OUTPUT_INSTRUCTION_SUFFIX,
    TRACKED_PROMPT_INPUT_MARKER,
    format_tracked_prompt,
)
from core.llm.usage_recording import (
    cancellation_reason,
    cancelled_in_flight,
    claim_cancelled_call,
    record_off_loop,
)
from core.llm.openai.parameter_builder import OpenAIParameterBuilder
from core.llm.openai.prompt_cache import build_user_message
from core.llm.openai.response_parser import OpenAIResponseParser
from core.llm.openai.reasoning_extractor import OpenAIReasoningExtractor
from core.llm.openai.usage_tracker import OpenAIUsageTracker
from core.llm.openai.stream_parser import OpenAIStreamParser, StreamChunk, StreamEventType
from core.llm.tool_calling import ToolCall, ToolTurn, ToolTurnError
from constants import ModelNames
from services.context_truncator import count_literal_tokens

logger = logging.getLogger(__name__)

_STREAM_ABANDONED_MESSAGE = "Flux quitté par l'appelant avant sa réponse."

# Réexportés ici pour les imports existants ; la source est ``core/llm/tracking_format.py``.
__all__ = [
    "OpenAIClient",
    "STRUCTURED_OUTPUT_INSTRUCTION_SUFFIX",
    "TRACKED_PROMPT_INPUT_MARKER",
]


class OpenAIClient(ILLMClient):
    """Client OpenAI utilisant Responses API uniquement (Chat Completions dépréciée pour GPT-5).
    
    Cette classe orchestre les appels à l'API OpenAI en utilisant des classes dédiées
    pour la construction des paramètres, le parsing des réponses, l'extraction du reasoning,
    et le tracking des métriques.
    """

    def __init__(
        self,
        api_key: Optional[str] = None,
        config: Optional[Dict[str, Any]] = None,
        usage_service: Optional[Any] = None,
        request_id: Optional[str] = None,
        endpoint: Optional[str] = None,
        reasoning_callback: Optional[Callable[[Dict[str, Any]], Coroutine[Any, Any, None]]] = None,
    ):
        """Initialise le client OpenAI.
        
        Args:
            api_key: Clé API OpenAI (ou depuis OPENAI_API_KEY env var).
            config: Configuration du modèle (default_model, temperature, max_tokens, etc.).
            usage_service: Service de tracking d'utilisation (optionnel).
            request_id: ID de requête pour le tracking (optionnel).
            endpoint: Endpoint pour le tracking (optionnel).
            reasoning_callback: Callback pour streaming du reasoning trace (optionnel).
        """
        if api_key is None:
            api_key = os.getenv("OPENAI_API_KEY")
        if not api_key:
            raise ValueError(
                "Clé API OpenAI non fournie ou non trouvée dans les variables d'environnement."
            )
        
        # Relances et délai global : ``call_provider``, seule couche.
        self.client = AsyncOpenAI(api_key=api_key, max_retries=0)
        
        self.llm_config = config if config is not None else {}
        self.model_name = self.llm_config.get("default_model", ModelNames.STANDARD)
        self.temperature = self.llm_config.get("temperature", 0.7)
        # Recommandation OpenAI: 25000 tokens minimum pour reasoning summary
        # Utiliser 32000 par défaut pour avoir une marge de sécurité
        self.max_tokens: int = self.llm_config.get("max_tokens", 32000)
        self.reasoning_effort = self.llm_config.get("reasoning_effort", None)
        self.reasoning_summary = self.llm_config.get("reasoning_summary", None)
        
        self.system_prompt_template: str = self.llm_config.get(
            "system_prompt_template",
            "Tu es un assistant expert en écriture de dialogues pour jeux de rôle (RPG)."
        )
        
        # Service de tracking (optionnel)
        self.usage_service = usage_service
        self.request_id = request_id or "unknown"
        self.endpoint = endpoint or "unknown"
        
        # Callback pour streaming du reasoning trace (optionnel)
        self.reasoning_callback = reasoning_callback
        
        logger.info(
            f"OpenAIClient initialisé avec le modèle: {self.model_name}, "
            f"API Key présente: {'Oui' if api_key else 'Non'}."
        )
        logger.info(f"System prompt template utilisé: '{self.system_prompt_template}'")

    def _build_request(
        self,
        prompt: str,
        response_model: Optional[Type[BaseModel]],
        previous_dialogue_context: Optional[List[Dict[str, Any]]],
        user_system_prompt_override: Optional[str],
        *,
        stream: bool = False,
    ) -> Tuple[Dict[str, Any], str]:
        """Paramètres de l'appel, et le prompt tel que le suivi d'usage le garde."""
        instructions = user_system_prompt_override or self.system_prompt_template
        if response_model:
            instructions += STRUCTURED_OUTPUT_INSTRUCTION_SUFFIX
        previous = previous_dialogue_context or []
        params = OpenAIParameterBuilder.build_responses_params(
            model_name=self.model_name,
            messages=[*previous, build_user_message(prompt, self.model_name)],
            response_model=response_model,
            max_tokens=self.max_tokens,
            temperature=self.temperature,
            reasoning_effort=self.reasoning_effort,
            reasoning_summary=self.reasoning_summary,
            instructions=instructions,
            stream=stream,
        )
        messages = [*previous, {"role": "user", "content": prompt}]
        return params, format_tracked_prompt(instructions, json.dumps(messages, ensure_ascii=False))

    async def generate_variants(
        self,
        prompt: str,
        k: int = 1,
        response_model: Optional[Type[BaseModel]] = None,
        previous_dialogue_context: Optional[List[Dict[str, Any]]] = None,
        user_system_prompt_override: Optional[str] = None,
    ) -> List[Answer]:
        """Demande ``k`` variantes, l'une après l'autre (contrat : ``ILLMClient.generate_variants``)."""
        params, tracked_prompt = self._build_request(
            prompt, response_model, previous_dialogue_context, user_system_prompt_override
        )
        answers: List[Answer] = []
        for rank in range(1, k + 1):
            try:
                answers.append(await self._ask(params, response_model, tracked_prompt, rank, k))
            except LLMProviderError as exc:
                if not has_usable_answer(answers):
                    raise
                logger.warning("Variantes %d à %d non rendues, les précédentes sont gardées : %s", rank, k, exc)
                break
        return answers

    async def _ask(
        self,
        params: Dict[str, Any],
        response_model: Optional[Type[BaseModel]],
        tracked_prompt: str,
        rank: int,
        k: int,
    ) -> Answer:
        """Un appel d'un bloc et son inscription à l'usage, quelle que soit son issue.

        Raises:
            LLMProviderError: Le fournisseur n'a pas rendu de réponse, ou la déclare en échec.
        """
        start_time = time.time()
        response: Optional[Any] = None
        received_text: Optional[str] = None
        failure: Optional[str] = None
        by_author = False
        try:
            response = await self._make_api_call_with_protection(params)
            if response.status == "failed":
                raise failed_response_error(response.error, billed=bool(response.usage))
            self.reasoning_trace = await OpenAIReasoningExtractor.extract_and_notify_reasoning(
                response, rank, self.reasoning_callback, self.model_name
            )
            answer = self._with_usage(OpenAIResponseParser.parse_response(response, response_model), response)
            failure = str(answer) if isinstance(answer, UnusableAnswer) else None
            return answer
        except asyncio.CancelledError as exc:
            failure, by_author = cancellation_reason()
            if cancelled_in_flight(exc):
                received_text = ""
            claim_cancelled_call()
            raise
        except LLMProviderError as exc:
            failure = exc.provider_detail
            if exc.timed_out:
                received_text = ""
                exc.recorded = True
            raise
        except Exception as exc:
            failure = str(exc)
            raise
        finally:
            await record_off_loop(
                partial(
                    self._track_variant,
                    response,
                    received_text=received_text,
                    prompt=tracked_prompt,
                    duration_ms=int((time.time() - start_time) * 1000),
                    failure=failure,
                    interrupted=by_author,
                    k=k,
                )
            )

    def _with_usage(self, answer: Answer, response: Optional[Any]) -> Answer:
        """Donne à une réponse inutilisable les tokens que l'appel a coûtés."""
        if not isinstance(answer, UnusableAnswer):
            return answer
        usage = OpenAIUsageTracker.extract_usage_metrics(response)
        answer = replace(
            answer,
            usage=CallUsage(usage["prompt_tokens"], usage["completion_tokens"], usage["total_tokens"]),
        )
        logger.warning(
            "Réponse inutilisable du modèle %s (%d tokens), %s", self.model_name, answer.usage.total_tokens, answer
        )
        return answer

    def _track_variant(
        self,
        response: Optional[Any],
        *,
        received_text: Optional[str] = None,
        prompt: str,
        duration_ms: int,
        failure: Optional[str],
        interrupted: bool,
        k: int,
    ) -> None:
        """Inscrit une variante à l'usage, aux tokens de sa réponse (0 sans réponse).

        Args:
            response: Réponse de l'API, ``None`` si l'appel n'en a pas rendu.
            received_text: Texte reçu (vide si aucun) d'un appel parti mais resté sans réponse
                finale : l'entrée et ce texte sont comptés par estimation.
            prompt: Prompt envoyé, instructions système comprises.
            duration_ms: Durée de l'appel.
            failure: Raison de l'échec, détail du fournisseur compris ; ``None`` = réponse exploitable.
            interrupted: L'auteur a demandé l'arrêt.
            k: Nombre de variantes de la demande.
        """
        if not self.usage_service:
            return
        try:
            usage = OpenAIUsageTracker.extract_usage_metrics(response)
            if received_text is not None:
                usage["prompt_tokens"] = count_literal_tokens(prompt)
                usage["completion_tokens"] = count_literal_tokens(received_text)
                usage["total_tokens"] = usage["prompt_tokens"] + usage["completion_tokens"]
            raw_response = received_text or None
            if response is not None:
                raw_response = (
                    response.model_dump_json() if hasattr(response, "model_dump_json") else str(response)
                )
            self.usage_service.track_usage(
                request_id=self.request_id,
                model_name=self.model_name,
                duration_ms=duration_ms,
                success=failure is None,
                endpoint=self.endpoint,
                k_variants=k,
                error_message=failure,
                interrupted=interrupted,
                prompt=prompt,
                response=raw_response,
                **usage,
            )
            self.last_usage_prompt_tokens = usage["prompt_tokens"]
            self.last_usage_completion_tokens = usage["completion_tokens"]
            self.last_call_cost = self.usage_service.pricing_service.calculate_cost(
                model_name=self.model_name,
                prompt_tokens=usage["prompt_tokens"],
                completion_tokens=usage["completion_tokens"],
                cached_tokens=usage["cached_tokens"],
                cache_write_tokens=usage["cache_write_tokens"],
            )
        except Exception as tracking_error:
            logger.error(
                f"Erreur lors du tracking de l'usage LLM: {tracking_error}",
                exc_info=True
            )

    async def generate_variants_streaming(
        self,
        prompt: str,
        k: int = 1,
        response_model: Optional[Type[BaseModel]] = None,
        previous_dialogue_context: Optional[List[Dict[str, Any]]] = None,
        user_system_prompt_override: Optional[str] = None,
        chunk_callback: Optional[Callable[[StreamChunk], Coroutine[Any, Any, None]]] = None,
    ) -> AsyncIterator[Union[StreamChunk, Answer]]:
        """Demande ``k`` variantes et rend leurs morceaux à mesure qu'ils arrivent.

        Args:
            prompt: Prompt envoyé au modèle.
            k: Nombre de variantes.
            response_model: Schéma demandé, ``None`` pour un texte libre.
            previous_dialogue_context: Messages précédents de la conversation.
            user_system_prompt_override: Remplace les instructions système du client.
            chunk_callback: Appelé pour chaque morceau (déprécié : lire les morceaux rendus).

        Yields:
            Les ``StreamChunk`` d'une variante, puis sa réponse (inutilisable, elle est déjà inscrite à l'usage).

        Raises:
            LLMProviderError: Le fournisseur n'a pas répondu, ou déclare sa réponse en échec
                (``response.failed`` n'est jamais rendu comme un morceau).
        """
        params, tracked_prompt = self._build_request(
            prompt, response_model, previous_dialogue_context, user_system_prompt_override, stream=True
        )
        for rank in range(1, k + 1):
            start_time = time.time()
            failure: Optional[str] = _STREAM_ABANDONED_MESSAGE
            by_author = False
            emitted = False
            received_text: Optional[str] = None
            # Réponse finale, terminée ou non : c'est elle qui porte l'usage facturé.
            final_response: Optional[Any] = None
            cut_off: Optional[UnusableAnswer] = None
            arguments: Optional[str] = None
            stream: Optional[Any] = None
            chunks: Optional[AsyncGenerator[StreamChunk, None]] = None
            stream_parser = OpenAIStreamParser(reasoning_callback=self.reasoning_callback)

            try:
                deadline = call_deadline()
                stream = await self._make_api_call_streaming(params, deadline)
                chunks = stream_parser.parse_stream(
                    read_provider_stream(self.model_name, stream, deadline=deadline)
                )
                async for chunk in chunks:
                    # Avant le ``yield`` : l'appelant peut s'arrêter sur ce morceau.
                    if chunk.event_type == StreamEventType.RESPONSE_COMPLETED.value:
                        final_response = chunk.data.get("response")
                    elif chunk.event_type == StreamEventType.RESPONSE_INCOMPLETE.value:
                        final_response = _billed(chunk.data.get("response"))
                        cut_off = OpenAIResponseParser.cut_off_answer(chunk.data.get("response"))
                        failure = str(cut_off)
                    elif chunk.event_type == StreamEventType.RESPONSE_FAILED.value:
                        final_response = _billed(chunk.data.get("response"))
                        raise failed_response_error(chunk.data.get("error"), billed=final_response is not None)
                    elif chunk.event_type == StreamEventType.FUNCTION_CALL_ARGUMENTS_DONE.value:
                        arguments = chunk.data.get("arguments")

                    emitted = True
                    yield chunk

                    if chunk_callback:
                        try:
                            await chunk_callback(chunk)
                        except Exception as e:
                            logger.warning(f"Erreur dans chunk_callback: {e}")

                answer: Answer
                if cut_off is not None:
                    answer = cut_off
                elif final_response is None:
                    answer = UnusableAnswer(UnusableReason.EMPTY, "Flux terminé sans réponse finale")
                else:
                    self.reasoning_trace = await OpenAIReasoningExtractor.extract_and_notify_reasoning(
                        final_response, rank, self.reasoning_callback, self.model_name
                    )
                    if arguments and response_model:
                        answer = read_structured_answer(arguments, response_model)
                    else:
                        answer = OpenAIResponseParser.parse_response(final_response, response_model)
                if final_response is None:
                    received_text = stream_parser.received_text
                answer = self._with_usage(answer, final_response)
                failure = str(answer) if isinstance(answer, UnusableAnswer) else None
                yield answer
            except asyncio.CancelledError:
                failure, by_author = cancellation_reason()
                raise
            except LLMProviderError as e:
                failure = e.provider_detail
                # Sans réponse finale, personne d'autre ne compte ce que le modèle a déjà facturé :
                # tous les appelants n'ont pas de puits de diffusion.
                if final_response is None and (e.timed_out or emitted):
                    received_text = stream_parser.received_text
                    e.recorded = True
                raise
            except Exception as e:
                failure = str(e)
                raise
            finally:
                # Sortie anticipée de l'appelant : fermer ici le parseur et la connexion
                # HTTP du SDK, pas à la collecte du générateur dans une autre tâche.
                await _close_stream(chunks, stream)
                # Flux quitté par l'appelant avant la réponse finale : c'est lui qui estime
                # l'usage de ce qu'il a reçu (``record_interrupted_usage``).
                if final_response is not None or received_text is not None:
                    await record_off_loop(
                        partial(
                            self._track_variant,
                            final_response,
                            received_text=received_text,
                            prompt=tracked_prompt,
                            duration_ms=int((time.time() - start_time) * 1000),
                            failure=failure,
                            interrupted=by_author,
                            k=k,
                        )
                    )

    async def run_tool_turn(
        self,
        *,
        instructions: str,
        input_items: List[Dict[str, Any]],
        tools: List[Dict[str, Any]],
        tool_choice: str = "auto",
        max_output_tokens: Optional[int] = None,
        reasoning_effort: Optional[str] = None,
        service_tier: Optional[str] = None,
        on_received: Optional[Callable[[], object]] = None,
    ) -> ToolTurn:
        """Un tour d'appels d'outils par la Responses API (contrat : ``ILLMClient.run_tool_turn``).

        Un tour annulé en vol, ou hors délai, est inscrit à l'usage avec son entrée estimée :
        elle est facturée.

        Raises:
            LLMProviderError: Le fournisseur n'a pas rendu de réponse, après les tentatives habituelles.
            ToolTurnError: Réponse facturée mais en échec ou tronquée (un appel d'outil coupé
                ne se rejoue pas).
        """
        params: Dict[str, Any] = {
            "model": self.model_name,
            "instructions": instructions,
            "input": input_items,
            "tools": tools,
            "tool_choice": tool_choice,
            "parallel_tool_calls": True,
            "max_output_tokens": max_output_tokens or self.max_tokens,
        }
        reasoning = OpenAIParameterBuilder.build_reasoning_config(
            self.model_name, reasoning_effort or self.reasoning_effort, self.reasoning_summary
        )
        if reasoning:
            params["reasoning"] = reasoning
        if service_tier:
            params["service_tier"] = service_tier

        start_time = time.time()
        usage = {
            "prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0,
            "cached_tokens": 0, "cache_write_tokens": 0,
        }
        output_items: List[Dict[str, Any]] = []
        success = False
        error_message: Optional[str] = None

        def estimated_input() -> int:
            """Tokens envoyés, quand aucune réponse ne donne l'usage réel."""
            sent = json.dumps([tools, _without_encrypted(input_items)], ensure_ascii=False)
            return count_literal_tokens(instructions + sent)

        try:
            response = await self._make_api_call_with_protection(params)
            if on_received is not None:
                on_received()
            usage = OpenAIUsageTracker.extract_usage_metrics(response)
            if service_tier:
                # Un appel rétrogradé par le fournisseur est servi, et facturé, en ``default``.
                service_tier = response.service_tier or service_tier
            turn_usage = CallUsage(
                prompt_tokens=usage["prompt_tokens"],
                completion_tokens=usage["completion_tokens"],
                total_tokens=usage["total_tokens"],
            )
            output_items = [
                item.model_dump(mode="json", by_alias=True, exclude_none=True)
                for item in response.output
            ]
            if response.status in ("failed", "incomplete", "cancelled"):
                cause = response.error or response.incomplete_details
                incomplete = response.incomplete_details
                raise ToolTurnError(
                    f"Réponse {response.status} : {cause}",
                    turn_usage,
                    output_limit_reached=incomplete is not None and incomplete.reason == "max_output_tokens",
                )
            success = True
            return ToolTurn(
                output_items=output_items,
                tool_calls=[
                    ToolCall(call_id=item.call_id, name=item.name, arguments=item.arguments)
                    for item in response.output
                    if item.type == "function_call"
                ],
                text=response.output_text,
                usage=turn_usage,
            )
        except asyncio.CancelledError:
            usage["prompt_tokens"] = usage["total_tokens"] = estimated_input()
            error_message = "Tour interrompu avant la réponse : entrée estimée, sortie inconnue."
            raise
        except LLMProviderError as exc:
            if exc.timed_out:
                usage["prompt_tokens"] = usage["total_tokens"] = estimated_input()
            error_message = exc.provider_detail
            raise
        except Exception as exc:
            error_message = str(exc)
            logger.error("Tour d'outils en échec (%s) : %s", self.model_name, exc)
            raise
        finally:
            await record_off_loop(
                partial(
                    self._track_tool_turn,
                    instructions=instructions,
                    input_items=input_items,
                    output_items=output_items,
                    usage=usage,
                    duration_ms=int((time.time() - start_time) * 1000),
                    success=success,
                    error_message=error_message,
                    service_tier=service_tier,
                )
            )

    def _track_tool_turn(
        self,
        *,
        instructions: str,
        input_items: List[Dict[str, Any]],
        output_items: List[Dict[str, Any]],
        usage: Dict[str, int],
        duration_ms: int,
        success: bool,
        error_message: Optional[str],
        service_tier: Optional[str],
    ) -> None:
        """Enregistre un tour d'outils dans l'usage, raisonnement chiffré retiré (illisible, lourd)."""
        if not self.usage_service:
            return
        try:
            self.usage_service.track_usage(
                request_id=self.request_id,
                model_name=self.model_name,
                duration_ms=duration_ms,
                success=success,
                endpoint=self.endpoint,
                k_variants=1,
                error_message=error_message,
                prompt=format_tracked_prompt(
                    instructions, json.dumps(_without_encrypted(input_items), ensure_ascii=False)
                ),
                response=json.dumps(_without_encrypted(output_items), ensure_ascii=False),
                service_tier=service_tier,
                **usage,
            )
            self.last_usage_prompt_tokens = usage["prompt_tokens"]
            self.last_usage_completion_tokens = usage["completion_tokens"]
            self.last_call_cost = self.usage_service.pricing_service.calculate_cost(
                model_name=self.model_name,
                prompt_tokens=usage["prompt_tokens"],
                completion_tokens=usage["completion_tokens"],
                cached_tokens=usage["cached_tokens"],
                cache_write_tokens=usage["cache_write_tokens"],
                service_tier=service_tier,
            )
        except Exception as tracking_error:
            logger.error(
                f"Erreur lors du tracking de l'usage LLM: {tracking_error}",
                exc_info=True
            )

    async def _make_api_call_with_protection(self, responses_params: Dict[str, Any]) -> Any:
        """Effectue l'appel API avec relances, disjoncteur et délai global.
        
        Args:
            responses_params: Paramètres pour Responses API.
            
        Returns:
            Réponse de l'API OpenAI.

        Raises:
            LLMProviderError: Le fournisseur n'a pas rendu de réponse.
        """
        return await call_provider(self.model_name, lambda: self.client.responses.create(**responses_params))
    
    async def _make_api_call_streaming(self, responses_params: Dict[str, Any], deadline: float) -> Any:
        """Ouvre le flux, avec les mêmes relances qu'un appel d'un bloc.

        Une fois ouvert, il n'est plus relancé : l'appelant a pu en montrer le début.
        
        Args:
            responses_params: Paramètres pour Responses API (avec stream=True).
            deadline: Fin du délai global, lecture du flux comprise.
            
        Returns:
            Stream async d'événements depuis Responses API.

        Raises:
            LLMProviderError: Le flux n'a pas pu être ouvert.
        """
        return await call_provider(
            self.model_name, lambda: self.client.responses.create(**responses_params), deadline=deadline
        )

    async def close(self) -> None:
        """Ferme la connexion HTTP du SDK."""
        await self.client.close()


def _without_encrypted(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Items d'une conversation sans leur raisonnement chiffré."""
    return [{k: v for k, v in item.items() if k != "encrypted_content"} for item in items]


def _billed(response: Optional[Any]) -> Optional[Any]:
    """Réponse inachevée si elle porte son usage : sans lui, il n'y a rien de réel à inscrire."""
    return response if getattr(response, "usage", None) else None


async def _close_stream(
    chunks: Optional[AsyncGenerator[StreamChunk, None]], stream: Optional[Any]
) -> None:
    """Ferme le parseur puis le flux du SDK, sans masquer l'erreur en cours.

    Args:
        chunks: Générateur du parseur, ``None`` si l'appel n'a pas abouti.
        stream: Flux rendu par le SDK (``AsyncStream`` a une méthode ``close`` asynchrone).
    """
    try:
        if chunks is not None:
            await chunks.aclose()
        close = getattr(stream, "close", None) if stream is not None else None
        if callable(close):
            outcome = close()
            if inspect.isawaitable(outcome):
                await outcome
    except Exception as close_error:  # noqa: BLE001
        logger.warning("Fermeture du flux OpenAI en échec : %s", close_error)
