"""Droits d'une session invitée, refusés par défaut à l'échelle de l'application.

La garde route par route (``require_non_guest``) ne protège que les routes où quelqu'un a
pensé à l'écrire : la synchro Notion, la configuration LLM, l'expansion d'arbre et d'autres
acceptaient un invité, donc n'importe quel visiteur du site public. Ici, tout lui est refusé sauf
:data:`GUEST_ALLOWED_READS` et :data:`GUEST_ALLOWED_WRITES` : ce qu'il faut pour lire, sans compte,
les scènes qu'on lui a ouvertes. Lesquelles, ``DialogueAccess`` le dit.
``tests/api/test_guest_deny_by_default.py`` parcourt toutes les routes avec un vrai jeton invité.
"""
from __future__ import annotations

from typing import Annotated, Final, Optional

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from api.dependencies import (
    get_auth_service,
    get_config_service,
    get_dialogue_listing_service,
    get_request_id,
    require_admin,
    require_non_guest,
)
from api.routers.auth import get_current_user, get_current_user_or_none
from api.services.auth_service import GUEST_ROLE, GUEST_SUBJECT
from api.utils.route_table import declared_paths
from services.configuration_service import ConfigurationService
from services.dialogue_access import is_guest
from services.dialogue_listing_service import DialogueListingService
from services.sample_scene_summary import sample_scene_entry_ids
from services.unity_persisted_document_io import resolve_unity_dir

SAFE_METHODS: Final = frozenset({"GET", "HEAD", "OPTIONS"})

#: Lectures d'un invité : l'accueil, et une scène ouverte dans ses trois vues (Script, Graphe, Jouer).
GUEST_ALLOWED_READS: Final[frozenset[str]] = frozenset(
    {
        "/health",
        "/api/v1/healthcheck",
        "/api/v1/auth/me",
        "/api/v1/unity-dialogues",
        "/api/v1/unity-dialogues/search",
        "/api/v1/documents/{document_id}",
        "/api/v1/documents/{document_id}/layout",
        # Portraits, couvertures et caractère du PJ : ceux des scènes ouvertes et de l'exemple
        # (`GuestShownEntries`).
        "/api/v1/gdd-images",
        "/api/v1/gdd-images/{entry_id}/{variant}",
        "/api/v1/gdd-fiches/trait-axes/{entry_id}",
    }
)

#: Requêtes non GET d'un invité : sa session et les erreurs de son navigateur.
GUEST_ALLOWED_WRITES: Final[frozenset[tuple[str, str]]] = frozenset(
    {
        ("POST", "/api/v1/auth/login"),
        ("POST", "/api/v1/auth/guest"),
        ("POST", "/api/v1/auth/refresh"),
        ("POST", "/api/v1/auth/logout"),
        ("POST", "/api/v1/logs/frontend"),
    }
)

_bearer = HTTPBearer(auto_error=False)


def is_open_to_guests(method: str, route_path: str) -> bool:
    """Indique si une session invitée peut appeler cette route.

    Args:
        method: Méthode HTTP de la requête.
        route_path: Chemin déclaré de la route (``/documents/{document_id}``), pas l'URL reçue.
    """
    if method in SAFE_METHODS:
        return route_path in GUEST_ALLOWED_READS
    return (method, route_path) in GUEST_ALLOWED_WRITES


async def deny_guest_by_default(
    request: Request,
    credentials: Annotated[Optional[HTTPAuthorizationCredentials], Depends(_bearer)],
) -> None:
    """Dépendance d'application : refuse à un invité toute route qui ne lui est pas ouverte.

    Sans jeton, ou avec un jeton invalide, elle laisse passer : l'authentification de la route
    répond elle-même 401. Le service d'authentification n'est résolu qu'en dernier, pour que
    ``/health`` et la connexion ne dépendent jamais du container.

    Raises:
        HTTPException: 403 si la session est invitée et la route fermée aux invités.
    """
    if credentials is None:
        return
    paths = declared_paths(request.app, request.scope["endpoint"])
    if paths and all(is_open_to_guests(request.method, path) for path in paths):
        return
    payload = get_auth_service(request).verify_token(credentials.credentials, token_type="access")
    if payload and payload.get("role") == GUEST_ROLE and payload.get("sub") == GUEST_SUBJECT:
        require_non_guest({"role": GUEST_ROLE})


def require_non_guest_user(
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
) -> dict[str, object]:
    """Dépendance de route : l'utilisateur de la requête, 403 pour un invité avant le corps métier."""
    return require_non_guest(current_user)


def guest_shown_entries(
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    listing_service: Annotated[DialogueListingService, Depends(get_dialogue_listing_service)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> frozenset[str] | None:
    """Fiches du GDD que montrent à un invité les scènes ouvertes et l'exemple ; ``None`` pour un compte."""
    if not is_guest(current_user):
        return None
    opened = listing_service.shown_entry_ids(
        resolve_unity_dir(config_service, request_id), current_user
    )
    return opened | sample_scene_entry_ids()


GuestShownEntries = Annotated[frozenset[str] | None, Depends(guest_shown_entries)]


async def require_admin_user(
    current_user: Annotated[Optional[dict[str, object]], Depends(get_current_user_or_none)],
) -> dict[str, object]:
    """Dépendance de route : l'administrateur de la requête, sinon 403."""
    return require_admin(current_user)


__all__ = [
    "GUEST_ALLOWED_READS",
    "GUEST_ALLOWED_WRITES",
    "GuestShownEntries",
    "deny_guest_by_default",
    "is_open_to_guests",
    "require_admin_user",
    "require_non_guest_user",
]
