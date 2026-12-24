"""Client LLM qui se replie sur des modèles alternatifs (Story 1.16)."""
import inspect
from contextlib import aclosing
import logging
from typing import Any, AsyncIterator, Callable, Dict, List, Optional, Type, Union
from pydantic import BaseModel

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
        self._max_tokens = 0
        self._last_used_fallback: Optional[tuple[str, str]] = None  # (fallback_from, fallback_to)
        self.last_call_cost: float = 0.0
        self.last_usage_prompt_tokens: int = 0
        self.last_usage_completion_tokens: int = 0
        self._last_client: Optional[object] = None
        self._reasoning_effort: Optional[str] = None
        self._reasoning_summary: Optional[str] = None
        self._max_tokens_override: Optional[int] = None

    @property
    def reasoning_effort(self) -> Optional[str]:
        """Niveau de raisonnement transmis à chaque client de la chaîne qui en a un."""
        return self._reasoning_effort

    @reasoning_effort.setter
    def reasoning_effort(self, value: Optional[str]) -> None:
        """Pose le niveau sur les clients déjà créés et sur ceux à venir."""
        self._reasoning_effort = value
        for client in self._clients:
            if client is not None and hasattr(client, "reasoning_effort"):
                client.reasoning_effort = value

    @property
    def reasoning_summary(self) -> Optional[str]:
        """Résumé de raisonnement demandé (``auto``) à chaque client de la chaîne qui en a un."""
        return self._reasoning_summary

    @reasoning_summary.setter
    def reasoning_summary(self, value: Optional[str]) -> None:
        """Pose la demande sur les clients déjà créés et sur ceux à venir."""
        self._reasoning_summary = value
        for client in self._clients:
            if client is not None and hasattr(client, "reasoning_summary"):
                client.reasoning_summary = value

    @property
    def simulated(self) -> bool:
        """Vrai si le client principal de la chaîne est factice (sans clé API)."""
        return getattr(self._get_client(0), "simulated", False) is True

    @property
    def system_prompt_template(self) -> Optional[str]:
        """Instructions système du premier client de la chaîne (comptées dans le coût engagé)."""
        return getattr(self._get_client(0), "system_prompt_template", None)

    @property
    def max_tokens(self) -> int:
        """Plafond de tokens de la réponse (Réglages › longueur maximale), ``0`` = défaut."""
        return self._max_tokens

    @max_tokens.setter
    def max_tokens(self, value: int) -> None:
        """Pose le plafond sur les clients déjà créés et sur ceux à venir."""
        self._max_tokens = value
        self._max_tokens_override = value
        for client in self._clients:
            if client is not None and hasattr(client, "max_tokens"):
                client.max_tokens = value

    @property
    def tracks_usage(self) -> bool:
        """Le dernier appel a-t-il été fait par un client qui trace son usage ?

        Sans clé API, la fabrique rend des ``DummyLLMClient`` qui ne tracent rien : la
        chaîne a beau avoir un suivi d'usage, aucun appel n'est alors enregistré.
        """
        if self._usage_service is None:
            return False
        if self._last_client is None:
            return True
        return getattr(self._last_client, "usage_service", None) is not None

    def _sync_last_usage_from(self, client: object) -> None:
        """Copie last_* du client effectif (OpenAI, Mistral, etc.) pour l'orchestrateur SSE."""
        self._last_client = client
        self.last_call_cost = float(getattr(client, "last_call_cost", 0.0) or 0.0)
        self.last_usage_prompt_tokens = int(getattr(client, "last_usage_prompt_tokens", 0) or 0)
        self.last_usage_completion_tokens = int(getattr(client, "last_usage_completion_tokens", 0) or 0)

    def _get_client(self, index: int, fallback_from: Optional[str] = None, fallback_reason: Optional[str] = None) -> ILLMClient:
        """Retourne le client à l'index, en le créant si nécessaire."""
        if self._clients[index] is not None:
            return self._clients[index]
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
        client = self._create_client_fn(model_id=self._model_ids[index], **kwargs)
        if self._reasoning_effort is not None and hasattr(client, "reasoning_effort"):
            client.reasoning_effort = self._reasoning_effort
        if self._reasoning_summary is not None and hasattr(client, "reasoning_summary"):
            client.reasoning_summary = self._reasoning_summary
        if self._max_tokens_override is not None and hasattr(client, "max_tokens"):
            client.max_tokens = self._max_tokens_override
        self._clients[index] = client
        if index == 0 and self._max_tokens_override is None:
            self._max_tokens = client.get_max_tokens()
        return client

    async def generate_variants(
        self,
        prompt: str,
        k: int,
        response_model: Optional[Type[BaseModel]] = None,
        previous_dialogue_context: Optional[List[Dict[str, Any]]] = None,
        user_system_prompt_override: Optional[str] = None,
    ) -> List[Union[str, BaseModel]]:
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
                self._sync_last_usage_from(client)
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
        return index > 0 and getattr(client, "simulated", False) is True and not self.simulated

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

    def get_max_tokens(self) -> int:
        """Retourne le max_tokens du premier client de la chaîne."""
        if self._max_tokens > 0:
            return self._max_tokens
        client = self._get_client(0)
        return client.get_max_tokens()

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
        self._sync_last_usage_from(client)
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
                    self._sync_last_usage_from(client)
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
                self._sync_last_usage_from(client)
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
