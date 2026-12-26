"""Appel au fournisseur LLM : seule couche de relance, disjoncteur par modèle, délai global.

Les SDK sont créés sans relance (``max_retries=0``) : empilées, leurs tentatives et les nôtres
envoyaient jusqu'à neuf requêtes pour un appel.
"""
from __future__ import annotations

import asyncio
from functools import partial
import logging
from typing import AsyncIterator, Awaitable, Callable, List, Optional, TypeVar

from core.llm.circuit_breaker import CircuitBreakerOpenError, get_llm_circuit_breaker
from core.llm.retry import retry_with_backoff
from core.llm.errors import LLMProviderError, provider_error_from
from core.llm.usage_recording import mark_in_flight

logger = logging.getLogger(__name__)

T = TypeVar("T")

# Large : un raisonnement long rend des milliers de tokens avant la réponse. C'est aussi le
# délai de lecture par défaut du SDK OpenAI ; les appels relevés au journal durent 93 s au plus.
CALL_DEADLINE_SECONDS = 600.0

# Réponse rendue d'un bloc à une requête HTTP (réécriture, relecture, discussion) : avant le délai du
# navigateur (``API_TIMEOUTS.MODEL_ANSWER``) et celui du proxy (300 s), sinon elle est payée sans être lue.
REQUEST_DEADLINE_SECONDS = 240.0


def call_deadline() -> float:
    """Instant (horloge de la boucle) où un appel qui commence doit être terminé."""
    return asyncio.get_running_loop().time() + CALL_DEADLINE_SECONDS


async def call_provider(
    model_name: str, call: Callable[[], Awaitable[T]], *, deadline: Optional[float] = None
) -> T:
    """Fait un appel au fournisseur, ou ouvre son flux.

    Saturation, panne et connexion impossible sont relancées ; un délai dépassé ne l'est pas,
    il a déjà pris tout le temps permis et sans doute été facturé.

    Args:
        model_name: Modèle appelé, dont le disjoncteur s'applique.
        call: Appel du SDK, refait à chaque tentative.
        deadline: Fin du délai global d'un flux à lire ensuite par ``read_provider_stream``. Sans
            lui, l'appel rend sa réponse entière, en ``CALL_DEADLINE_SECONDS`` au plus.

    Returns:
        Réponse ou flux ouvert du SDK.

    Raises:
        LLMProviderError: Le fournisseur n'a pas répondu, tentatives comprises.
    """
    limit = call_deadline() if deadline is None else deadline
    failures: List[LLMProviderError] = []

    async def attempt() -> T:
        try:
            async with asyncio.timeout_at(limit):
                return await call()
        except asyncio.CancelledError as exc:
            mark_in_flight(exc)
            raise
        except Exception as exc:
            error = provider_error_from(exc)
            if error is None:
                raise
            failures.append(error)
            raise error from exc

    breaker = get_llm_circuit_breaker(model_name)
    try:
        return await retry_with_backoff(
            partial(breaker.call_async, attempt, opens_stream=deadline is not None) if breaker else attempt
        )
    except CircuitBreakerOpenError as exc:
        logger.warning("Modèle %s suspendu : %s", model_name, exc)
        raise LLMProviderError(
            None, refused=all(failure.refused for failure in failures), provider_detail=str(exc)
        ) from exc
    except LLMProviderError as error:
        # Un refus après une tentative peut-être facturée ne dispense pas de compter celle-ci.
        error.refused = all(failure.refused for failure in failures)
        logger.error(
            "Appel au modèle %s en échec (statut %s, %d tentative(s)) : %s",
            model_name, error.status, len(failures), error.provider_detail,
        )
        raise


async def read_provider_stream(
    model_name: str, stream: AsyncIterator[T], *, deadline: float
) -> AsyncIterator[T]:
    """Rend les événements d'un flux ouvert, sous le délai global de son appel.

    Le disjoncteur du modèle apprend ici l'issue de l'appel ; un flux que l'appelant quitte
    avant la fin ne dit rien de la santé du modèle.

    Args:
        model_name: Modèle appelé, celui passé à ``call_provider``.
        stream: Flux du SDK.
        deadline: Fin du délai global, celle passée à ``call_provider``.

    Yields:
        Les événements du flux.

    Raises:
        LLMProviderError: Délai dépassé ou flux coupé par le fournisseur.
    """
    breaker = get_llm_circuit_breaker(model_name)
    events = aiter(stream)
    while True:
        try:
            # Jamais tenu pendant un ``yield`` : il annulerait la tâche de l'appelant.
            async with asyncio.timeout_at(deadline):
                event = await anext(events)
        except StopAsyncIteration:
            if breaker:
                breaker.record_success()
            return
        except Exception as exc:
            error = provider_error_from(exc)
            if error is None:
                raise
            if breaker:
                breaker.record_failure(error)
            logger.error(
                "Flux du modèle %s interrompu (statut %s) : %s", model_name, error.status, error.provider_detail
            )
            raise error from exc
        yield event
