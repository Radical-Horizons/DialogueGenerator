"""Service de calcul des prix pour les appels LLM."""
import json
import logging
from datetime import date
from pathlib import Path
from typing import Any, Dict, Optional

from constants import is_production_environment

logger = logging.getLogger(__name__)

# Coefficients du cache de prompt, gardés quand l'admin modifie le prix d'un modèle.
_CACHE_RATE_KEYS: tuple[str, ...] = ("cached_input_rate", "cache_write_rate")

# Chemin vers le fichier de configuration des prix
PRICING_CONFIG_PATH = Path(__file__).resolve().parent.parent / "config" / "llm_pricing.json"


class LLMPricingService:
    """Service pour calculer les coûts des appels LLM basés sur les modèles.
    
    Charge les tarifs depuis config/llm_pricing.json et calcule les coûts
    en fonction du nombre de tokens (input/output).
    """
    
    def __init__(self, config_path: Optional[Path] = None):
        """Initialise le service de pricing.
        
        Args:
            config_path: Chemin vers le fichier de configuration des prix.
                        Si None, utilise le chemin par défaut.
        """
        self.config_path = config_path or PRICING_CONFIG_PATH
        self._pricing_config: Optional[Dict] = None
        self._load_config()
    
    def _load_config(self) -> None:
        """Charge la configuration des prix depuis le fichier JSON.
        
        Raises:
            FileNotFoundError: Si le fichier de configuration n'existe pas.
            json.JSONDecodeError: Si le fichier JSON est invalide.
        """
        try:
            with open(self.config_path, 'r', encoding='utf-8') as f:
                self._pricing_config = json.load(f)
            logger.info(f"Configuration des prix LLM chargée depuis {self.config_path}")
        except FileNotFoundError:
            logger.error(f"Fichier de configuration des prix introuvable: {self.config_path}")
            self._pricing_config = {}
        except json.JSONDecodeError as e:
            logger.error(f"Erreur de décodage JSON dans {self.config_path}: {e}")
            self._pricing_config = {}
    
    def max_reference_cost(self, prompt_tokens: int, completion_tokens: int) -> float:
        """Coût maximal parmi tous les modèles connus (pré-check conservateur).

        Args:
            prompt_tokens: Tokens prompt.
            completion_tokens: Tokens complétion.

        Returns:
            Coût USD maximal théorique sur la grille chargée, ou 0.0 si grille vide.
        """
        if not self._pricing_config:
            return 0.0
        models = self._pricing_config.get("models", {})
        if not isinstance(models, dict) or not models:
            return 0.0
        best = 0.0
        for _name, pricing in models.items():
            if not isinstance(pricing, dict):
                continue
            inp = float(pricing.get("input_price_per_1M", 0.0) or 0.0)
            out = float(pricing.get("output_price_per_1M", 0.0) or 0.0)
            c = (prompt_tokens / 1_000_000) * inp + (completion_tokens / 1_000_000) * out
            best = max(best, c)
        return best

    def get_model_pricing(self, model_name: str) -> Optional[Dict[str, float]]:
        """Récupère les tarifs pour un modèle donné.
        
        Args:
            model_name: Nom du modèle (ex: gpt-4o, gpt-4-turbo).
            
        Returns:
            Dictionnaire avec 'input_price_per_1M' et 'output_price_per_1M',
            ou None si le modèle n'est pas trouvé.
        """
        if not self._pricing_config:
            return None
        
        models = self._pricing_config.get("models", {})
        return models.get(model_name)
    
    def calculate_cost(
        self,
        model_name: str,
        prompt_tokens: int,
        completion_tokens: int,
        cached_tokens: int = 0,
        cache_write_tokens: int = 0,
        service_tier: Optional[str] = None,
    ) -> float:
        """Calcule le coût estimé d'un appel LLM.

        Args:
            model_name: Nom du modèle utilisé.
            prompt_tokens: Nombre de tokens dans le prompt (input), cache compris.
            completion_tokens: Nombre de tokens dans la réponse (output).
            cached_tokens: Part de ``prompt_tokens`` relue depuis le cache.
            cache_write_tokens: Part de ``prompt_tokens`` écrite en cache.
            service_tier: Palier servi ; ``fast`` applique ``fast_rate`` à tous les prix du modèle.

        Returns:
            Coût estimé en USD. Retourne 0.0 si le modèle n'est pas trouvé.
        """
        pricing = self.get_model_pricing(model_name)

        if not pricing:
            logger.warning(
                "Modèle %r non trouvé dans la configuration des prix.",
                model_name,
            )
            if is_production_environment():
                conservative = self.max_reference_cost(prompt_tokens, completion_tokens)
                logger.warning(
                    "Production: utilisation du coût de référence maximal (conservateur): %.6f USD",
                    conservative,
                )
                return conservative
            return 0.0
        
        input_price_per_1M = pricing.get("input_price_per_1M", 0.0)
        output_price_per_1M = pricing.get("output_price_per_1M", 0.0)
        # Coefficients du prix d'entrée (doc OpenAI prompt caching) ; 1,0 sans tarif de cache.
        cached_price_per_1M = input_price_per_1M * pricing.get("cached_input_rate", 1.0)
        write_price_per_1M = input_price_per_1M * pricing.get("cache_write_rate", 1.0)

        # Lecture et écriture de cache sont des parts de prompt_tokens, à leur propre tarif.
        cached = max(0, min(cached_tokens, prompt_tokens))
        written = max(0, min(cache_write_tokens, prompt_tokens - cached))
        ordinary = prompt_tokens - cached - written
        input_cost = (
            ordinary * input_price_per_1M
            + cached * cached_price_per_1M
            + written * write_price_per_1M
        ) / 1_000_000
        output_cost = (completion_tokens / 1_000_000) * output_price_per_1M
        
        total_cost = input_cost + output_cost
        if service_tier == "fast":
            total_cost *= pricing.get("fast_rate", 1.0)
        
        logger.debug(
            f"Calcul coût pour {model_name}: "
            f"{prompt_tokens} input tokens + {completion_tokens} output tokens = "
            f"${total_cost:.6f}"
        )
        
        return total_cost
    
    def reload_config(self) -> None:
        """Recharge la configuration des prix depuis le fichier.
        
        Utile pour mettre à jour les prix sans redémarrer l'application.
        """
        self._load_config()
        logger.info("Configuration des prix LLM rechargée")

    def upsert_model_pricing(
        self,
        model_name: str,
        input_price_per_1M: float,
        output_price_per_1M: float,
        description: Optional[str] = None,
    ) -> None:
        """Crée ou met à jour le tarif d'un modèle dans ``llm_pricing.json``.

        Args:
            model_name: Identifiant API du modèle.
            input_price_per_1M: Prix USD / million tokens input.
            output_price_per_1M: Prix USD / million tokens output.
            description: Description optionnelle.

        Raises:
            ValueError: Si ``model_name`` est vide.
            OSError: Si l'écriture du fichier échoue.
        """
        if not model_name or not str(model_name).strip():
            raise ValueError("model_name requis pour upsert_model_pricing")

        if self._pricing_config is None:
            self._pricing_config = {"models": {}}

        models = self._pricing_config.setdefault("models", {})
        if not isinstance(models, dict):
            models = {}
            self._pricing_config["models"] = models

        entry: Dict[str, Any] = {
            "input_price_per_1M": float(input_price_per_1M),
            "output_price_per_1M": float(output_price_per_1M),
        }
        if description is not None:
            entry["description"] = description
        elif isinstance(models.get(model_name), dict) and "description" in models[model_name]:
            entry["description"] = models[model_name]["description"]
        previous = models.get(model_name)
        if isinstance(previous, dict):
            for rate_key in _CACHE_RATE_KEYS:
                if rate_key in previous:
                    entry[rate_key] = previous[rate_key]

        models[model_name] = entry
        self._pricing_config["last_updated"] = date.today().isoformat()

        with open(self.config_path, "w", encoding="utf-8") as handle:
            json.dump(self._pricing_config, handle, indent=2, ensure_ascii=False)
            handle.write("\n")
        self.reload_config()
        logger.info("Tarif LLM upsert pour %s", model_name)

    def remove_model_pricing(self, model_name: str) -> bool:
        """Supprime le tarif d'un modèle s'il existe.

        Args:
            model_name: Identifiant API du modèle.

        Returns:
            True si une entrée a été supprimée.
        """
        if not self._pricing_config:
            return False
        models = self._pricing_config.get("models", {})
        if not isinstance(models, dict) or model_name not in models:
            return False
        del models[model_name]
        with open(self.config_path, "w", encoding="utf-8") as handle:
            json.dump(self._pricing_config, handle, indent=2, ensure_ascii=False)
            handle.write("\n")
        self.reload_config()
        return True

