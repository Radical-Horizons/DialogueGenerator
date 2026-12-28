"""Erreurs métier que l'auteur peut lire, sans rien savoir du protocole qui les transporte."""
from __future__ import annotations

from typing import Any, Dict, Optional

from constants import is_production_environment

#: Texte montré à la place de celui d'une erreur interne, en production.
INTERNAL_ERROR_MESSAGE = (
    "Le serveur a rencontré une erreur. Réessayer ; si elle revient, prévenir l'administrateur."
)


class AuthorFacingError(Exception):
    """Refus ou échec dont le message s'adresse à l'auteur.

    L'API la rend telle quelle, avec ``status_code`` et ``code``. ``APIException`` en hérite : un
    ``except AuthorFacingError`` couvre les deux.
    """

    status_code: int
    code: str
    detail: Any
    details: Dict[str, Any]
    request_id: Optional[str]

    def __init__(
        self,
        message: str,
        *,
        status_code: int,
        code: str,
        details: Optional[Dict[str, Any]] = None,
        request_id: Optional[str] = None,
    ) -> None:
        """Garde de quoi construire la réponse.

        Args:
            message: Phrase montrée à l'auteur.
            status_code: Statut de la réponse HTTP.
            code: Code lu par l'interface.
            details: Précisions, que l'interface recopie sous le message.
            request_id: Requête d'origine, pour le journal.
        """
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.detail = message
        self.details = details or {}
        self.request_id = request_id


def public_error_message(exc: Exception) -> str:
    """Texte d'erreur montrable à l'auteur, pour un flux qui ne passe pas par les handlers de l'API.

    Une ``AuthorFacingError`` porte un message destiné à l'interface ; toute autre exception reste au
    journal en production.
    """
    if isinstance(exc, AuthorFacingError) and exc.code != "INTERNAL_ERROR":
        return str(exc.detail)
    return INTERNAL_ERROR_MESSAGE if is_production_environment() else str(exc)
