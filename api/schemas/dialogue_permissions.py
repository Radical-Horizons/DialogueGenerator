"""Schémas Pydantic pour la vue agrégée des permissions dialogue."""

from pydantic import BaseModel, Field

from api.schemas.dialogue_shares import DialogueShareResponse


class DialoguePermissionUserResponse(BaseModel):
    """Identité publique minimale d'un utilisateur."""

    user_id: str
    username: str


class DialoguePermissionsResponse(BaseModel):
    """Propriétaire, co-éditeurs, ouverture aux invités et capacité de gestion du demandeur."""

    owner: DialoguePermissionUserResponse
    co_editors: list[DialogueShareResponse]
    can_manage: bool
    guest_visible: bool = Field(
        ..., description="Vrai si la scène est ouverte aux invités, donc à tout visiteur du site."
    )


class GuestVisibilityRequest(BaseModel):
    """Ouverture d'une scène aux invités, ou sa fermeture."""

    visible: bool
