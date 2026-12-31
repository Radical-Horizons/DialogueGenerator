"""Conversion des coûts LLM en euros.

Les fournisseurs facturent en dollars : prix et dépenses se rangent dans cette monnaie. Tout ce que
l'auteur lit ou saisit, quotas compris, est en euros.
"""
from typing import Final

#: Cours du 2026-12-17 (1 EUR = 1,0711 USD, Banca d'Italia), à revoir de temps en temps. Fixe : un
#: cours du jour ferait bouger les dépenses déjà affichées. Même valeur dans
#: ``frontend/src/utils/formatCurrency.ts`` (``tests/services/test_llm_cost_estimation.py``).
USD_TO_EUR_RATE: Final[float] = 0.934


def usd_to_eur(cost_usd: float) -> float:
    """Coût affiché, en euros au millionième."""
    return round(cost_usd * USD_TO_EUR_RATE, 6)
