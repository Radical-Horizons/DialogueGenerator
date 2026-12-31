"""Erreur typée d'un appel au fournisseur LLM.

Les clients la lèvent quand l'appel n'a pas rendu de réponse. Une réponse rendue, donc
facturée, mais inutilisable (tronquée, hors schéma) est une ``UnusableAnswer`` (``core/llm/answers.py``).
"""
from __future__ import annotations

from typing import Any, Optional

import httpx
from openai import APIConnectionError, APIError, APITimeoutError

from core.errors import AuthorFacingError

# Codes d'un échec annoncé dans un flux déjà ouvert, où il n'y a plus de statut HTTP à lire.
_STATUS_OF_FAILURE_CODE = {"rate_limit_exceeded": 429, "server_error": 500, None: 500}

TIMED_OUT_MESSAGE = "Le modèle n'a pas répondu à temps. La demande a pu être facturée."

# Au-delà, attendre ce que demande le fournisseur bloquerait l'auteur (même borne que le SDK OpenAI).
_MAX_RETRY_AFTER_SECONDS = 60.0


class LLMProviderError(AuthorFacingError):
    """Le fournisseur n'a pas rendu de réponse : refus, saturation, panne, délai ou connexion.

    ``str(erreur)`` est une phrase générique à montrer à l'auteur ; une route qui la
    laisse passer répond 429 (saturation) ou 502.

    Attributes:
        status: Statut HTTP rendu par le fournisseur, ``None`` s'il n'a pas répondu.
        retryable: La même demande peut aboutir plus tard ou sur un autre modèle.
        timed_out: Le délai de l'appel est dépassé ; le prompt est parti, donc sans doute facturé.
        refused: Appel refusé avant tout traitement, ou jamais parti : rien n'est facturé.
        recorded: Le client a déjà inscrit cet appel à l'usage : l'appelant ne l'estime pas.
        provider_detail: Message du fournisseur, pour les journaux seulement.
        retry_after: Attente demandée par le fournisseur, en secondes.
    """

    def __init__(
        self,
        status: Optional[int],
        *,
        timed_out: bool = False,
        refused: bool = False,
        recorded: bool = False,
        provider_detail: str = "",
        retry_after: Optional[float] = None,
    ) -> None:
        """Classe l'échec d'après le statut du fournisseur."""
        self.status = status
        self.retryable = status is None or status in (408, 429) or status >= 500
        self.timed_out = timed_out
        self.refused = refused
        self.recorded = recorded
        self.provider_detail = provider_detail
        self.retry_after = retry_after
        # Rien au journal ici : une tentative en échec n'est pas encore une erreur. ``call_provider``
        # journalise l'échec définitif.
        super().__init__(
            self._message(), status_code=429 if status == 429 else 502, code="LLM_PROVIDER_ERROR"
        )

    def _message(self) -> str:
        """Phrase pour l'auteur, sans rien du message du fournisseur."""
        if self.timed_out:
            return TIMED_OUT_MESSAGE
        if self.status == 429:
            return "Le service du modèle est saturé ou son quota est atteint. Réessayer dans un instant."
        if self.retryable:
            return "Le service du modèle est indisponible pour le moment. Réessayer dans un instant."
        return "Le modèle a refusé la demande. Essayer un autre modèle dans les Réglages."

    @property
    def event_code(self) -> str:
        """Code d'un événement ``error`` de génération diffusée, connu du front."""
        return "timeout" if self.timed_out else "api_error"


class AllLLMProvidersUnavailableError(AuthorFacingError):
    """Tous les modèles de la chaîne de repli ont échoué (story 1.16)."""

    def __init__(
        self,
        message: str = "Tous les providers LLM sont indisponibles",
        request_id: Optional[str] = None,
    ) -> None:
        """Garde le message du dernier échec."""
        super().__init__(
            message, status_code=503, code="ALL_LLM_PROVIDERS_UNAVAILABLE", request_id=request_id
        )


def provider_error_from(exc: BaseException) -> Optional[LLMProviderError]:
    """Traduit une erreur de SDK ou de transport.

    Args:
        exc: Erreur levée par un appel au fournisseur.

    Returns:
        L'erreur typée, ou ``None`` si ``exc`` ne vient pas du fournisseur.
    """
    if isinstance(exc, LLMProviderError):
        return exc
    detail = str(exc) or type(exc).__name__
    # Connexion jamais établie : rien n'est parti, ce n'est pas un modèle trop lent.
    unreachable = isinstance(
        exc.__cause__ or exc, (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout)
    )
    if isinstance(exc, (APITimeoutError, httpx.TimeoutException, TimeoutError)) and not unreachable:
        return LLMProviderError(None, timed_out=True, provider_detail=detail)
    if isinstance(exc, (APIConnectionError, httpx.TransportError)):
        return LLMProviderError(None, refused=unreachable, provider_detail=detail)
    # ``response`` pour le SDK OpenAI, ``raw_response`` pour celui de Mistral.
    response = getattr(exc, "response", None) or getattr(exc, "raw_response", None)
    if isinstance(response, httpx.Response):
        return LLMProviderError(
            response.status_code,
            refused=400 <= response.status_code < 500,
            provider_detail=detail,
            retry_after=_retry_after(response),
        )
    if isinstance(exc, APIError):
        return LLMProviderError(_STATUS_OF_FAILURE_CODE.get(exc.code or exc.type, 400), provider_detail=detail)
    return None


def failed_response_error(error: Any, *, billed: bool = False) -> LLMProviderError:
    """Erreur d'une réponse que le fournisseur déclare en échec (``status: failed``).

    Args:
        error: Objet ``error`` de la réponse ou de l'événement (``code``, ``message``).
        billed: La réponse porte son usage, que le client inscrit lui-même.
    """
    code = getattr(error, "code", None)
    return LLMProviderError(
        _STATUS_OF_FAILURE_CODE.get(code, 400),
        recorded=billed,
        provider_detail=f"{code} : {getattr(error, 'message', None) or error}",
    )


def provider_failure(exc: BaseException) -> Optional[LLMProviderError]:
    """Erreur de fournisseur derrière ``exc``, chaîne de repli épuisée comprise.

    Args:
        exc: Erreur remontée d'une génération.

    Returns:
        L'erreur typée (celle du dernier modèle essayé), ou ``None`` pour toute autre erreur.
    """
    if isinstance(exc, AllLLMProvidersUnavailableError):
        cause = exc.__cause__
        return cause if isinstance(cause, LLMProviderError) else LLMProviderError(None)
    return exc if isinstance(exc, LLMProviderError) else None


def _retry_after(response: httpx.Response) -> Optional[float]:
    """Attente demandée par l'en-tête ``Retry-After``, ``None`` si absente ou trop longue."""
    try:
        seconds = float(response.headers.get("retry-after", ""))
    except ValueError:
        return None
    return seconds if 0 < seconds <= _MAX_RETRY_AFTER_SECONDS else None
