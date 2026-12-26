"""Token Estimation Service for calculating prompt and completion token counts."""
from __future__ import annotations

import logging
from typing import Optional, Tuple

from constants import ModelNames
from services.context_truncator import ContextTruncator

logger = logging.getLogger(__name__)

# Estimation typique de tokens pour un nœud de dialogue généré (réponse LLM).
DEFAULT_COMPLETION_TOKENS_PER_NODE = 350

#: Raisonnement d'un appel, facturé au prix de la réponse. Ordres de grandeur supposés, aucun niveau n'est
#: calé sur une série : le dépôt n'a que deux relevés (docs/architecture/conversations-ia.md), une réplique
#: de Sol à 0,0226 $, soit environ 740 tokens de sortie en tout, et 184 tokens de raisonnement à l'effort
#: « high » sur une consigne courte. À recaler sur le suivi d'usage.
REASONING_TOKENS_BY_EFFORT: dict[str, int] = {
    "none": 0,
    "low": 100,
    "medium": 200,
    "high": 500,
    "xhigh": 1500,
    "max": 3000,
}
#: Effort de l'API quand la demande n'en donne pas.
_API_DEFAULT_EFFORT = "medium"

#: Intention écrite avant la réplique : 56 à 74 tokens pour les cinq publiées dans
#: docs/Studies/notes-d-intention-2026-12-19.md, plus son champ JSON.
INTENT_NOTE_COMPLETION_TOKENS = 80


def count_prompt_tokens_for_model(
    text: str,
    model_id: str,
    truncator: Optional[ContextTruncator] = None,
) -> int:
    """Compte les tokens d'un prompt brut pour un identifiant de modèle (chemin partagé UI / PromptEngine).

    Mistral : approximation caractères/4 (tokenizer SP hors tiktoken). Autres modèles : ``ContextTruncator``
    (cl100k_base).

    Args:
        text: Texte complet du prompt.
        model_id: Identifiant API du modèle.
        truncator: Tronqueur réutilisable (optionnel).

    Returns:
        Nombre de tokens estimé (0 si texte vide).
    """
    if not text or not str(text).strip():
        return 0
    stripped = str(text).strip()
    mid = (model_id or "").lower()
    if "mistral" in mid:
        return max(1, len(stripped) // 4)
    t = truncator or ContextTruncator()
    return max(1, t.count_tokens(stripped))


def expected_completion_tokens(
    written_tokens: int,
    model_id: str,
    *,
    reasoning_effort: Optional[str] = None,
    max_completion_tokens: Optional[int] = None,
    intent_notes: bool = False,
) -> int:
    """Tokens facturés en sortie pour un appel : texte écrit, note d'intention et raisonnement.

    La longueur maximale des Réglages n'est qu'un plafond (raisonnement compris, comme chez le
    fournisseur) : comptée comme la longueur réelle, elle ferait refuser pour budget un lot qui y tient.

    Args:
        written_tokens: Texte attendu, hors intention et raisonnement.
        model_id: Modèle appelé ; un modèle sans raisonnement n'en paie pas.
        reasoning_effort: Effort demandé, ``None`` pour le défaut de l'API.
        max_completion_tokens: Longueur maximale des Réglages, ``None`` pour celle du modèle.
        intent_notes: Le modèle écrit d'abord son intention.
    """
    expected = written_tokens + (INTENT_NOTE_COMPLETION_TOKENS if intent_notes else 0)
    if ModelNames.is_reasoning_family(model_id):
        effort = ModelNames.sent_reasoning_effort(model_id, reasoning_effort or _API_DEFAULT_EFFORT)
        expected += REASONING_TOKENS_BY_EFFORT[effort]
    return min(expected, max_completion_tokens) if max_completion_tokens else expected


class TokenEstimationService:
    """Estime les tokens (prompt + completion) sans appeler le LLM.

    Réutilise la logique tiktoken / ContextTruncator pour le prompt.
    La completion est estimée par nœud (constante par défaut).
    """

    def __init__(
        self,
        truncator: Optional[ContextTruncator] = None,
        default_completion_tokens: int = DEFAULT_COMPLETION_TOKENS_PER_NODE,
    ) -> None:
        """Initialise le service.

        Args:
            truncator: Tronqueur pour compter les tokens (créé si None).
            default_completion_tokens: Nombre de tokens estimés pour la réponse (un nœud).
        """
        self._truncator = truncator or ContextTruncator()
        self._default_completion_tokens = max(1, default_completion_tokens)

    def estimate_tokens(self, prompt_text: str, model_id: str) -> Tuple[int, int]:
        """Estime les tokens pour un prompt sans appel LLM.

        Pour les modèles OpenAI, utilise tiktoken (cl100k_base).
        Pour les modèles Mistral, tiktoken n'est pas compatible ; on utilise l'approximation
        caractères/4 (précision ±10–15%, suffisante pour une estimation de coût avant génération).

        Args:
            prompt_text: Texte du prompt (contexte + instructions).
            model_id: Identifiant du modèle (détermine la méthode de comptage).

        Returns:
            (prompt_tokens, completion_tokens) estimés.
        """
        if not prompt_text or not prompt_text.strip():
            return (0, self._default_completion_tokens)

        text = prompt_text.strip()
        prompt_tokens = count_prompt_tokens_for_model(text, model_id, self._truncator)
        return (prompt_tokens, self._default_completion_tokens)
