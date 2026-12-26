"""Une route qui n'attend rien quitte la boucle d'événements.

Un seul worker sert tous les auteurs et tous les flux SSE : une route ``async def`` qui lit un
fichier, hache ou convertit sans rien attendre arrête tout le monde le temps de son calcul.
"""
import ast
import inspect
import textwrap
import threading
from typing import Any, Callable

from fastapi import FastAPI
from fastapi.testclient import TestClient
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from api.dependencies import get_auth_service, get_llm_usage_service
from api.main import app
from api.middleware.billable_user_context import get_billable_user_id
from api.middleware.rate_limiter import rate_limit_exception_handler
from api.routers import auth
from api.utils.route_table import api_routes


#: Routes ``async`` sans ``await`` : ce qu'elles touchent appartient à la boucle. Une route n'entre
#: ici que pour cette raison ; lire un fichier, SQLite ou un gros document n'en est pas une.
LOOP_OWNED_ROUTES: dict[str, str] = {
    "context_select.cancel_select_context": "annule une tâche asyncio",
    "dialogues.get_batch_validate_job": "lit l'état en mémoire d'une tâche de la boucle",
    "gdd_notion_sync.cancel_gdd_full_sync": "débloque un asyncio.Event",
    "gdd_notion_sync.get_gdd_notion_sync_progress": "lit l'état en mémoire de la synchro",
    "gdd_notion_sync.pause_gdd_full_sync": "pose un asyncio.Event",
    "gdd_notion_sync.unpause_gdd_full_sync": "débloque un asyncio.Event",
    "graph_generation.get_batch_generate_from_nodes_job": "lit l'état en mémoire d'une tâche de la boucle",
    "graph_generation_stream.stream_generate_node_job": "s'abonne au flux d'une tâche de la boucle",
    "scene_lots.abandon_scene_lot": "annule la tâche asyncio du lot",
    "scene_lots.acknowledge_scene_lot_results": "écrit l'état du lot que sa tâche écrit aussi",
    "scene_lots.cancel_scene_lot": "annule la tâche asyncio du lot",
    "scene_lots.get_scene_lot": "lit l'état du lot que sa tâche écrit",
    "scene_lots.get_scene_lot_for_dialogue": "lit l'état du lot que sa tâche écrit",
    "streaming.stream_job": "s'abonne au flux d'une tâche de la boucle",
}


def _awaits(handler: Callable[..., Any]) -> bool:
    """La route attend-elle quelque chose, ou garde-t-elle la boucle de bout en bout ?"""
    tree = ast.parse(textwrap.dedent(inspect.getsource(handler)))
    return any(isinstance(node, (ast.Await, ast.AsyncFor, ast.AsyncWith)) for node in ast.walk(tree))


def test_a_route_that_awaits_nothing_leaves_the_event_loop() -> None:
    """FastAPI ne joue dans un thread que les routes déclarées sans ``async``."""
    handlers = {
        inspect.unwrap(context.original_route.endpoint)
        for context in api_routes(app)
        if context.original_route.endpoint.__module__.startswith("api.routers.")
    }
    assert len(handlers) > 150, "routes non trouvées : le test ne prouverait rien"
    holding = {
        f"{handler.__module__.removeprefix('api.routers.')}.{handler.__name__}"
        for handler in handlers
        if inspect.iscoroutinefunction(handler) and not _awaits(handler)
    }

    assert holding == set(LOOP_OWNED_ROUTES)


def test_principal_is_resolved_on_the_loop() -> None:
    """Résolu à chaque requête, le compte n'occupe pas une place du threadpool."""
    assert inspect.iscoroutinefunction(auth.get_current_user)
    assert inspect.iscoroutinefunction(auth.get_current_user_or_none)


def test_login_keeps_its_rate_limit_off_the_loop() -> None:
    """Hors de la boucle, la connexion répond toujours 429 au-delà de son plafond."""
    threads: list[int] = []

    class RefusingAuthService:
        """Refuse tout le monde, et note le fil où tourne la vérification."""

        def authenticate_user(self, username: str, password: str) -> None:
            """Mot de passe toujours faux."""
            threads.append(threading.get_ident())

    limiter = Limiter(key_func=get_remote_address, storage_uri="memory://")
    limited_app = FastAPI()
    limited_app.state.limiter = limiter
    limited_app.add_exception_handler(RateLimitExceeded, rate_limit_exception_handler)
    limited_app.post("/login")(limiter.limit("2/minute")(auth.login))
    limited_app.dependency_overrides[get_auth_service] = RefusingAuthService

    @limited_app.get("/loop")
    async def loop_thread() -> int:
        """Fil de la boucle d'événements."""
        return threading.get_ident()

    with TestClient(limited_app, raise_server_exceptions=False) as client:
        loop = client.get("/loop").json()
        statuses = [
            client.post("/login", json={"username": "marc", "password": "faux"}).status_code
            for _ in range(3)
        ]

    assert statuses[2] == 429
    assert 429 not in statuses[:2]
    assert len(threads) == 2
    assert loop not in threads


def test_request_context_follows_the_handler_off_the_loop() -> None:
    """Le compte facturé, posé par le middleware sur la boucle, se lit dans le handler."""
    seen: list[str] = []

    class RecordingUsageService:
        """Note le compte facturé visible depuis le handler."""

        def get_all_dialogues_costs(self) -> list[dict[str, Any]]:
            """Aucun dialogue."""
            seen.append(get_billable_user_id())
            return []

    app.dependency_overrides[get_llm_usage_service] = RecordingUsageService
    try:
        response = TestClient(app).get("/api/v1/llm-usage/dialogues/costs")
    finally:
        app.dependency_overrides.pop(get_llm_usage_service, None)

    assert response.status_code == 200
    assert seen == ["admin"]
