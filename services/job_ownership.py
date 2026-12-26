"""Clés de propriété pour les jobs en mémoire (Epic 8 / streaming)."""

from __future__ import annotations

from typing import Mapping


def job_owner_key(user: Mapping[str, object]) -> str:
    """Retourne la clé propriétaire stable pour un job.

    Args:
        user: Principal auth (username/id).

    Returns:
        Chaîne utilisée comme ``owner_username`` du job.
    """
    username = str(user.get("username") or "")
    user_id = str(user.get("id") or "")
    return username or user_id or "unknown"


def template_owner_key(user: Mapping[str, object]) -> str:
    """Clé propriétaire des templates / A/B / suggestions.

    Les writers et admins sont identifiés par ``users.id`` (UUID persisté
    dans ``owner_id``).

    Args:
        user: Principal auth (id/username).

    Returns:
        Identifiant à écrire dans ``owner_id`` / ``ownerKey``.
    """
    username = str(user.get("username") or "")
    user_id = str(user.get("id") or "").strip()
    return user_id or username or "unknown"
