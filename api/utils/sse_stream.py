"""Pièces communes aux flux SSE des jobs de génération : accès, battement, reprise, format.

Servent aux deux générations diffusées, l'ouverture d'une scène (``streaming.py``) et un nœud du
graphe (``graph_generation_stream.py``).
"""

from __future__ import annotations

import json
from typing import Annotated, Any, Dict, NamedTuple, Optional

from fastapi import Depends, Query, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from api.config.security_config import get_security_config
from api.dependencies import get_auth_service
from api.exceptions import AuthenticationException
from api.services.auth_service import AuthService
from api.utils.sse_job_token import verify_sse_job_token

_bearer_optional = HTTPBearer(auto_error=False)

# Attente, en secondes, de la fin d'un job après son annulation.
CANCEL_TIMEOUT_SECONDS = 10

# Les jobs vivent en mémoire : un job inconnu est presque toujours un job perdu au redémarrage.
GENERATION_LOST_MESSAGE = (
    "Génération introuvable : le serveur a redémarré depuis son lancement, elle est perdue."
)

# Un proxy (Vite en dev, nginx en prod) peut garder la connexion du navigateur ouverte
# alors que l'API est tombée : sans battement, le client attendrait indéfiniment.
SSE_HEARTBEAT_SECONDS = 5.0
SSE_HEARTBEAT = "event: ping\ndata: {}\n\n"


class SSEStreamAuth(NamedTuple):
    """Utilisateur authentifié pour le SSE et indicateur jeton job (évite IDOR Bearer)."""

    user: dict
    authenticated_via_sse_token: bool


def job_ownership_disabled() -> bool:
    """Dev local avec auth désactivée : ni jeton ni contrôle du propriétaire du job."""
    config = get_security_config()
    return bool(config.is_development and config.disable_auth)


async def authenticate_sse_stream(
    job_id: str,
    request: Request,
    auth_service: Annotated[
        AuthService,
        Depends(get_auth_service),
    ],
    sse_token: Optional[str] = Query(
        None,
        description="Jeton JWT court (émis à la création du job) pour EventSource sans header Authorization.",
    ),
    credentials: Annotated[
        Optional[HTTPAuthorizationCredentials],
        Depends(_bearer_optional),
    ] = None,
) -> SSEStreamAuth:
    """Authentifie le GET SSE : query ``sse_token`` ou Bearer access token."""
    if job_ownership_disabled():
        return SSEStreamAuth(
            user={
                "id": "1",
                "username": "admin",
                "email": "admin@example.com",
            },
            authenticated_via_sse_token=False,
        )

    request_id = getattr(request.state, "request_id", "unknown")

    if sse_token:
        payload = verify_sse_job_token(
            sse_token,
            job_id,
            auth_service=auth_service,
        )
        if payload:
            username = payload.get("sub")
            if isinstance(username, str) and username:
                user = auth_service.get_user_by_username(username)
                if user:
                    return SSEStreamAuth(user=user, authenticated_via_sse_token=True)

    if credentials is not None:
        pl = auth_service.verify_token(credentials.credentials, token_type="access")
        if pl is not None:
            user = auth_service.get_user_from_payload(pl)
            if user:
                return SSEStreamAuth(user=user, authenticated_via_sse_token=False)

    raise AuthenticationException(
        message="Authentification requise pour le flux SSE (sse_token ou Bearer)",
        request_id=request_id,
    )


def parse_last_event_id(raw: Optional[str]) -> Optional[int]:
    """Lit l'en-tête ``Last-Event-ID`` envoyé par ``EventSource`` à la reconnexion."""
    if raw is None:
        return None
    try:
        value = int(raw.strip())
    except ValueError:
        return None
    return value if value >= 0 else None


def format_sse(payload: Dict[str, Any], event_id: Optional[int] = None) -> str:
    """Formate un événement SSE ; ``id`` permet la reprise via ``Last-Event-ID``."""
    data = json.dumps(payload, ensure_ascii=False)
    if event_id is None:
        return f"data: {data}\n\n"
    return f"id: {event_id}\ndata: {data}\n\n"
