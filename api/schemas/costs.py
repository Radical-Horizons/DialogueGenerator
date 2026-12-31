"""Schémas Pydantic pour les endpoints de cost governance."""
from pydantic import BaseModel, Field, ConfigDict


class BudgetResponse(BaseModel):
    """Schéma de réponse pour le budget actuel."""
    quota: float = Field(..., ge=0.0, description="Quota mensuel en euros")
    amount: float = Field(..., ge=0.0, description="Montant dépensé en euros")
    percentage: float = Field(..., ge=0.0, le=100.0, description="Pourcentage du budget utilisé (0-100)")
    remaining: float = Field(..., ge=0.0, description="Montant restant en euros")
    own_quota: bool = Field(..., description="Faux : le compte suit le quota de l'équipe")
    team_quota: float = Field(
        ..., ge=0.0, description="Quota mensuel en euros des comptes sans quota propre"
    )
    
    model_config = ConfigDict()


class AccountBudgetResponse(BudgetResponse):
    """Budget du mois d'un compte, pour l'administrateur."""
    username: str = Field(..., description="Compte à qui ce budget appartient")


class UpdateBudgetRequest(BaseModel):
    """Schéma de requête pour mettre à jour le quota budget."""
    quota: float | None = Field(
        ..., ge=0.0, description="Nouveau quota mensuel en euros ; null : suivre le quota de l'équipe"
    )
    username: str | None = Field(
        default=None, description="Compte visé ; celui de l'administrateur si absent"
    )
    
    model_config = ConfigDict()


class UpdateTeamQuotaRequest(BaseModel):
    """Nouveau quota commun à tous les comptes sans quota propre."""
    quota: float = Field(..., ge=0.0, description="Quota mensuel en euros ; 0 : aucun plafond")
