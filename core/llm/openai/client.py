"""Client OpenAI refactorisé utilisant Responses API uniquement."""

import asyncio
import inspect
import json
import logging
import os
import time
from functools import partial
from typing import List, Optional, Type, Union, Dict, Any, Callable, Coroutine, AsyncGenerator, AsyncIterator
from pydantic import BaseModel
from openai import AsyncOpenAI

from core.llm.errors import LLMProviderError, failed_response_error
from core.llm.llm_client import ILLMClient
from core.llm.provider_call import call_deadline, call_provider, read_provider_stream
from core.llm.tracking_format import (
    STRUCTURED_OUTPUT_INSTRUCTION_SUFFIX,
    TRACKED_PROMPT_INPUT_MARKER,
    format_tracked_prompt,
)
from core.llm.usage_recording import CALL_CANCELLED_MESSAGE, record_off_loop
from core.llm.openai.parameter_builder import OpenAIParameterBuilder
from core.llm.openai.prompt_cache import build_user_message
from core.llm.openai.response_parser import OpenAIResponseParser
from core.llm.openai.reasoning_extractor import OpenAIReasoningExtractor
from core.llm.openai.usage_tracker import OpenAIUsageTracker
from core.llm.openai.stream_parser import OpenAIStreamParser, StreamChunk, StreamEventType
from core.llm.tool_calling import ToolCall, ToolTurn, ToolTurnError, ToolTurnUsage
from constants import ModelNames
from services.context_truncator import count_literal_tokens

