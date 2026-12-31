"""Erreurs attendues de la synchro GDD Notion, et leur texte pour l'opérateur."""
from __future__ import annotations

import json
from typing import List, Tuple, Type

import httpx

from services.gdd_notion_sync_retry import is_transient_notion_http_error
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


def notion_failure_cause(exc: BaseException) -> str:
    """Cause d'une demande à Notion en échec, sans adresse ni texte technique."""
    if isinstance(exc, httpx.HTTPStatusError):
        status_code = exc.response.status_code
        if status_code == httpx.codes.UNAUTHORIZED:
            return "token refusé, le remplacer dans Réglages › Notion et GDD"
        if not is_transient_notion_http_error(exc):
            return f"Notion refuse la demande (code {status_code}). Prévenir l'administrateur"
    if isinstance(exc, httpx.HTTPError):
        return "Notion ne répond pas. Réessayer"
    return "erreur inattendue. Réessayer ; si l'erreur revient, prévenir l'administrateur"


def fatal_sync_message(exc: BaseException) -> str:
    """Phrase d'une synchronisation arrêtée ; l'adresse et le code HTTP restent au journal."""
    if isinstance(exc, NotionTokenRefusedError):
        return f"Synchronisation échouée : {exc}."
    if isinstance(exc, GddCategoryFileUnreadableError):
        return f"Synchronisation échouée : {exc}"
    if isinstance(exc, httpx.HTTPError):
        return f"Synchronisation échouée : {notion_failure_cause(exc)}."
    return "Synchronisation échouée. Réessayer ; si l'erreur revient, prévenir l'administrateur."


def stop_if_token_refused(exc: BaseException) -> None:
    """Interrompt le run quand l'erreur dit que le jeton n'est plus valable.

    Raises:
        NotionTokenRefusedError: ``exc`` est une réponse 401 de Notion.
    """
    if isinstance(exc, httpx.HTTPStatusError) and exc.response.status_code == httpx.codes.UNAUTHORIZED:
        raise NotionTokenRefusedError(
            "token Notion refusé (401), le remplacer dans Réglages › Notion et GDD"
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
