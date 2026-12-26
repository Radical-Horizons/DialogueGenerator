"""Compte des requêtes d'écriture et de génération en cours, pour redémarrer entre deux."""

from starlette.types import ASGIApp, Receive, Scope, Send

READ_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})


class ActiveRequestsMiddleware:
    """Tient ``app.state.active_requests`` à jour jusqu'au dernier octet de chaque réponse.

    Toute méthode autre qu'une lecture compte, sans liste de routes payantes à tenir : une
    sauvegarde coupée se perd autant qu'une génération.
    """

    def __init__(self, app: ASGIApp) -> None:
        """Enveloppe l'application.

        Args:
            app: Application ASGI suivante.
        """
        self._app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        """Compte la requête le temps qu'elle dure, qu'elle réussisse ou non."""
        if scope["type"] != "http" or scope["method"] in READ_METHODS:
            await self._app(scope, receive, send)
            return
        state = scope["app"].state
        state.active_requests += 1
        try:
            await self._app(scope, receive, send)
        finally:
            state.active_requests -= 1
