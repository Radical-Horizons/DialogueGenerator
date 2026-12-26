"""Service de calcul des prix pour les appels LLM."""
import logging
from copy import deepcopy
from pathlib import Path
from typing import Any, Dict, Optional

from constants import is_production_environment
from services.layered_config import LLM_PRICING_COLLECTIONS, LayeredConfigFile

logger = logging.getLogger(__name__)

# Coefficients du modèle, gardés quand l'admin modifie son prix.
_RATE_KEYS: tuple[str, ...] = ("cached_input_rate", "cache_write_rate", "fast_rate")

# Chemin vers le fichier de configuration des prix
PRICING_CONFIG_PATH = Path(__file__).resolve().parent.parent / "config" / "llm_pricing.json"


class LLMPricingService:
    """Calcule le coût des appels LLM d'après ``config/llm_pricing.json`` et sa surcharge locale.

    Le middleware de budget, le suivi d'usage et l'écran d'administration ont chacun leur
    instance : un tarif enregistré par l'une est relu par les autres dès l'appel suivant.
    """

    def __init__(self, config_path: Optional[Path] = None):
        """Initialise le service de pricing.

        Args:
            config_path: Chemin vers le fichier de configuration des prix.
                        Si None, utilise le chemin par défaut.
        """
        self._file = LayeredConfigFile(config_path or PRICING_CONFIG_PATH, LLM_PRICING_COLLECTIONS)
        self._pricing_config: Dict[str, Any] = {}
        self._stamp: tuple[tuple[int, int] | None, ...] | None = None
        self._refresh()

    def _refresh(self) -> None:
        """Relit la grille si l'un des deux fichiers a changé."""
        stamp = self._file.stamp()
        if stamp == self._stamp:
            return
        self._stamp = stamp
        self._pricing_config = self._file.load()
        if not self._models():
            logger.error("Aucun tarif LLM dans %s", self._file.base_path)

    def _models(self) -> Dict[str, Any]:
        """Tarifs par modèle."""
        models = self._pricing_config.get("models")
        return models if isinstance(models, dict) else {}

    def _save(self, models: Dict[str, Any]) -> None:
        """Enregistre une grille ; en cas d'échec, celle d'avant reste en mémoire et sur disque."""
        self._file.save({**self._pricing_config, "models": models})
        self._stamp = None
        self._refresh()

    def max_reference_cost(self, prompt_tokens: int, completion_tokens: int) -> float:
        """Coût maximal parmi tous les modèles connus (pré-check conservateur).

        Args:
            prompt_tokens: Tokens prompt.
            completion_tokens: Tokens complétion.

        Returns:
            Coût USD maximal théorique sur la grille chargée, ou 0.0 si grille vide.
        """
        self._refresh()
        best = 0.0
        for pricing in self._models().values():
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
        self._refresh()
        return self._models().get(model_name)
    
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
    
    def upsert_model_pricing(
        self,
        model_name: str,
        input_price_per_1M: float,
        output_price_per_1M: float,
        description: Optional[str] = None,
    ) -> None:
        """Crée ou met à jour le tarif d'un modèle dans la surcharge locale.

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

        self._refresh()
        previous = self._models().get(model_name)
        kept = previous if isinstance(previous, dict) else {}
        entry: Dict[str, Any] = {
            "input_price_per_1M": float(input_price_per_1M),
            "output_price_per_1M": float(output_price_per_1M),
            **{key: kept[key] for key in ("description", *_RATE_KEYS) if key in kept},
        }
        if description is not None:
            entry["description"] = description

        self._save({**self._models(), model_name: entry})
        logger.info("Tarif LLM upsert pour %s", model_name)

    def restore_model_pricing(self, model_name: str, previous: Optional[Dict[str, Any]]) -> None:
        """Remet le tarif relevé avant une opération qui n'est pas allée au bout.

        Args:
            model_name: Identifiant API du modèle.
            previous: Tarif d'avant (``get_model_pricing``), ``None`` s'il n'y en avait pas.

        Raises:
            OSError: Si l'écriture du fichier échoue.
        """
        if previous is None:
            self.remove_model_pricing(model_name)
            return
        self._refresh()
        self._save({**self._models(), model_name: deepcopy(previous)})

    def remove_model_pricing(self, model_name: str) -> bool:
        """Supprime le tarif d'un modèle s'il existe.

        Args:
            model_name: Identifiant API du modèle.

        Returns:
            True si une entrée a été supprimée.

        Raises:
            OSError: Si l'écriture du fichier échoue.
        """
        self._refresh()
        if model_name not in self._models():
            return False
        self._save({name: price for name, price in self._models().items() if name != model_name})
        return True
