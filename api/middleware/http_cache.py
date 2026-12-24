"""En-têtes anti-cache des réponses de l'API en production."""
from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint


def declares_immutable_cache(response: Response) -> bool:
    """Vrai si la route a posé elle-même un cache long privé sur une URL versionnée.

    Les images des fiches GDD (story 20.20 lot B) sont servies sous ``?v=<version>`` avec
    ``private, max-age=31536000, immutable`` : leur contenu ne change jamais à URL égale, et
    ``private`` interdit tout cache partagé. Les middlewares anti-cache les laissent passer.
    """
    value = response.headers.get("Cache-Control", "")
    return value.startswith("private") and "immutable" in value


class PrivateNoStoreMiddleware(BaseHTTPMiddleware):
    """Interdit de garder une réponse de l'API, ou liée à une identité.

    Le shell SPA et ses assets, servis hors ``/api/``, gardent leur propre politique.
    """

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        """Pose ``private, no-store``, sauf sur une URL versionnée immuable.

        Args:
            request: Requête HTTP.
            call_next: Suite de la chaîne.

        Returns:
            La réponse de la route.
        """
        response = await call_next(request)
        private = (
            request.url.path.startswith("/api/")
            or "Authorization" in request.headers
            or "Cookie" in request.headers
        )
        if private and not declares_immutable_cache(response):
            response.headers["Cache-Control"] = "private, no-store"
            response.headers["Pragma"] = "no-cache"
            response.headers["Vary"] = "Authorization, Cookie"
        return response
