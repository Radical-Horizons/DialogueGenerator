"""Conversion des coûts LLM pour l'affichage : les prix et le budget sont en dollars."""
from typing import Final

#: Taux USD → EUR de tous les coûts affichés (à mettre à jour périodiquement, voir la note de
#: ``config/llm_pricing.json``). Seule valeur du serveur ; le front reçoit des euros.
USD_TO_EUR_RATE: Final[float] = 0.92
