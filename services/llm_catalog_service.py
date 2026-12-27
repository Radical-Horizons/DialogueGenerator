"""Catalogue des modèles et grille de tarifs, modifiés ensemble ou pas du tout.

Les deux vivent dans deux fichiers. Entre les deux écritures, l'ordre choisi ne laisse jamais un
modèle proposé sans tarif : son coût serait compté au plus cher en production, à zéro ailleurs.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any

from services.configuration_service import ConfigurationService
from services.llm_pricing_service import LLMPricingService

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ModelPrice:
    """Tarif d'un modèle, en USD par million de tokens."""

    input_per_1m: float
    output_per_1m: float
    description: str


class LLMCatalogService:
    """Écritures de l'administrateur sur le catalogue des modèles."""

    def __init__(self, config: ConfigurationService, pricing: LLMPricingService) -> None:
        """Réunit les deux fichiers.

        Args:
            config: Catalogue des modèles.
            pricing: Grille de tarifs.
        """
        self._config = config
        self._pricing = pricing

    def save_model(self, entry: dict[str, Any], price: ModelPrice | None) -> dict[str, Any]:
        """Ajoute ou remplace un modèle, avec son tarif s'il est fourni.

        Args:
            entry: Entrée du catalogue, ``api_identifier`` compris.
            price: Nouveau tarif ; ``None`` garde celui en place.

        Returns:
            L'entrée enregistrée.

        Raises:
            OSError: Écriture impossible ; ni le catalogue ni la grille n'ont changé.
        """
        model = entry["api_identifier"]
        previous = self._pricing.get_model_pricing(model)
        if price is not None:
            self._pricing.upsert_model_pricing(
                model_name=model,
                input_price_per_1M=price.input_per_1m,
                output_price_per_1M=price.output_per_1m,
                description=price.description,
            )
        try:
            return self._config.upsert_llm_model(entry)
        except OSError:
            if price is not None:
                self._restore_price(model, previous)
            raise

    def remove_model(self, api_identifier: str) -> bool:
        """Retire un modèle et son tarif.

        Args:
            api_identifier: Identifiant API du modèle.

        Returns:
            Faux si le catalogue ne le contient pas.

        Raises:
            OSError: Écriture impossible ; ni le catalogue ni la grille n'ont changé.
        """
        previous = self._config.get_llm_config()
        if not self._config.remove_llm_model(api_identifier):
            return False
        try:
            self._pricing.remove_model_pricing(api_identifier)
        except OSError:
            # Un échec se journalise dans ``save_llm_config`` ; il ne reste alors qu'un tarif
            # sans modèle, sans effet.
            self._config.save_llm_config(previous)
            raise
        return True

    def _restore_price(self, model: str, previous: dict[str, Any] | None) -> None:
        try:
            self._pricing.restore_model_pricing(model, previous)
        except OSError as error:
            logger.error("Tarif de %s non remis à sa valeur d'avant : %s", model, error)
