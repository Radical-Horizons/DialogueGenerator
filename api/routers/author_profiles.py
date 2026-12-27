"""Router FastAPI des profils d'auteur (`/api/v1/author-profiles`)."""

from typing import Annotated, List

from fastapi import APIRouter, Depends, status

from api.dependencies import (
    get_author_profile_service,
    get_item_access_service,
    require_non_guest,
)
from api.routers.auth import get_current_user
from api.schemas.author_profile import AuthorProfileCreate, AuthorProfileUpdate
from models.author_profile import AuthorProfile, PrebuiltAuthorProfile
from api.utils.owned_item_errors import owned_item_errors
from services.author_profile_service import AuthorProfileService
from services.job_ownership import template_owner_key
from services.owned_item_access import ItemAccessForbiddenError, OwnedItemAccessService

router = APIRouter(dependencies=[Depends(get_current_user)])


@router.get("/prebuilt", response_model=List[PrebuiltAuthorProfile])
def list_prebuilt_author_profiles(
    service: AuthorProfileService = Depends(get_author_profile_service),
) -> List[PrebuiltAuthorProfile]:
    """Voix fournies avec le projet, en lecture seule."""
    return service.list_prebuilt()


@router.get("", response_model=List[AuthorProfile])
def list_author_profiles(
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    service: AuthorProfileService = Depends(get_author_profile_service),
    access: OwnedItemAccessService = Depends(get_item_access_service),
) -> List[AuthorProfile]:
    """Profils visibles de l'acteur : les siens, plus ceux partagés par l'équipe."""
    return access.list_visible(service.list_profiles(), current_user)


@router.post("", response_model=AuthorProfile, status_code=status.HTTP_201_CREATED)
def create_author_profile(
    body: AuthorProfileCreate,
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    service: AuthorProfileService = Depends(get_author_profile_service),
    access: OwnedItemAccessService = Depends(get_item_access_service),
) -> AuthorProfile:
    """Crée un profil, partagé par défaut. Réservé aux comptes."""
    require_non_guest(current_user)
    payload = body.model_dump()
    payload["owner_id"] = template_owner_key(current_user) or None
    return access.annotate(service.create_profile(payload), current_user)


@router.get("/{profile_id}", response_model=AuthorProfile)
def get_author_profile(
    profile_id: str,
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    service: AuthorProfileService = Depends(get_author_profile_service),
    access: OwnedItemAccessService = Depends(get_item_access_service),
) -> AuthorProfile:
    """Charge un profil visible.

    Raises:
        404: Profil absent ou hors visibilité.
    """
    with owned_item_errors("Voix introuvable : elle a été supprimée."):
        return access.require_readable(service.get_profile(profile_id), current_user)


@router.put("/{profile_id}", response_model=AuthorProfile)
def update_author_profile(
    profile_id: str,
    body: AuthorProfileUpdate,
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    service: AuthorProfileService = Depends(get_author_profile_service),
    access: OwnedItemAccessService = Depends(get_item_access_service),
) -> AuthorProfile:
    """Met à jour un profil dont on est propriétaire.

    Raises:
        403: Profil d'autrui.
        404: Profil absent ou hors visibilité.
    """
    require_non_guest(current_user)
    with owned_item_errors("Voix introuvable : elle a été supprimée."):
        existing = service.get_profile(profile_id)
        access.require_writable(existing, current_user)
        if body.visibility is not None and not access.can_change_visibility(
            existing, current_user
        ):
            raise ItemAccessForbiddenError("Changement de visibilité refusé")
        updated = service.update_profile(profile_id, body.model_dump(exclude_none=True))
        return access.annotate(updated, current_user)


@router.delete("/{profile_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_author_profile(
    profile_id: str,
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    service: AuthorProfileService = Depends(get_author_profile_service),
    access: OwnedItemAccessService = Depends(get_item_access_service),
) -> None:
    """Supprime un profil dont on est propriétaire.

    Raises:
        403: Profil d'autrui.
        404: Profil absent ou hors visibilité.
    """
    require_non_guest(current_user)
    with owned_item_errors("Voix introuvable : elle a été supprimée."):
        access.require_deletable(service.get_profile(profile_id), current_user)
        service.delete_profile(profile_id)
