"""Service de gouvernance des coûts LLM."""
import logging
from datetime import datetime
from typing import Any, Dict, Optional

from constants import Defaults
from services.llm_cost_estimation import USD_TO_EUR_RATE
from services.repositories.cost_budget_repository import (
    ICostBudgetRepository,
    own_quota,
    spent_in_month,
)
from services.repositories.sqlite.team_settings_repository import TeamSettingsRepository

logger = logging.getLogger(__name__)


class CostGovernanceService:
    """Service pour gérer les budgets LLM et vérifier les limites.
    
    Gère les soft warnings (90%) et hard blocks (100%) pour protéger
    contre les dépassements de budget. Quotas et montants rendus en euros ; les dépenses entrent et se
    rangent en dollars, comme les fournisseurs les facturent.
    """
    
    def __init__(
        self,
        repository: ICostBudgetRepository,
        team_settings: Optional[TeamSettingsRepository] = None,
    ):
        """Initialise le service de cost governance.
        
        Args:
            repository: Repository pour stocker et récupérer les budgets.
            team_settings: Réglages de l'équipe, d'où vient le quota commun. À fournir partout où un
                budget se lit ou se vérifie ; inutile pour seulement inscrire une dépense.
        """
        self.repository = repository
        self._team_settings = team_settings
        logger.info("CostGovernanceService initialisé")

    def _budget_for_month(self, user_id: str, month: str) -> Dict[str, Any]:
        """Budget du compte pour ce mois, sans rien écrire.

        Lire suffit : un nouveau mois ne s'enregistre qu'avec sa première dépense ou un
        changement de quota. Remettre la dépense à zéro ici effacerait celle qu'une
        génération en parallèle vient d'ajouter.

        Args:
            user_id: ID de l'utilisateur.
            month: Mois au format "YYYY-MM".

        Returns:
            Dictionnaire avec les clés: amount, quota, team_quota (en euros), own_quota.
        """
        stored = self.repository.get_stored_budget(user_id)
        own = own_quota(stored)
        team = self.get_team_quota()
        return {
            "amount": spent_in_month(stored, month) * USD_TO_EUR_RATE,
            "quota": team if own is None else own,
            "own_quota": own is not None,
            "team_quota": team,
        }

    def get_team_quota(self) -> float:
        """Quota mensuel (euros) des comptes sans quota propre."""
        stored = self._team_settings.get_monthly_quota() if self._team_settings else None
        return float(Defaults.DEFAULT_MONTHLY_LLM_QUOTA_EUR) if stored is None else stored

    def update_team_quota(self, new_quota: float) -> None:
        """Change le quota des comptes sans quota propre, mois en cours compris.

        Args:
            new_quota: Nouveau quota mensuel en euros (0 : aucun plafond).

        Raises:
            RuntimeError: Service créé sans les réglages de l'équipe.
        """
        if self._team_settings is None:
            raise RuntimeError("Réglages de l'équipe absents : quota commun non enregistré.")
        self._team_settings.set_monthly_quota(new_quota)
        logger.info("Quota mensuel de l'équipe : %.2f €", new_quota)
    
    def check_budget(
        self,
        user_id: str,
        estimated_cost: float
    ) -> Dict[str, Any]:
        """Vérifie si le budget permet une génération.
        
        Args:
            user_id: ID de l'utilisateur.
            estimated_cost: Coût estimé de la génération, en USD.
            
        Returns:
            Dictionnaire avec:
            - allowed: bool - True si génération autorisée, False si bloquée
            - percentage: float - Pourcentage du budget utilisé (0-100+)
            - warning: Optional[str] - Message d'avertissement si applicable
        """
        current_month = datetime.now().strftime("%Y-%m")
        
        budget = self._budget_for_month(user_id, current_month)
        quota = budget["quota"]
        amount = budget["amount"]

        # Quota <= 0 : pas de plafond mensuel (illimité pour l'usage courant)
        if quota <= 0.0:
            return {"allowed": True, "percentage": 0.0, "warning": None}

        # Calculer le nouveau montant après génération
        new_amount = amount + estimated_cost * USD_TO_EUR_RATE

        percentage = (new_amount / quota) * 100.0
        
        # Hard block à 100%
        if new_amount >= quota and quota > 0:
            return {
                "allowed": False,
                "percentage": percentage,
                "warning": f"Budget dépassé ({percentage:.1f}%) : attendre le mois prochain ou demander à l'administrateur de relever le quota"
            }
        
        # Soft warning à 90%
        if percentage >= 90.0 and quota > 0:
            remaining = f"{quota - new_amount:.2f}".replace(".", ",")
            return {
                "allowed": True,
                "percentage": percentage,
                "warning": f"Budget atteint à {percentage:.1f}% — {remaining} € restants"
            }
        
        # Pas de warning
        return {
            "allowed": True,
            "percentage": percentage,
            "warning": None
        }
    
    def get_budget_status(self, user_id: str) -> Dict[str, Any]:
        """Récupère le statut du budget actuel.
        
        Args:
            user_id: ID de l'utilisateur.
            
        Returns:
            Dictionnaire avec: quota, amount, percentage, remaining, own_quota (faux : le compte
            suit l'équipe), team_quota
        """
        current_month = datetime.now().strftime("%Y-%m")
        budget = self._budget_for_month(user_id, current_month)
        quota = budget["quota"]
        amount = budget["amount"]
        
        if quota == 0.0:
            percentage = 0.0
        else:
            percentage = min(100.0, (amount / quota) * 100.0)
        
        remaining = max(0.0, quota - amount)
        
        return {
            "quota": quota,
            "amount": amount,
            "percentage": percentage,
            "remaining": remaining,
            "own_quota": budget["own_quota"],
            "team_quota": budget["team_quota"],
        }
    
    def update_budget(self, user_id: str, cost: float) -> None:
        """Met à jour le budget après une génération.
        
        Args:
            user_id: ID de l'utilisateur.
            cost: Coût réel de la génération, en USD.
        """
        current_month = datetime.now().strftime("%Y-%m")
        new_amount = self.repository.add_cost(user_id, current_month, cost)
        logger.debug(f"Budget mis à jour pour {user_id}: {new_amount:.2f} USD")

    def update_quota(self, user_id: str, new_quota: Optional[float]) -> None:
        """Met à jour le quota mensuel.
        
        Args:
            user_id: ID de l'utilisateur.
            new_quota: Nouveau quota mensuel en euros, ou None pour suivre celui de l'équipe.
        """
        current_month = datetime.now().strftime("%Y-%m")
        self.repository.set_quota(user_id, current_month, new_quota)
        logger.debug("Quota mis à jour pour %s: %s €", user_id, new_quota)
