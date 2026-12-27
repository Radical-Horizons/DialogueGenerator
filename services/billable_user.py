"""Identifiant facturable de la requête ou du job en cours (budget, usage)."""

from __future__ import annotations

from contextvars import ContextVar, Token

DEFAULT_BILLABLE_USER_ID = "default_user"

_billable_user_id: ContextVar[str] = ContextVar(
    "billable_user_id", default=DEFAULT_BILLABLE_USER_ID
)


def get_billable_user_id() -> str:
    """Retourne l'identifiant utilisateur pour quota/coût (JWT ``sub`` / username ou défaut)."""
    return _billable_user_id.get()


def push_billable_user_id(user_id: str) -> Token[str]:
    """Empile un identifiant facturable (ex. propriétaire du job SSE).

    ``EventSource`` n'envoie pas ``Authorization: Bearer`` : le middleware ne peut
    pas déduire l'utilisateur sur le GET ``/stream``. Après authentification par
    ``sse_token``, appeler cette fonction pour que ``get_billable_user_id()`` reflète
    le même utilisateur que la création du job, sur toute la durée du flux.

    Args:
        user_id: Identifiant aligné sur ``username`` / ``sub`` (ex. depuis JWT job).

    Returns:
        Jeton à passer à ``reset_billable_user_id`` dans un ``finally``.
    """
    return _billable_user_id.set(user_id)


def reset_billable_user_id(token: Token[str]) -> None:
    """Réinitialise le contexte après un ``push_billable_user_id`` ou ``set`` de test."""
    _billable_user_id.reset(token)
