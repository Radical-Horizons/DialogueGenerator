"""Client LLM qui se replie sur des modèles alternatifs (Story 1.16)."""
import inspect
from contextlib import aclosing
import logging
from typing import Any, AsyncIterator, Callable, Dict, List, Optional, Type
from pydantic import BaseModel

from core.llm.answers import Answer
from core.llm.errors import LLMProviderError
from core.llm.llm_client import ILLMClient
from core.llm.tool_calling import ToolTurn
from api.exceptions import AllLLMProvidersUnavailableError

logger = logging.getLogger(__name__)


class _FallbackUsageWrapper:
    """Wrapper autour de LLMUsageService qui injecte fallback_from/fallback_reason dans track_usage."""

    def __init__(
        self,
        inner: Any,
        fallback_from: str,
        fallback_reason: str,
    ) -> None:
        self._inner = inner
        self._fallback_from = fallback_from
        self._fallback_reason = fallback_reason

    def track_usage(
        self,
        request_id: str,
        model_name: str,
        prompt_tokens: int,
        completion_tokens: int,
        total_tokens: int,
        duration_ms: int,
        success: bool,
        endpoint: str,
        k_variants: int = 1,
        error_message: Optional[str] = None,
        dialogue_id: Optional[str] = None,
        node_id: Optional[str] = None,
        prompt: Optional[str] = None,
        response: Optional[str] = None,
        **kwargs: Any,
    ) -> None:
        """Délègue à inner en ajoutant fallback_from et fallback_reason."""
        self._inner.track_usage(
            request_id=request_id,
            model_name=model_name,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=total_tokens,
            duration_ms=duration_ms,
            success=success,
            endpoint=endpoint,
            k_variants=k_variants,
            error_message=error_message,
            dialogue_id=dialogue_id,
            node_id=node_id,
            prompt=prompt,
            response=response,
            fallback_from=self._fallback_from,
            fallback_reason=self._fallback_reason,
            **kwargs,
        )

    def __getattr__(self, name: str) -> Any:
        """Délègue les autres attributs/méthodes au service interne."""
        return getattr(self._inner, name)


def _failure_reason(error: LLMProviderError) -> str:
    """Raison d'un repli, pour le journal et le suivi d'usage."""
    kind = "délai dépassé" if error.timed_out else f"statut {error.status}" if error.status else "connexion"
    return f"{kind}: {error.provider_detail}"[:200]


