"""Droits d'une session invitée, refusés par défaut à l'échelle de l'application.

La garde route par route (``require_non_guest``) ne protège que les routes où quelqu'un a
pensé à l'écrire : la synchro Notion, la configuration LLM, l'expansion d'arbre et d'autres
acceptaient un invité, donc n'importe quel visiteur du site public. Ici, toute écriture est
refusée à un invité sauf si elle figure dans :data:`GUEST_ALLOWED_WRITES`.
``tests/api/test_guest_deny_by_default.py`` parcourt toutes les routes avec un vrai jeton invité.
"""
from __future__ import annotations

from typing import Annotated, Final, Optional

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from api.dependencies import get_auth_service, require_admin, require_non_guest
from api.routers.auth import get_current_user, get_current_user_or_none
from api.services.auth_service import GUEST_ROLE, GUEST_SUBJECT
from api.utils.route_table import declared_paths

SAFE_METHODS: Final = frozenset({"GET", "HEAD", "OPTIONS"})

_GRAPH: Final = "/api/v1/unity-dialogues/graph"
_USAGE: Final = "/api/v1/llm-usage"
_NOTION: Final = "/api/v1/gdd-notion-sync"

#: Requêtes non GET qu'un invité peut envoyer : elles n'écrivent rien de durable et
#: n'appellent aucun modèle payant.
GUEST_ALLOWED_WRITES: Final[frozenset[tuple[str, str]]] = frozenset(
    {
        ("POST", "/api/v1/auth/login"),
        ("POST", "/api/v1/auth/guest"),
        ("POST", "/api/v1/auth/refresh"),
        ("POST", "/api/v1/auth/logout"),
        ("POST", "/api/v1/logs/frontend"),
        ("POST", f"{_GRAPH}/load"),
        ("POST", f"{_GRAPH}/validate-schema"),
        ("POST", f"{_GRAPH}/preview-export"),
        ("POST", f"{_GRAPH}/validate"),
        ("POST", f"{_GRAPH}/validate-lore-explicit"),
        ("POST", f"{_GRAPH}/simulate-flow"),
        ("POST", f"{_GRAPH}/detect-ai-slop"),
        ("POST", f"{_GRAPH}/detect-context-dropping"),
        ("POST", f"{_GRAPH}/calculate-layout"),
        ("POST", "/api/v1/context/gdd-content-fingerprint"),
        # Tiroir Contexte d'une scène, consulté en lecture : relations du GDD et comptes en cache.
        ("POST", "/api/v1/context/suggestions"),
        ("POST", "/api/v1/context/precomputed-entity-tokens"),
        # État des fiches déjà choisies : aucune recherche lancée.
        ("POST", "/api/v1/context/select-context/status"),
        ("POST", "/api/v1/documents/{document_id}/preview"),
        ("POST", "/api/v1/documents/{document_id}/validate-flag-references"),
        ("POST", "/api/v1/dialogues/{document_id}/validate-schema"),
        ("POST", "/api/v1/dialogues/batch-preview-export"),
        ("POST", "/api/v1/dialogues/batch-download"),
        ("POST", "/api/v1/dialogues/batch-validate"),
        ("POST", "/api/v1/dialogues/batch-validate/jobs"),
        ("POST", "/api/v1/dialogues/batch-validate/jobs/{job_id}/cancel"),
        ("POST", "/api/v1/templates/suggestions"),
    }
)

#: Lectures fermées à un invité : usage, coûts et budget, prompts et réponses complets, journaux, chemins du serveur,
#: configuration de la synchro Notion, archives des scènes.
GUEST_DENIED_READS: Final[frozenset[str]] = frozenset(
    {
        "/api/v1/logs",
        "/api/v1/logs/stats",
        "/api/v1/logs/files",
        f"{_USAGE}/history",
        f"{_USAGE}/statistics",
        f"{_USAGE}/export",
        f"{_USAGE}/dialogue/{{dialogue_id}}/costs",
        f"{_USAGE}/dialogues/costs",
        f"{_USAGE}/dialogue/{{dialogue_id}}/generation-logs",
        f"{_USAGE}/dialogue/{{dialogue_id}}/nodes/{{node_id}}/context-relevance",
        f"{_USAGE}/dialogue/{{dialogue_id}}/nodes/{{node_id}}/context-usage",
        f"{_USAGE}/dialogue/{{dialogue_id}}/context-relevance-history",
        "/api/v1/costs/budget",
        "/api/v1/costs/usage",
        "/api/v1/exports/logs",
        f"{_GRAPH}/prompt",
        f"{_NOTION}/config",
        f"{_NOTION}/status",
        f"{_NOTION}/sync-progress",
        f"{_NOTION}/full-sync-checkpoint",
        f"{_NOTION}/archives",
        f"{_NOTION}/notebooklm-export",
        "/api/v1/config/llm",
        "/api/v1/config/template-file-paths",
        "/api/v1/config/unity-dialogues-path",
        "/api/v1/scene-backups",
        "/api/v1/scene-backups/{archive_id}/scenes",
        "/api/v1/scene-backups/{archive_id}/download",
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
        return route_path not in GUEST_DENIED_READS
    return (method, route_path) in GUEST_ALLOWED_WRITES


async def deny_guest_by_default(
    request: Request,
    credentials: Annotated[Optional[HTTPAuthorizationCredentials], Depends(_bearer)] = None,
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


async def require_admin_user(
    current_user: Annotated[Optional[dict[str, object]], Depends(get_current_user_or_none)],
) -> dict[str, object]:
    """Dépendance de route : l'administrateur de la requête, sinon 403."""
    return require_admin(current_user)


__all__ = [
    "GUEST_ALLOWED_WRITES",
    "GUEST_DENIED_READS",
    "deny_guest_by_default",
    "is_open_to_guests",
    "require_admin_user",
    "require_non_guest_user",
]
