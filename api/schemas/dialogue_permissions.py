"""Schémas de l'ouverture d'une scène aux invités."""

from pydantic import BaseModel, Field


class DialoguePermissionsResponse(BaseModel):
    """Ouverture aux invités, et droit du demandeur de la changer."""

    can_manage: bool = Field(
        ..., description="Vrai pour le propriétaire et l'administrateur : ils changent l'ouverture aux invités."
    )
    guest_visible: bool = Field(
        ..., description="Vrai si la scène est ouverte aux invités, donc à tout visiteur du site."
    )


class GuestVisibilityRequest(BaseModel):
    """Ouverture d'une scène aux invités, ou sa fermeture."""

    visible: bool
