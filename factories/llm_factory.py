import os
import logging
from typing import Any, Callable, List, Optional

from core.llm.llm_client import ILLMClient, DummyLLMClient
from core.llm.openai.client import OpenAIClient
from core.llm.mistral_client import MistralClient
from core.llm.openrouter_client import OpenRouterClient
from core.llm.fallback_client import FallbackLLMClient
from constants import ModelNames

logger = logging.getLogger(__name__)


class UnknownLLMModelError(ValueError):
    """Le modèle demandé n'est pas, ou plus, au catalogue."""


def require_known_model(model_id: str, available_models: Any) -> None:
    """Refuse un modèle absent du catalogue.

    Sans ce refus, ``create_client`` rendrait un ``DummyLLMClient`` et l'auteur recevrait du
    texte factice sans le savoir. Un catalogue vide ne permet pas de trancher : rien n'est refusé.

    Args:
        model_id: Modèle demandé.
        available_models: Catalogue de ``llm_config.json``.

    Raises:
        UnknownLLMModelError: Modèle absent du catalogue.
    """
    if model_id == "dummy" or not isinstance(available_models, list) or not available_models:
        return
    wanted = ModelNames.normalize_model_id(model_id)
    if not any(
        wanted in (model.get("api_identifier"), model.get("model_identifier"))
        for model in available_models
    ):
        raise UnknownLLMModelError(
            f"Le modèle « {model_id} » n'est plus au catalogue. Choisissez-en un autre."
        )


# Valeur utilisée en CI (`.github/workflows/ci.yml`, `docs/deployment/CI.md`) pour satisfaire
# les checks « clé présente » sans appeler l'API OpenAI.
_KNOWN_PLACEHOLDER_API_KEYS: frozenset[str] = frozenset({"sk-dummy"})


def _is_placeholder_llm_api_key(api_key: Optional[str]) -> bool:
    """Indique si la clé doit être ignorée (vide ou jeton factice CI / dev).

    Args:
        api_key: Valeur lue depuis la variable d'environnement configurée.

    Returns:
        True si aucun appel réel au fournisseur ne doit être fait avec cette valeur.
    """
    if api_key is None:
        return True
    stripped = str(api_key).strip()
    if not stripped:
        return True
    return stripped.lower() in _KNOWN_PLACEHOLDER_API_KEYS


def _find_model(model_id: str, available_models: list[dict]) -> Optional[dict]:
    """Entrée du catalogue pour ce modèle (``model_identifier`` : anciens catalogues)."""
    return next(
        (
            model
            for model in available_models
            if model_id in (model.get("api_identifier"), model.get("model_identifier"))
        ),
        None,
    )


def _model_settings(model_id: str, model: dict, config: dict) -> dict:
    """Réglages globaux, avec le modèle demandé et ceux que son entrée du catalogue remplace."""
    parameters = model.get("parameters") or {}
    settings = {**config, "default_model": model_id}
    if "default_temperature" in parameters:
        settings["temperature"] = parameters["default_temperature"]
    if "max_tokens" in parameters:
        settings["max_tokens"] = parameters["max_tokens"]
    return settings


