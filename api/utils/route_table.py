"""Table des routes de l'application, avec leur chemin complet.

Depuis FastAPI 0.137, un routeur inclus reste un seul objet dans ``app.routes`` et la route d'une
requête (``scope["route"]``) porte son chemin **sans** préfixe. Tout contrôle fondé sur le chemin
déclaré passe donc par ici : lu directement, il laisserait passer ce qu'il croit refuser.
"""
from __future__ import annotations

from collections.abc import Callable, Iterator
from functools import lru_cache
from typing import Any

from fastapi import FastAPI
from fastapi.routing import APIRoute, RouteContext, iter_route_contexts


def api_routes(app: FastAPI) -> Iterator[RouteContext]:
    """Routes de l'API, préfixes compris, dans l'ordre où elles sont essayées."""
    return (
        context for context in iter_route_contexts(app.routes) if isinstance(context.original_route, APIRoute)
    )


@lru_cache(maxsize=8)
def _paths_by_endpoint(app: FastAPI) -> dict[Callable[..., Any], frozenset[str]]:
    """Chemins déclarés de chaque fonction de route."""
    paths: dict[Callable[..., Any], frozenset[str]] = {}
    for route in api_routes(app):
        if route.endpoint is not None and route.path is not None:
            paths[route.endpoint] = paths.get(route.endpoint, frozenset()) | {route.path}
    return paths


def declared_paths(app: FastAPI, endpoint: Callable[..., Any]) -> frozenset[str]:
    """Chemins sous lesquels cette fonction est exposée ; vide si l'application ne la connaît pas."""
    return _paths_by_endpoint(app).get(endpoint, frozenset())
