"""Circuit breaker pour les appels LLM."""
import os
import logging
import time
from typing import Callable, Dict, TypeVar, Optional, Any
from enum import Enum

from core.llm.errors import provider_error_from

logger = logging.getLogger(__name__)

T = TypeVar('T')


class CircuitState(Enum):
    """État du circuit breaker."""
    CLOSED = "closed"  # Circuit fermé, appels autorisés
    OPEN = "open"      # Circuit ouvert, appels bloqués
    HALF_OPEN = "half_open"  # Circuit à moitié ouvert, test en cours


class CircuitBreaker:
    """Circuit breaker pour protéger contre les appels répétés en cas d'erreurs.
    
    Le circuit breaker s'ouvre après un certain nombre d'échecs consécutifs,
    bloquant les appels pendant un délai, puis passant en half-open pour tester
    si le service est de nouveau disponible.

    Seuls comptent les échecs qui disent quelque chose du service : saturation (429), panne
    (5xx), délai dépassé, connexion impossible. Une demande refusée (400) n'en dit rien.
    """
    
    def __init__(
        self,
        failure_threshold: int = 5,
        timeout: float = 60.0,
        name: str = "llm_circuit"
    ):
        """Initialise le circuit breaker.
        
        Args:
            failure_threshold: Nombre d'échecs consécutifs avant ouverture.
            timeout: Délai en secondes avant tentative de réouverture (half-open).
            name: Nom du circuit breaker (pour le logging).
        """
        self.failure_threshold = failure_threshold
        self.timeout = timeout
        self.name = name
        
        self.state = CircuitState.CLOSED
        self.failure_count = 0
        self.last_failure_time: Optional[float] = None
        self.success_count = 0  # Pour half-open
        
    def call(self, func: Callable[..., Any], *args: Any, **kwargs: Any) -> Any:
        """Exécute une fonction avec protection du circuit breaker.
        
        Args:
            func: La fonction à exécuter.
            *args: Arguments positionnels.
            **kwargs: Arguments nommés.
            
        Returns:
            Résultat de la fonction.
            
        Raises:
            CircuitBreakerOpenError: Si le circuit est ouvert.
            L'exception de la fonction si elle échoue.
        """
        # Vérifier l'état du circuit
        if self.state == CircuitState.OPEN:
            # Vérifier si on peut passer en half-open
            if self.last_failure_time and (time.time() - self.last_failure_time) >= self.timeout:
                logger.info(f"Circuit breaker '{self.name}' passe en HALF_OPEN pour test")
                self.state = CircuitState.HALF_OPEN
                self.success_count = 0
            else:
                raise CircuitBreakerOpenError(
                    f"Circuit breaker '{self.name}' est ouvert. "
                    f"Attendre {self.timeout - (time.time() - self.last_failure_time):.1f}s avant retry."
                )
        
        # Exécuter la fonction
        try:
            result = func(*args, **kwargs)
            
            # Succès
            self.record_success()
            return result
            
        except Exception as e:
            # Échec
            self.record_failure(e)
            raise
    
    async def call_async(
        self, func: Callable[..., Any], *args: Any, opens_stream: bool = False, **kwargs: Any
    ) -> Any:
        """Exécute une fonction async avec protection du circuit breaker.
        
        Args:
            func: La fonction async à exécuter.
            *args: Arguments positionnels.
            opens_stream: ``func`` ouvre un flux : sa réussite ne se note qu'à la fin de la
                lecture, par ``record_success``.
            **kwargs: Arguments nommés.
            
        Returns:
            Résultat de la fonction.
            
        Raises:
            CircuitBreakerOpenError: Si le circuit est ouvert.
            L'exception de la fonction si elle échoue.
        """
        # Vérifier l'état du circuit
        if self.state == CircuitState.OPEN:
            # Vérifier si on peut passer en half-open
            if self.last_failure_time and (time.time() - self.last_failure_time) >= self.timeout:
                logger.info(f"Circuit breaker '{self.name}' passe en HALF_OPEN pour test")
                self.state = CircuitState.HALF_OPEN
                self.success_count = 0
            else:
                raise CircuitBreakerOpenError(
                    f"Circuit breaker '{self.name}' est ouvert. "
                    f"Attendre {self.timeout - (time.time() - self.last_failure_time):.1f}s avant retry."
                )
        
        # Exécuter la fonction
        try:
            result = await func(*args, **kwargs)
            
            # Succès
            if not opens_stream:
                self.record_success()
            return result
            
        except Exception as e:
            # Échec
            self.record_failure(e)
            raise
    
    def record_success(self) -> None:
        """Note un succès.

        Circuit ouvert, la réussite d'un appel parti avant l'ouverture ne le referme pas.
        """
        if self.state == CircuitState.HALF_OPEN:
            self.success_count += 1
            # Si plusieurs succès consécutifs en half-open, fermer le circuit
            if self.success_count >= 2:  # Besoin de 2 succès pour fermer
                logger.info(f"Circuit breaker '{self.name}' se FERME (succès consécutifs)")
                self.state = CircuitState.CLOSED
                self.failure_count = 0
                self.last_failure_time = None
        elif self.state == CircuitState.CLOSED:
            # Réinitialiser le compteur d'échecs en cas de succès
            self.failure_count = 0
            self.last_failure_time = None
    
    def record_failure(self, error: Exception) -> None:
        """Note un échec.

        Args:
            error: Erreur de l'appel ; ignorée si elle ne vient pas de l'état du service.
        """
        failure = provider_error_from(error)
        if failure is None or not failure.retryable:
            return
        self.failure_count += 1
        self.last_failure_time = time.time()
        
        if self.state == CircuitState.HALF_OPEN:
            # En half-open, un échec réouvre immédiatement
            logger.warning(f"Circuit breaker '{self.name}' se RÉOUVRE (échec en half-open)")
            self.state = CircuitState.OPEN
        elif self.failure_count >= self.failure_threshold:
            # Trop d'échecs, ouvrir le circuit
            logger.warning(
                f"Circuit breaker '{self.name}' s'OUVRE "
                f"({self.failure_count} échecs consécutifs >= {self.failure_threshold})"
            )
            self.state = CircuitState.OPEN
    
    def reset(self) -> None:
        """Réinitialise le circuit breaker."""
        logger.info(f"Circuit breaker '{self.name}' réinitialisé")
        self.state = CircuitState.CLOSED
        self.failure_count = 0
        self.last_failure_time = None
        self.success_count = 0
    
    def get_state(self) -> dict:
        """Retourne l'état actuel du circuit breaker.
        
        Returns:
            Dictionnaire avec l'état du circuit breaker.
        """
        return {
            "state": self.state.value,
            "failure_count": self.failure_count,
            "last_failure_time": self.last_failure_time,
            "failure_threshold": self.failure_threshold,
            "timeout": self.timeout
        }


