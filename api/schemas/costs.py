"""Schémas Pydantic pour les endpoints de cost governance."""
from pydantic import BaseModel, Field, ConfigDict


class BudgetResponse(BaseModel):
    """Schéma de réponse pour le budget actuel."""
    quota: float = Field(..., ge=0.0, description="Quota mensuel en USD")
    amount: float = Field(..., ge=0.0, description="Montant dépensé en USD")
    percentage: float = Field(..., ge=0.0, le=100.0, description="Pourcentage du budget utilisé (0-100)")
    remaining: float = Field(..., ge=0.0, description="Montant restant en USD")
    
    model_config = ConfigDict()


class AccountBudgetResponse(BudgetResponse):
    """Budget du mois d'un compte, pour l'administrateur."""
    username: str = Field(..., description="Compte à qui ce budget appartient")


class UpdateBudgetRequest(BaseModel):
    """Schéma de requête pour mettre à jour le quota budget."""
    quota: float = Field(..., ge=0.0, description="Nouveau quota mensuel en USD")
    username: str | None = Field(
        default=None, description="Compte visé ; celui de l'administrateur si absent"
    )
    
    model_config = ConfigDict()
