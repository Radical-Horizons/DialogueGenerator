"""Fixtures partagées des tests d'API."""
from __future__ import annotations

from pathlib import Path
from typing import Any, Callable, Iterator
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import (
    get_config_service,
    get_document_persistence_service,
    get_llm_usage_service,
)
from api.main import app
from api.routers.auth import get_current_user
from core.prompt.prompt_engine import BuiltPrompt
from services.configuration_service import ConfigurationService
from services.opening_request import GenerateUnityDialogueRequest
from services.repositories.sqlite.connection import DatabaseConnection
from tests.api.guest_support import Site
from tests.api.llm_usage_support import Usage


@pytest.fixture
def opening_prompt() -> Callable[..., BuiltPrompt]:
    """Prompt de la première réplique d'une scène, tel que le modèle le reçoit, depuis les champs de la demande."""

    def build(**fields: Any) -> BuiltPrompt:
        factory = app.state.container.get_graph_prompt_context_factory()
        return factory.build_opening(GenerateUnityDialogueRequest(**fields))

    return build


@pytest.fixture
def usage(client: TestClient, tmp_path: Path, isolated_app_database: DatabaseConnection) -> Iterator[Usage]:
    """Deux comptes, aucun appel ni scène."""
    for user_id in ("auteur-a", "auteur-b"):
        isolated_app_database.execute(
            """
            INSERT INTO users(id, username, role, is_active, created_at, updated_at)
            VALUES (?, ?, 'writer', 1, datetime('now'), datetime('now'))
            """,
            (user_id, user_id),
        )
    state = Usage(client, tmp_path, isolated_app_database)
    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.return_value = state.scenes
    config.get_unity_journal_path.return_value = state.journals
    app.dependency_overrides[get_llm_usage_service] = lambda: state.service
    app.dependency_overrides[get_document_persistence_service] = lambda: state.persistence
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_current_user] = lambda: state.reader
    try:
        yield state
    finally:
        for dependency in (
            get_llm_usage_service,
            get_document_persistence_service,
            get_config_service,
            get_current_user,
        ):
            app.dependency_overrides.pop(dependency, None)


@pytest.fixture
def site(seeded_auth_client: TestClient, tmp_path: Path) -> Iterator[Site]:
    """Site public sans aucune scène, authentification stricte."""
    scenes = tmp_path / "Assets" / "Dialogue"
    scenes.mkdir(parents=True)
    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.return_value = scenes
    config.get_unity_layouts_path.return_value = tmp_path / "Assets" / "Layouts"
    config.get_unity_journal_path.return_value = tmp_path / "Assets" / "Journal"
    app.dependency_overrides[get_config_service] = lambda: config
    try:
        yield Site(seeded_auth_client, scenes)
    finally:
        app.dependency_overrides.pop(get_config_service, None)
