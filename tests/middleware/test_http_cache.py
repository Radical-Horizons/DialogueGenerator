"""En-têtes anti-cache des réponses de l'API en production."""
from fastapi import FastAPI, Request, Response
from fastapi.testclient import TestClient

from api.middleware.http_cache import PrivateNoStoreMiddleware


def test_healthcheck_is_not_cached() -> None:
    """La santé se relit à chaque appel : l'ancien cache la servait figée 300 s en production."""
    app = FastAPI()
    calls: list[int] = []

    @app.get("/api/v1/healthcheck")
    def healthcheck() -> dict[str, int]:
        calls.append(1)
        return {"calls": len(calls)}

    app.add_middleware(PrivateNoStoreMiddleware)
    client = TestClient(app)

    first = client.get("/api/v1/healthcheck")
    second = client.get("/api/v1/healthcheck")

    assert (first.json(), second.json()) == ({"calls": 1}, {"calls": 2})
    assert second.headers["Cache-Control"] == "private, no-store"


def test_non_api_get_keeps_its_own_headers() -> None:
    """Le shell SPA et ses assets, servis hors /api/, gardent leur propre politique de cache."""
    app = FastAPI()

    @app.get("/")
    def root() -> Response:
        return Response("<html></html>", headers={"Cache-Control": "no-cache"})

    app.add_middleware(PrivateNoStoreMiddleware)

    assert TestClient(app).get("/").headers["Cache-Control"] == "no-cache"


def test_authenticated_get_is_never_shared_between_users() -> None:
    """Une réponse liée à une identité n'est gardée par aucun cache, hors /api/ compris."""
    app = FastAPI()

    @app.get("/api/v1/auth/me")
    @app.get("/health/detailed")
    def identity(request: Request) -> dict[str, str | None]:
        return {"token": request.headers.get("Authorization")}

    app.add_middleware(PrivateNoStoreMiddleware)
    client = TestClient(app)

    for path in ("/api/v1/auth/me", "/health/detailed"):
        for token in ("Bearer user-a", "Bearer user-b"):
            response = client.get(path, headers={"Authorization": token})
            assert response.json() == {"token": token}
            assert response.headers["Cache-Control"] == "private, no-store"
            assert response.headers["Vary"] == "Authorization, Cookie"


def test_versioned_immutable_private_response_keeps_its_cache_control() -> None:
    """Une route qui pose un cache long privé sur une URL versionnée le garde (images GDD, 20.20).

    Avec un Bearer, le middleware posait « private, no-store » : chaque portrait était relu
    du serveur à chaque rendu.
    """
    app = FastAPI()

    @app.get("/api/v1/gdd-images/x/portrait")
    def portrait() -> Response:
        return Response(b"webp", headers={"Cache-Control": "private, max-age=31536000, immutable"})

    app.add_middleware(PrivateNoStoreMiddleware)
    response = TestClient(app).get("/api/v1/gdd-images/x/portrait?v=abc", headers={"Authorization": "Bearer a"})

    assert response.headers.get("Cache-Control") == "private, max-age=31536000, immutable"
