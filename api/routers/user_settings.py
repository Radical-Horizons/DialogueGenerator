"""Routes des préférences synchronisées de l'utilisateur courant."""

import sqlite3
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status

from api.dependencies import get_user_settings_repository, require_non_guest
from api.routers.auth import get_current_user
from api.schemas.user_settings import AllUserSettingsMap, UserSettingsMap
from services.repositories.sqlite.user_settings_repository import (
    UnsupportedUserSettingKeyError,
    UserSettingsRepository,
)

router = APIRouter()
SettingsNamespace = Literal["context", "generation", "interface"]


def _account_id(
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
) -> str:
    """Identifiant du compte courant ; l'invité n'a pas de réglages enregistrés."""
    return str(require_non_guest(current_user)["id"])


@router.get("/users/me/settings", response_model=AllUserSettingsMap)
def get_all_user_settings(
    account_id: Annotated[str, Depends(_account_id)],
    repository: Annotated[
        UserSettingsRepository,
        Depends(get_user_settings_repository),
    ],
) -> AllUserSettingsMap:
    """Retourne toutes les préférences du compte courant."""
    return AllUserSettingsMap(repository.get_all(account_id))


@router.get(
    "/users/me/settings/{namespace}",
    response_model=UserSettingsMap,
)
def get_user_settings_namespace(
    namespace: SettingsNamespace,
    account_id: Annotated[str, Depends(_account_id)],
    repository: Annotated[
        UserSettingsRepository,
        Depends(get_user_settings_repository),
    ],
) -> UserSettingsMap:
    """Retourne un namespace de préférences du compte courant."""
    return UserSettingsMap(repository.get_namespace(account_id, namespace))


@router.put(
    "/users/me/settings/{namespace}",
    response_model=UserSettingsMap,
)
def upsert_user_settings_namespace(
    namespace: SettingsNamespace,
    settings: UserSettingsMap,
    account_id: Annotated[str, Depends(_account_id)],
    repository: Annotated[
        UserSettingsRepository,
        Depends(get_user_settings_repository),
    ],
) -> UserSettingsMap:
    """Fusionne les clés fournies dans un namespace sans supprimer les autres."""
    try:
        persisted = repository.upsert_namespace(
            account_id,
            namespace,
            settings.root,
        )
    except UnsupportedUserSettingKeyError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    except sqlite3.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Compte utilisateur invalide.",
        ) from exc
    return UserSettingsMap(persisted)
