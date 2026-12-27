"""Refus communs aux objets possédés : templates et profils d'auteur."""

from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import status

from api.exceptions import APIException, AuthorizationException
from services.owned_item_access import ItemAccessForbiddenError, ItemAccessNotFoundError


def not_found(message: str) -> APIException:
    """404 sans ``details`` : l'interface recopie sous le message ce qu'elle y trouve."""
    return APIException(status.HTTP_404_NOT_FOUND, "NOT_FOUND", message)


@contextmanager
def owned_item_errors(not_found_message: str) -> Iterator[None]:
    """Traduit les refus d'accès ; un objet privé d'autrui répond comme un objet absent.

    Toute autre erreur (disque, permissions) remonte au gestionnaire global, qui la journalise avec
    l'identifiant de la requête et la laisse atteindre Sentry.

    Args:
        not_found_message: Message du 404.

    Raises:
        AuthorizationException: Objet visible que l'acteur ne peut pas modifier.
        APIException: 404, objet absent ou hors visibilité.
    """
    try:
        yield
    except ItemAccessForbiddenError as exc:
        raise AuthorizationException(str(exc)) from exc
    except (FileNotFoundError, ItemAccessNotFoundError) as exc:
        raise not_found(not_found_message) from exc
