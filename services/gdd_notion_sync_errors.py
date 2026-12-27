"""Erreurs attendues de la synchro GDD Notion, et leur texte pour l'opérateur."""
from __future__ import annotations

import json
from typing import List, Tuple, Type

import httpx

from services.gdd_notion_sync_utils import redact_notion_token_from_text

# Erreurs attendues côté Notion / IO : pas de catch ``Exception`` fourre-tout.
SYNC_RECOVERABLE_ERRORS: Tuple[Type[Exception], ...] = (
    httpx.HTTPError,
    httpx.RequestError,
    json.JSONDecodeError,
    OSError,
    UnicodeDecodeError,
    ValueError,
    TypeError,
    KeyError,
)


class GddNotionSyncUserCancelled(Exception):
    """Annulation utilisateur pendant une synchronisation (coopérative)."""


class NotionTokenRefusedError(Exception):
    """Notion refuse le jeton (401) : toute autre demande du run échouerait de même."""


SYNC_FATAL_ERRORS: Tuple[Type[Exception], ...] = (NotionTokenRefusedError, *SYNC_RECOVERABLE_ERRORS)


class GddCategoryFileUnreadableError(ValueError):
    """Le fichier local d'une base est abîmé ; le texte dit quoi faire."""


def fatal_sync_message(exc: BaseException) -> str:
    """Phrase d'une synchronisation arrêtée ; l'adresse et le code HTTP restent au journal."""
    if isinstance(exc, NotionTokenRefusedError):
        return f"Sync Notion échouée — {exc}"
    if isinstance(exc, GddCategoryFileUnreadableError):
        return f"Synchronisation échouée : {exc}"
    if isinstance(exc, httpx.HTTPError):
        return "Synchronisation échouée : Notion ne répond pas. Réessayer."
    return "Synchronisation échouée. Réessayer ; si l'erreur revient, prévenir l'administrateur."


def stop_if_token_refused(exc: BaseException) -> None:
    """Interrompt le run quand l'erreur dit que le jeton n'est plus valable.

    Raises:
        NotionTokenRefusedError: ``exc`` est une réponse 401 de Notion.
    """
    if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code == httpx.codes.UNAUTHORIZED:
        raise NotionTokenRefusedError(
            "jeton Notion refusé (401) : remplacez-le dans Réglages › Notion et GDD"
        ) from exc


def _notion_api_error_message(response: httpx.Response) -> str:
    """Extrait ``message`` (et éventuellement ``code``) du corps JSON d'erreur Notion.

    Args:
        response: Réponse HTTP Notion (4xx typiquement).

    Returns:
        Chaîne courte pour affichage opérateur, ou vide si parsing impossible.
    """
    try:
        data = response.json()
    except (ValueError, TypeError):
        return ""
    if not isinstance(data, dict) or data.get("object") != "error":
        return ""
    msg = data.get("message")
    code = data.get("code")
    parts: List[str] = []
    if isinstance(code, str) and code.strip():
        parts.append(code.strip())
    if isinstance(msg, str) and msg.strip():
        parts.append(msg.strip())
    if not parts:
        return ""
    return redact_notion_token_from_text(" — ".join(parts))


def format_partial_error_detail(exc: BaseException) -> str:
    """Détail d'erreur pour ``partial_errors`` (code HTTP explicite si applicable)."""
    base = redact_notion_token_from_text(str(exc))
    if isinstance(exc, httpx.HTTPStatusError):
        notion_detail = _notion_api_error_message(exc.response)
        if notion_detail:
            return (
                f"HTTP {exc.response.status_code} — Notion API: {notion_detail} — {base}"
            )
        return f"HTTP {exc.response.status_code} — {base}"
    return base