class FallbackLLMClient(ILLMClient):
    """Client qui essaie une chaîne de modèles dans l'ordre.

    Chaque client fait ses propres relances (``core.llm.provider_call``). Le modèle suivant ne
    prend la main que sur un échec passager du fournisseur (429, 5xx, délai, connexion) et si
    rien n'a encore été rendu : une demande refusée le serait aussi ailleurs. En cas de succès
    après fallback, track_usage est appelé avec fallback_from et fallback_reason.
    """

    def __init__(
        self,
        model_ids: List[str],
        create_client_fn: Callable[..., ILLMClient],
        create_client_kwargs: Dict[str, Any],
        usage_service: Any,
        request_id: Optional[str] = None,
    ) -> None:
        """Initialise le client fallback.

        Args:
            model_ids: Liste ordonnée d'api_identifier (premier = primary).
            create_client_fn: Fonction pour créer un client (ex: LLMClientFactory.create_client).
            create_client_kwargs: Arguments passés à create_client_fn (config, available_models, etc.).
            usage_service: Service de tracking (réel); les clients fallback reçoivent un wrapper.
            request_id: ID de requête pour le logging.
        """
        if len(model_ids) < 2:
            raise ValueError("FallbackLLMClient requiert au moins 2 model_ids")
        self._model_ids = list(model_ids)
        self._create_client_fn = create_client_fn
        self._create_client_kwargs = dict(create_client_kwargs)
        self._usage_service = usage_service
        self._request_id = request_id or ""
        self._clients: List[Optional[ILLMClient]] = [None] * len(model_ids)
        self.model_name = self._model_ids[0]
        self._last_used_fallback: Optional[tuple[str, str]] = None  # (fallback_from, fallback_to)

    @property
    def simulated(self) -> bool:
        """Vrai si le client principal de la chaîne est factice (sans clé API)."""
        return self._get_client(0).simulated

    @property
    def system_prompt_template(self) -> Optional[str]:
        """Instructions système du premier client de la chaîne (comptées dans le coût engagé)."""
        return self._get_client(0).system_prompt_template

    def _adopt_result_of(self, client: ILLMClient) -> None:
        """Reprend le coût, l'usage et la trace du client qui a répondu."""
        self.last_call_cost = client.last_call_cost
        self.last_usage_prompt_tokens = client.last_usage_prompt_tokens
        self.last_usage_completion_tokens = client.last_usage_completion_tokens
        self.reasoning_trace = client.reasoning_trace

    def _apply_settings(self, client: ILLMClient) -> None:
        """Pose sur un client de la chaîne les réglages demandés ; les autres restent ceux du modèle."""
        if self.max_tokens is not None:
            client.max_tokens = self.max_tokens
        if self.reasoning_effort is not None:
            client.reasoning_effort = self.reasoning_effort
        if self.reasoning_summary is not None:
            client.reasoning_summary = self.reasoning_summary

    def _get_client(
        self, index: int, fallback_from: Optional[str] = None, fallback_reason: Optional[str] = None
    ) -> ILLMClient:
        """Client à l'index, créé au premier besoin, avec les réglages du moment."""
        client = self._clients[index]
        if client is None:
            kwargs = dict(self._create_client_kwargs)
            if index == 0:
                kwargs["usage_service"] = self._usage_service
            else:
                kwargs["usage_service"] = _FallbackUsageWrapper(
                    self._usage_service,
                    fallback_from=fallback_from or self._model_ids[0],
                    fallback_reason=fallback_reason or "Unknown",
                )
            kwargs["request_id"] = self._request_id
            client = self._clients[index] = self._create_client_fn(model_id=self._model_ids[index], **kwargs)
        self._apply_settings(client)
        return client

    async def close(self) -> None:
        """Ferme les clients créés."""
        for client in self._clients:
            if client is not None:
                await client.close()

    async def generate_variants(
        self,
        prompt: str,
        k: int = 1,
        response_model: Optional[Type[BaseModel]] = None,
        previous_dialogue_context: Optional[List[Dict[str, Any]]] = None,
        user_system_prompt_override: Optional[str] = None,
    ) -> List[Answer]:
        """Génère k variantes avec le premier modèle de la chaîne qui répond.

        Raises:
            LLMProviderError: La demande est refusée.
            AllLLMProvidersUnavailableError: Aucun modèle de la chaîne ne répond.
        """
        failures: List[LLMProviderError] = []
        last_reason = "Unknown"
        for i in range(len(self._model_ids)):
            client = self._get_client(
                i,
                fallback_from=self._model_ids[0] if i > 0 else None,
                fallback_reason=last_reason if i > 0 else None,
            )
            if self._stands_in_for_real_model(i, client):
                continue
            try:
                result = await client.generate_variants(
                    prompt=prompt,
                    k=k,
                    response_model=response_model,
                    previous_dialogue_context=previous_dialogue_context,
                    user_system_prompt_override=user_system_prompt_override,
                )
                if i > 0:
                    self._last_used_fallback = (self._model_ids[0], self._model_ids[i])
                    logger.info(
                        "Fallback: %s → %s (reason: %s)",
                        self._model_ids[0],
                        self._model_ids[i],
                        last_reason,
                    )
                self._adopt_result_of(client)
                return result
            except LLMProviderError as e:
                if not e.retryable:
                    raise
                failures.append(e)
                last_reason = _failure_reason(e)
                logger.warning(
                    "Provider %s a échoué (tentative %s): %s",
                    self._model_ids[i],
                    i + 1,
                    last_reason,
                )
        raise self._exhausted(failures) from failures[-1]

    def _stands_in_for_real_model(self, index: int, client: ILLMClient) -> bool:
        """Client factice (clé absente) à la place d'un modèle de repli : son texte n'est pas une réponse."""
        return index > 0 and client.simulated and not self.simulated

    def _exhausted(self, failures: List[LLMProviderError]) -> AllLLMProvidersUnavailableError:
        """Erreur d'une chaîne épuisée, à lever ``from`` l'échec du dernier modèle.

        Args:
            failures: Échec de chaque modèle essayé, dans l'ordre.
        """
        last = failures[-1]
        # Un seul appel peut-être facturé et pas encore inscrit suffit pour compter l'ensemble.
        last.recorded = all(failure.refused or failure.recorded for failure in failures)
        last.refused = all(failure.refused for failure in failures)
        return AllLLMProvidersUnavailableError(
            message=str(last),
            request_id=self._request_id or None,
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
        """Délègue au premier client seul, sans repli.

        Les items de raisonnement rejoués à chaque tour n'ont de sens que pour le modèle qui
        les a produits : changer de modèle en cours de boucle casserait la conversation.
        """
        client = self._get_client(0)
        turn = await client.run_tool_turn(
            instructions=instructions,
            input_items=input_items,
            tools=tools,
            tool_choice=tool_choice,
            max_output_tokens=max_output_tokens,
            reasoning_effort=reasoning_effort,
            service_tier=service_tier,
            on_received=on_received,
        )
        self._adopt_result_of(client)
        return turn

    async def generate_variants_streaming(
        self,
        prompt: str,
        k: int = 1,
        response_model: Optional[Type[BaseModel]] = None,
        previous_dialogue_context: Optional[List[Dict[str, Any]]] = None,
        user_system_prompt_override: Optional[str] = None,
        chunk_callback: Optional[Callable[..., Any]] = None,
    ) -> AsyncIterator[Any]:
        """Streaming: premier modèle qui répond, diffusé ou non.

        Raises:
            LLMProviderError: La demande est refusée, ou le flux échoue après un premier morceau.
            AllLLMProvidersUnavailableError: Aucun modèle de la chaîne ne répond.
        """
        failures: List[LLMProviderError] = []
        emitted = False
        last_reason = "Unknown"
        for i in range(len(self._model_ids)):
            client = self._get_client(
                i,
                fallback_from=self._model_ids[0] if i > 0 else None,
                fallback_reason=last_reason if i > 0 else None,
            )
            if self._stands_in_for_real_model(i, client):
                continue
            streaming_attr = getattr(client, "generate_variants_streaming", None)
            has_streaming = (
                streaming_attr is not None
                and callable(streaming_attr)
                and (
                    inspect.isasyncgenfunction(streaming_attr)
                    or inspect.iscoroutinefunction(streaming_attr)
                )
            )
            try:
                if has_streaming:
                    if i > 0:
                        self._last_used_fallback = (self._model_ids[0], self._model_ids[i])
                        logger.info(
                            "Fallback (streaming): %s → %s (reason: %s)",
                            self._model_ids[0],
                            self._model_ids[i],
                            last_reason,
                        )
                    # Refermé dans la tâche de l'appelant s'il quitte avant la fin.
                    async with aclosing(
                        client.generate_variants_streaming(
                            prompt=prompt,
                            k=k,
                            response_model=response_model,
                            previous_dialogue_context=previous_dialogue_context,
                            user_system_prompt_override=user_system_prompt_override,
                            chunk_callback=chunk_callback,
                        )
                    ) as items:
                        async for item in items:
                            emitted = True
                            yield item
                    self._adopt_result_of(client)
                    return
                # Pas de streaming sur ce client: dégrader en generate_variants
                result = await client.generate_variants(
                    prompt=prompt,
                    k=k,
                    response_model=response_model,
                    previous_dialogue_context=previous_dialogue_context,
                    user_system_prompt_override=user_system_prompt_override,
                )
                if i > 0:
                    self._last_used_fallback = (self._model_ids[0], self._model_ids[i])
                    logger.info(
                        "Fallback (non-streaming): %s → %s (reason: %s)",
                        self._model_ids[0],
                        self._model_ids[i],
                        last_reason,
                    )
                self._adopt_result_of(client)
                for r in result:
                    yield r
                return
            except LLMProviderError as e:
                if emitted or not e.retryable:
                    raise
                failures.append(e)
                last_reason = _failure_reason(e)
                logger.warning(
                    "Provider %s a échoué (streaming, tentative %s): %s",
                    self._model_ids[i],
                    i + 1,
                    last_reason,
                )
        raise self._exhausted(failures) from failures[-1]