class CircuitBreakerOpenError(Exception):
    """Exception levée lorsque le circuit breaker est ouvert."""
    pass


# Un disjoncteur par modèle : la panne de l'un ne doit pas bloquer son modèle de repli.
_llm_circuit_breakers: Dict[str, CircuitBreaker] = {}


def get_llm_circuit_breaker(model_name: str) -> Optional[CircuitBreaker]:
    """Retourne le circuit breaker d'un modèle, partagé par tous ses clients.

    Args:
        model_name: Modèle appelé.
    
    Returns:
        Instance de CircuitBreaker ou None si désactivé.
    """
    enabled = os.getenv("LLM_CIRCUIT_BREAKER_ENABLED", "true").lower() in ("true", "1", "yes")
    
    if not enabled:
        return None
    
    if model_name not in _llm_circuit_breakers:
        failure_threshold = int(os.getenv("LLM_CIRCUIT_BREAKER_FAILURE_THRESHOLD", "5"))
        timeout = float(os.getenv("LLM_CIRCUIT_BREAKER_TIMEOUT", "60.0"))
        
        _llm_circuit_breakers[model_name] = CircuitBreaker(
            failure_threshold=failure_threshold,
            timeout=timeout,
            name=model_name
        )
        
        logger.info(
            f"Circuit breaker LLM initialisé ({model_name}): "
            f"threshold={failure_threshold}, timeout={timeout}s"
        )
    
    return _llm_circuit_breakers[model_name]






