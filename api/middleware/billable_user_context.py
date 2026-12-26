"""Pose l'identifiant facturable d'une requête, dérivé du JWT Bearer."""

from __future__ import annotations

from typing import Callable

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response

from api.config.security_config import get_security_config
from services.billable_user import (
    DEFAULT_BILLABLE_USER_ID,
    push_billable_user_id,
    reset_billable_user_id,
)


def _user_id_from_authorization(request: Request) -> str:
    auth = request.headers.get("authorization") or ""
    if not auth.lower().startswith("bearer "):
        return DEFAULT_BILLABLE_USER_ID
    token = auth[7:].strip()
    container = getattr(request.app.state, "container", None)
    if container is None:
        return DEFAULT_BILLABLE_USER_ID
    payload = container.get_auth_service().verify_token(token, token_type="access")
    if not payload:
        return DEFAULT_BILLABLE_USER_ID
    sub = payload.get("sub")
    return str(sub) if sub else DEFAULT_BILLABLE_USER_ID


class BillableUserContextMiddleware(BaseHTTPMiddleware):
    """Définit ``get_billable_user_id()`` pour toute la durée de la requête."""

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        # Même source de vérité que ``get_current_user`` (SecurityConfig.disable_auth), pas seulement
        # ``os.getenv`` : sans .env, le défaut Pydantic reste auth désactivée en local.
        if get_security_config().disable_auth:
            uid = "admin"
        else:
            uid = _user_id_from_authorization(request)
        var_token = push_billable_user_id(uid)
        try:
            return await call_next(request)
        finally:
            reset_billable_user_id(var_token)