class LLMClientFactory:
    @staticmethod
    def create_client(
        model_id: str,
        config: dict,
        available_models: list[dict],
        usage_service: Optional[Any] = None,
        request_id: Optional[str] = None,
        endpoint: Optional[str] = None
    ) -> ILLMClient:
        """Client du fournisseur de ce modèle, ou client factice quand rien ne peut être appelé.

        Args:
            model_id: Modèle demandé (``dummy`` : client factice).
            config: Configuration globale des LLM (``llm_config.json``), qui nomme les variables
                d'environnement des clés.
            available_models: Catalogue.
            usage_service: Suivi d'usage.
            request_id: Requête à laquelle rattacher l'usage.
            endpoint: Libellé d'usage.

        Returns:
            ``DummyLLMClient`` pour un modèle hors catalogue ou une clé OpenAI ou Mistral absente :
            l'application se développe sans clé.

        Raises:
            ValueError: Clé OpenRouter absente : ses modèles se choisissent, ils ne sont jamais le défaut.
        """
        if model_id == "dummy":
            return DummyLLMClient()

        known_id = ModelNames.normalize_model_id(model_id)
        if known_id != model_id:
            logger.warning("Modèle déprécié « %s » : « %s » le remplace.", model_id, known_id)
        model = _find_model(known_id, available_models)
        if model is None:
            logger.warning("Modèle « %s » hors catalogue : client factice.", known_id)
            return DummyLLMClient()

        client_class: Callable[..., ILLMClient]
        match model.get("client_type", "openai"):
            case "openai":
                client_class, key_variable = OpenAIClient, config.get("api_key_env_var")
            case "mistral":
                client_class, key_variable = MistralClient, config.get("mistral_api_key_env_var")
            case "openrouter":
                client_class = OpenRouterClient
                key_variable = config.get("openrouter_api_key_env_var") or "OPENROUTER_API_KEY"
            case unknown:
                logger.warning("Fournisseur inconnu « %s » pour « %s » : client factice.", unknown, known_id)
                return DummyLLMClient()

        api_key = os.getenv(key_variable) if key_variable else None
        if _is_placeholder_llm_api_key(api_key):
            if client_class is OpenRouterClient:
                raise ValueError(
                    f"OPENROUTER_API_KEY manquante (variable: {key_variable}). "
                    "Impossible d'utiliser un modèle OpenRouter."
                )
            logger.warning("Clé absente ou factice (%s) pour « %s » : client factice.", key_variable, known_id)
            return DummyLLMClient()

        return client_class(
            api_key=api_key,
            config=_model_settings(known_id, model, config),
            usage_service=usage_service,
            request_id=request_id,
            endpoint=endpoint,
        )

    @staticmethod
    def create_client_with_fallback(
        primary_model_id: str,
        fallback_model_ids: List[str],
        config: dict,
        available_models: list,
        usage_service: Optional[Any] = None,
        request_id: Optional[str] = None,
        endpoint: Optional[str] = None,
    ) -> ILLMClient:
        """Crée un client avec chaîne de fallback (primary + fallbacks).

        Si fallback_model_ids est vide, retourne un client simple pour primary_model_id.
        Sinon retourne un FallbackLLMClient qui essaie primary puis chaque fallback.
        """
        chain = [primary_model_id] + [m for m in fallback_model_ids if m != primary_model_id]
        if len(chain) < 2:
            return LLMClientFactory.create_client(
                model_id=primary_model_id,
                config=config,
                available_models=available_models,
                usage_service=usage_service,
                request_id=request_id,
                endpoint=endpoint,
            )
        return FallbackLLMClient(
            model_ids=chain,
            create_client_fn=LLMClientFactory.create_client,
            create_client_kwargs={
                "config": config,
                "available_models": available_models,
                "endpoint": endpoint,
            },
            usage_service=usage_service,
            request_id=request_id,
        ) 

def create_llm_client_with_configured_fallback(
    model_identifier: str,
    config_service: Any,
    usage_service: Optional[Any],
    request_id: Optional[str],
    endpoint: Optional[str] = None,
) -> ILLMClient:
    """Client LLM avec la chaîne de repli configurée quand le modèle en est la tête.

    Args:
        model_identifier: Identifiant du modèle principal demandé.
        config_service: Configuration LLM (``get_llm_fallback_chain``, ``get_llm_config``,
            ``get_available_llm_models``).
        usage_service: Suivi d'usage partagé (coût, budget, provenance).
        request_id: ID de la requête pour le tracking.
        endpoint: Libellé d'usage (ex. ``ai_conversation``).

    Returns:
        ``FallbackLLMClient`` si ``fallback_chain`` commence par ce modèle, sinon un client simple.

    Raises:
        UnknownLLMModelError: Modèle absent du catalogue.
    """
    require_known_model(model_identifier, config_service.get_available_llm_models())
    fallback_chain = config_service.get_llm_fallback_chain()
    if not isinstance(fallback_chain, list):
        fallback_chain = []
    if len(fallback_chain) >= 2 and fallback_chain[0] == model_identifier:
        return LLMClientFactory.create_client_with_fallback(
            primary_model_id=model_identifier,
            fallback_model_ids=fallback_chain[1:],
            config=config_service.get_llm_config(),
            available_models=config_service.get_available_llm_models(),
            usage_service=usage_service,
            request_id=request_id,
            endpoint=endpoint,
        )
    return LLMClientFactory.create_client(
        model_id=model_identifier,
        config=config_service.get_llm_config(),
        available_models=config_service.get_available_llm_models(),
        usage_service=usage_service,
        request_id=request_id,
        endpoint=endpoint,
    )
