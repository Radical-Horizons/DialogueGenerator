"""Conversion des coûts LLM pour l'affichage : les prix et le budget sont en dollars."""
import numbers
from typing import Any, Final

#: Taux USD → EUR de tous les coûts affichés (à mettre à jour périodiquement, voir la note de
#: ``config/llm_pricing.json``). Seule valeur du serveur ; le front reçoit des euros.
USD_TO_EUR_RATE: Final[float] = 0.92


def usd_to_eur(cost_usd: float) -> float:
    """Coût affiché, en euros au millionième."""
    return round(cost_usd * USD_TO_EUR_RATE, 6)


def as_float(value: Any) -> float:
    """Coût numérique, 0 pour tout ce qui n'en est pas un (mocks compris)."""
    if isinstance(value, numbers.Real) and not isinstance(value, bool):
        return float(value)
    return 0.0
