"""Les handlers qui ne font que lire un gros fichier, hacher ou convertir quittent la boucle.

Un seul worker sert tous les auteurs et tous les flux SSE : chacun de ces handlers, déclaré
``async def`` sans rien attendre, arrêtait tout le monde le temps de son calcul.
"""
import inspect
import threading
from typing import Any, Callable

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from api.dependencies import get_auth_service, get_llm_usage_service
from api.main import app
from api.middleware.billable_user_context import get_billable_user_id
from api.middleware.rate_limiter import rate_limit_exception_handler
from api.routers import auth, dialogues, graph_io, llm_usage, logs


@pytest.mark.parametrize(
    "handler",
    [
        auth.login,
        auth.change_own_password,
        dialogues.batch_download_unity_dialogues,
        dialogues.batch_export_unity_dialogues,
        dialogues.batch_preview_unity_dialogue_export,
        dialogues.download_unity_dialogue,
        dialogues.preview_unity_dialogue_export,
        dialogues.validate_document_schema,
        graph_io.load_graph,
        llm_usage.export_usage,
        llm_usage.get_all_dialogues_costs,
        llm_usage.get_dialogue_context_relevance_history,
        llm_usage.get_dialogue_costs,
        llm_usage.get_generation_logs,
        llm_usage.get_node_context_relevance,
        llm_usage.get_node_context_section_usage,
        llm_usage.get_usage_history,
        llm_usage.get_usage_statistics,
        llm_usage.mark_node_deleted,
        logs.get_log_statistics,
        logs.list_log_files,
        logs.search_logs,
    ],
    ids=lambda handler: f"{handler.__module__.rsplit('.', 1)[-1]}.{handler.__name__}",
)
def test_blocking_handler_runs_in_the_threadpool(handler: Callable[..., Any]) -> None:
    """FastAPI ne sort de la boucle que les handlers déclarés sans ``async``."""
    assert not inspect.iscoroutinefunction(handler)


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
