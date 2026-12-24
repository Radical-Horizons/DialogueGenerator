"""Logique de retry avec exponential backoff pour les appels LLM."""
import os
import logging
import asyncio
from typing import Callable, TypeVar, Optional, Any
from functools import wraps

from core.llm.errors import provider_error_from

logger = logging.getLogger(__name__)

T = TypeVar('T')


def is_retryable_error(error: Exception) -> bool:
    """Détermine si le même appel vaut d'être refait tout de suite.

    Saturation (429), panne (5xx) et connexion impossible, oui. Un délai dépassé, non : le
    modèle a déjà eu tout le temps permis et l'appel est sans doute facturé.
    
    Args:
        error: L'exception à vérifier.
        
    Returns:
        True si l'erreur est réessayable, False sinon.
    """
    failure = provider_error_from(error)
    return failure is not None and failure.retryable and not failure.timed_out


def get_retry_config() -> dict:
    """Retourne la configuration de retry depuis les variables d'environnement.
    
    Returns:
        Dictionnaire avec la configuration de retry.
    """
    return {
        "enabled": os.getenv("LLM_RETRY_ENABLED", "true").lower() in ("true", "1", "yes"),
        "max_attempts": int(os.getenv("LLM_RETRY_MAX_ATTEMPTS", "3")),
        "base_delay": float(os.getenv("LLM_RETRY_BASE_DELAY", "1.0"))
    }


async def retry_with_backoff(
    func: Callable[..., Any],
    *args: Any,
    max_attempts: Optional[int] = None,
    base_delay: Optional[float] = None,
    **kwargs: Any
) -> Any:
    """Exécute une fonction avec retry et exponential backoff.

    Une attente plus longue demandée par le fournisseur (``Retry-After``) est respectée.
    
    Args:
        func: La fonction async à exécuter.
        *args: Arguments positionnels pour la fonction.
        max_attempts: Nombre maximum de tentatives (si None, utilise la config).
        base_delay: Délai de base en secondes (si None, utilise la config).
        **kwargs: Arguments nommés pour la fonction.
        
    Returns:
        Résultat de la fonction.
        
    Raises:
        La dernière exception si toutes les tentatives échouent.
    """
    config = get_retry_config()
    
    if not config["enabled"]:
        return await func(*args, **kwargs)
    
    max_attempts = max_attempts or config["max_attempts"]
    base_delay = base_delay or config["base_delay"]
    
    last_exception = None
    
    for attempt in range(1, max_attempts + 1):
        try:
            return await func(*args, **kwargs)
        except Exception as e:
            last_exception = e
            
            # Ne pas retry si l'erreur n'est pas réessayable
            if not is_retryable_error(e):
                logger.debug(f"Erreur non réessayable: {type(e).__name__}. Pas de retry.")
                raise
            
            # Si c'est la dernière tentative, lever l'exception
            if attempt >= max_attempts:
                logger.warning(
                    f"Toutes les tentatives ({max_attempts}) ont échoué. "
                    f"Dernière erreur: {type(e).__name__}: {str(e)}"
                )
                raise
            
            # Calculer le délai avec exponential backoff
            failure = provider_error_from(e)
            asked = failure.retry_after if failure else None
            delay = max(base_delay * (2 ** (attempt - 1)), asked or 0.0)
            
            logger.info(
                f"Tentative {attempt}/{max_attempts} échouée: {type(e).__name__}. "
                f"Retry dans {delay:.2f}s..."
            )
            
            await asyncio.sleep(delay)
    
    # Ne devrait jamais arriver ici, mais au cas où
    if last_exception:
        raise last_exception


def with_retry(
    max_attempts: Optional[int] = None,
    base_delay: Optional[float] = None
):
    """Décorateur pour ajouter retry avec exponential backoff à une fonction async.
    
    Args:
        max_attempts: Nombre maximum de tentatives (si None, utilise la config).
        base_delay: Délai de base en secondes (si None, utilise la config).
        
    Returns:
        Décorateur.
    """
    def decorator(func: Callable[..., Any]) -> Callable[..., Any]:
        @wraps(func)
        async def wrapper(*args: Any, **kwargs: Any) -> Any:
            return await retry_with_backoff(
                func,
                *args,
                max_attempts=max_attempts,
                base_delay=base_delay,
                **kwargs
            )
        return wrapper
    return decorator