logger = logging.getLogger(__name__)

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
        self.max_tokens = self.llm_config.get("max_tokens", 32000)
        self.reasoning_effort = self.llm_config.get("reasoning_effort", None)
        self.reasoning_summary = self.llm_config.get("reasoning_summary", None)
        self.top_p = self.llm_config.get("top_p", None)
        
        self.system_prompt_template = self.llm_config.get(
            "system_prompt_template",
            "Tu es un assistant expert en écriture de dialogues pour jeux de rôle (RPG)."
        )
        
        # Service de tracking (optionnel)
        self.usage_service = usage_service
        self.request_id = request_id or "unknown"
        self.endpoint = endpoint or "unknown"
        
        # Callback pour streaming du reasoning trace (optionnel)
        self.reasoning_callback = reasoning_callback
        self.reasoning_trace: Optional[Dict[str, Any]] = None
        self.last_call_cost: float = 0.0
        self.last_usage_prompt_tokens: int = 0
        self.last_usage_completion_tokens: int = 0
        
        logger.info(
            f"OpenAIClient initialisé avec le modèle: {self.model_name}, "
            f"API Key présente: {'Oui' if api_key else 'Non'}."
        )
        logger.info(f"System prompt template utilisé: '{self.system_prompt_template}'")

    async def generate_variants(
        self,
        prompt: str,
        k: int = 1,
        response_model: Optional[Type[BaseModel]] = None,
        previous_dialogue_context: Optional[List[Dict[str, Any]]] = None,
        user_system_prompt_override: Optional[str] = None,
    ) -> List[Union[BaseModel, str]]:
        """Génère k variantes de texte à partir du prompt donné.
        
        Args:
            prompt: Le prompt à envoyer au LLM.
            k: Le nombre de variantes à générer.
            response_model: Le modèle Pydantic attendu pour la sortie structurée.
            previous_dialogue_context: Contexte de dialogue précédent.
            user_system_prompt_override: Pour surcharger le system prompt.
            
        Returns:
            Liste de k éléments, chaque élément étant une variante ou une instance de response_model
            (``Erreur: …`` si la réponse, facturée, est inutilisable).

        Raises:
            LLMProviderError: Le fournisseur n'a pas rendu de réponse.
        """
        generated_results = []
        
        # Construire les instructions système (séparées de input)
        system_message_content = (
            user_system_prompt_override if user_system_prompt_override else self.system_prompt_template
        )
        if response_model:
            system_message_content += STRUCTURED_OUTPUT_INSTRUCTION_SUFFIX
        
        # Construire les messages (sans system message si on utilise instructions séparé)
        # Le system message sera passé via le paramètre instructions
        messages: List[Dict[str, Any]] = []
        if previous_dialogue_context:
            messages.extend(previous_dialogue_context)
        messages.append({"role": "user", "content": prompt})

        logger.debug(f"Messages envoyés au LLM (input, sans system): {messages}")
        logger.debug(f"Instructions système (séparées): {system_message_content[:100]}...")

        # Construire les paramètres pour Responses API
        responses_params = OpenAIParameterBuilder.build_responses_params(
            model_name=self.model_name,
            messages=messages[:-1] + [build_user_message(prompt, self.model_name)],
            response_model=response_model,
            max_tokens=self.max_tokens,
            temperature=self.temperature,
            reasoning_effort=self.reasoning_effort,
            reasoning_summary=self.reasoning_summary,
            instructions=system_message_content,
            top_p=self.top_p,
        )

        # Prompt complet pour le tracking (Story 1.15)
        full_prompt_str = format_tracked_prompt(
            system_message_content, json.dumps(messages, ensure_ascii=False)
        )

        # Générer k variantes
        for i in range(k):
            start_time = time.time()
            success = False
            error_message = None
            received_text: Optional[str] = None
            response: Optional[Any] = None

            try:
                logger.info(f"Début de la génération de la variante {i+1}/{k} pour le prompt.")
                
                # Appel API avec retry et circuit breaker
                response = await self._make_api_call_with_protection(responses_params)
                
                # Logger la réponse brute
                try:
                    logger.info(
                        f"Réponse BRUTE de l'API OpenAI reçue pour la variante {i+1} "
                        f"(modèle: {self.model_name}, api=responses):\n"
                        f"{response.model_dump_json(indent=2)}"
                    )
                except Exception:
                    logger.info(
                        f"Réponse reçue (non sérialisable) pour la variante {i+1} "
                        f"(modèle: {self.model_name}, api=responses)."
                    )
                
                if response.status == "failed":
                    raise failed_response_error(response.error, billed=bool(response.usage))

                # Extraire le reasoning trace
                self.reasoning_trace = await OpenAIReasoningExtractor.extract_and_notify_reasoning(
                    response, i + 1, self.reasoning_callback, self.model_name
                )
                # Parser la réponse
                parsed_output, error_message, success = OpenAIResponseParser.parse_response(
                    response, response_model, self.model_name, i + 1
                )
                
                if success and parsed_output is not None:
                    generated_results.append(parsed_output)
                else:
                    # Construire un message d'erreur approprié
                    if error_message:
                        error_msg = f"Erreur: {error_message}"
                    else:
                        error_msg = f"Erreur: Réponse vide ou inattendue pour la variante {i+1}"
                    generated_results.append(error_msg)
                    
            except asyncio.CancelledError:
                error_message = CALL_CANCELLED_MESSAGE
                raise
            except LLMProviderError as e:
                error_message = e.provider_detail
                if e.timed_out:
                    received_text = ""
                    e.recorded = True
                raise
            except Exception as e:
                error_message = str(e)
                raise
            finally:
                await record_off_loop(
                    partial(
                        self._track_variant,
                        response,
                        received_text=received_text,
                        prompt=full_prompt_str,
                        duration_ms=int((time.time() - start_time) * 1000),
                        success=success,
                        error_message=error_message,
                        k=k,
                    )
                )

        return generated_results

    def _track_variant(
        self,
        response: Optional[Any],
        *,
        received_text: Optional[str] = None,
        prompt: str,
        duration_ms: int,
        success: bool,
        error_message: Optional[str],
        k: int,
    ) -> None:
        """Inscrit une variante à l'usage, aux tokens de sa réponse (0 sans réponse).

        Args:
            response: Réponse de l'API, ``None`` si l'appel n'en a pas rendu.
            received_text: Texte reçu (vide si aucun) d'un appel parti mais resté sans réponse
                finale : l'entrée et ce texte sont comptés par estimation.
            prompt: Prompt envoyé, instructions système comprises.
            duration_ms: Durée de l'appel.
            success: La réponse est exploitable.
            error_message: Raison de l'échec, détail du fournisseur compris.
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
                success=success,
                endpoint=self.endpoint,
                k_variants=k,
                error_message=error_message,
                prompt=prompt,
                response=raw_response,
                **usage,
            )
            self.last_usage_prompt_tokens = usage["prompt_tokens"] if success else 0
            self.last_usage_completion_tokens = usage["completion_tokens"] if success else 0
            self.last_call_cost = (
                self.usage_service.pricing_service.calculate_cost(
                    model_name=self.model_name,
                    prompt_tokens=usage["prompt_tokens"],
                    completion_tokens=usage["completion_tokens"],
                    cached_tokens=usage["cached_tokens"],
                    cache_write_tokens=usage["cache_write_tokens"],
                )
                if success
                else 0.0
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
    ) -> AsyncIterator[Union[StreamChunk, BaseModel, str]]:
        """Génère k variantes avec streaming natif.
        
        Args:
            prompt: Le prompt à envoyer au LLM.
            k: Le nombre de variantes à générer.
            response_model: Le modèle Pydantic attendu pour la sortie structurée.
            previous_dialogue_context: Contexte de dialogue précédent.
            user_system_prompt_override: Pour surcharger le system prompt.
            chunk_callback: Callback appelé pour chaque chunk streaming (optionnel, déprécié - utiliser les chunks yieldés).
            
        Yields:
            Chunks de streaming (StreamChunk) pendant la génération, puis les résultats finaux (BaseModel ou str).

        Raises:
            LLMProviderError: Le fournisseur n'a pas répondu, ou déclare sa réponse en échec
                (``response.failed`` n'est jamais rendu comme un morceau).
        """
        # Construire les instructions système (séparées de input)
        system_message_content = (
            user_system_prompt_override if user_system_prompt_override else self.system_prompt_template
        )
        if response_model:
            system_message_content += STRUCTURED_OUTPUT_INSTRUCTION_SUFFIX
        
        # Construire les messages (sans system message)
        messages: List[Dict[str, Any]] = []
        if previous_dialogue_context:
            messages.extend(previous_dialogue_context)
        messages.append({"role": "user", "content": prompt})
        
        logger.debug(f"Messages envoyés au LLM (input, sans system): {messages}")
        logger.debug(f"Instructions système (séparées): {system_message_content[:100]}...")
        
        # Construire les paramètres pour Responses API avec streaming
        responses_params = OpenAIParameterBuilder.build_responses_params(
            model_name=self.model_name,
            messages=messages[:-1] + [build_user_message(prompt, self.model_name)],
            response_model=response_model,
            max_tokens=self.max_tokens,
            temperature=self.temperature,
            reasoning_effort=self.reasoning_effort,
            reasoning_summary=self.reasoning_summary,
            instructions=system_message_content,
            top_p=self.top_p,
            stream=True,
        )
        
        # Prompt complet pour le tracking (Story 1.15)
        full_prompt_str = format_tracked_prompt(
            system_message_content, json.dumps(messages, ensure_ascii=False)
        )
        
        # Générer k variantes avec streaming
        for i in range(k):
            start_time = time.time()
            success = False
            error_message = None
            emitted = False
            received_text: Optional[str] = None
            parsed_output: Optional[Union[BaseModel, str]] = None
            # Réponse finale, terminée ou non : c'est elle qui porte l'usage facturé.
            final_response: Optional[Any] = None
            stream: Optional[Any] = None
            chunks: Optional[AsyncGenerator[StreamChunk, None]] = None
            stream_parser = OpenAIStreamParser(reasoning_callback=self.reasoning_callback)

            try:
                logger.info(f"Début de la génération streaming de la variante {i+1}/{k} pour le prompt.")
                
                # Appel API avec streaming
                deadline = call_deadline()
                stream = await self._make_api_call_streaming(responses_params, deadline)
                
                # Parser le stream
                function_call_arguments: Optional[str] = None
                item_id: Optional[str] = None
                
                chunks = stream_parser.parse_stream(
                    read_provider_stream(self.model_name, stream, deadline=deadline)
                )
                async for chunk in chunks:
                    # Avant le ``yield`` : l'appelant peut s'arrêter sur ce morceau.
                    if chunk.event_type == StreamEventType.RESPONSE_COMPLETED.value:
                        final_response = chunk.data.get("response")
                    elif chunk.event_type == StreamEventType.RESPONSE_INCOMPLETE.value:
                        final_response = _billed(chunk.data.get("response"))
                        error_message = OpenAIResponseParser.truncation_message(chunk.data.get("response"), i + 1)
                        logger.warning("Streaming : %s", error_message)
                    elif chunk.event_type == StreamEventType.RESPONSE_FAILED.value:
                        final_response = _billed(chunk.data.get("response"))
                        raise failed_response_error(chunk.data.get("error"), billed=final_response is not None)

                    # Yielder le chunk pour feedback temps réel (priorité sur callback)
                    emitted = True
                    yield chunk
                    
                    # Appeler le callback si fourni (pour compatibilité)
                    if chunk_callback:
                        try:
                            await chunk_callback(chunk)
                        except Exception as e:
                            logger.warning(f"Erreur dans chunk_callback: {e}")
                    
                    # Accumuler les function call arguments
                    if chunk.event_type == "response.function_call_arguments.delta":
                        item_id = chunk.data.get("item_id")
                        if item_id:
                            function_call_arguments = stream_parser.get_completed_function_call_arguments(item_id)
                    
                    elif chunk.event_type == "response.function_call_arguments.done":
                        item_id = chunk.data.get("item_id")
                        if item_id:
                            function_call_arguments = stream_parser.get_completed_function_call_arguments(item_id)
                            if not function_call_arguments:
                                # Utiliser arguments fourni dans l'événement done
                                function_call_arguments = chunk.data.get("arguments")
                    
                    elif chunk.event_type == "response.completed":
                        if final_response:
                            # Extraire le reasoning trace
                            self.reasoning_trace = await OpenAIReasoningExtractor.extract_and_notify_reasoning(
                                final_response, i + 1, self.reasoning_callback, self.model_name
                            )
                            
                            # Parser la réponse finale
                            if function_call_arguments and response_model:
                                # Utiliser les arguments accumulés pour parser
                                try:
                                    parsed_output = response_model.model_validate_json(function_call_arguments)
                                    success = True
                                    logger.info(f"Variante {i+1} générée et validée avec succès (streaming, structured).")
                                except Exception as e:
                                    logger.error(f"Erreur de validation Pydantic pour la variante {i+1}: {e}", exc_info=True)
                                    error_message = f"Validation error: {e}"
                            else:
                                # Parser normalement depuis la réponse complète
                                parsed_output, error_message, success = OpenAIResponseParser.parse_response(
                                    final_response, response_model, self.model_name, i + 1
                                )

                # Yielder le résultat final
                if success and parsed_output is not None:
                    yield parsed_output
                else:
                    error_str = f"Erreur: {error_message}" if error_message else f"Erreur: Réponse vide ou inattendue pour la variante {i+1}"
                    logger.error(f"Yielding erreur: {error_str}")
                    yield error_str
                    
            except asyncio.CancelledError:
                error_message = CALL_CANCELLED_MESSAGE
                raise
            except LLMProviderError as e:
                error_message = e.provider_detail
                # Sans réponse finale, personne d'autre ne compte ce que le modèle a déjà facturé :
                # tous les appelants n'ont pas de puits de diffusion.
                if final_response is None and (e.timed_out or emitted):
                    received_text = stream_parser.received_text
                    e.recorded = True
                raise
            except Exception as e:
                error_message = str(e)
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
                            prompt=full_prompt_str,
                            duration_ms=int((time.time() - start_time) * 1000),
                            success=success,
                            error_message=error_message,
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
            turn_usage = ToolTurnUsage(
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
            self.last_usage_prompt_tokens = usage["prompt_tokens"] if success else 0
            self.last_usage_completion_tokens = usage["completion_tokens"] if success else 0
            self.last_call_cost = (
                self.usage_service.pricing_service.calculate_cost(
                    model_name=self.model_name,
                    prompt_tokens=usage["prompt_tokens"],
                    completion_tokens=usage["completion_tokens"],
                    cached_tokens=usage["cached_tokens"],
                    cache_write_tokens=usage["cache_write_tokens"],
                    service_tier=service_tier,
                )
                if success
                else 0.0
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

    def get_max_tokens(self) -> int:
        """Retourne le nombre maximum de tokens que le modèle peut gérer pour un prompt.
        
        Returns:
            Nombre maximum de tokens.
        """
        model_lower = self.model_name.lower()
        if model_lower.startswith(("gpt-6", "gpt-5.6", "gpt-5.4", "gpt-5.2")):
            return 128000  # GPT-5.x / GPT-6.x : 128k tokens de sortie max
        else:
            logger.warning(
                f"Modèle OpenAI inconnu ou non listé pour get_max_tokens: {self.model_name}. "
                f"Retourne 4096 par défaut."
            )
            return 4096

    async def close(self):
        """Ferme le client OpenAI."""
        if self.client:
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
