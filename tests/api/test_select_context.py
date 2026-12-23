"""``POST /api/v1/context/select-context`` : vrai sélecteur sur mini-GDD, modèle joué."""
from __future__ import annotations

import logging
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Dict, Iterator, List, Sequence
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

import api.dependencies as dependencies
from api.main import app
from api.middleware.cost_governance import GENERATION_ENDPOINTS
from api.routers import context_select
from api.routers.auth import get_current_user
from constants import ModelNames
from core.llm.llm_client import DummyLLMClient
from core.llm.tool_calling import ToolTurnUsage
from services import gdd_tools_provider
from services.llm_pricing_service import LLMPricingService
from services.rlm_context_selector import RLMContextSelector
from tests.fixtures.mini_gdd import AMBRE, REPUTATION, flag_id
from tests.fixtures.scripted_selection import (
    HOMONYMS,
    ScriptedClient,
    Step,
    build_selection_gdd,
    element,
    submit,
)

URL = "/api/v1/context/select-context"
AMBRE_HINT = {"characters": ["Ambre du Quai"]}


class ClosingClient(ScriptedClient):
    """Modèle joué qui note sa fermeture."""

    closed = False

    async def close(self) -> None:
        """Note la fermeture."""
        self.closed = True


@pytest.fixture
def api(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[SimpleNamespace]:
    """Route branchée sur le mini-GDD ; ``play`` choisit le modèle, ``budget`` la réponse du contrôle."""
    monkeypatch.setenv("GDD_DISK_CACHE", "false")
    builder, pages = build_selection_gdd(tmp_path / "gdd")
    state = SimpleNamespace(client=ClosingClient([submit()]), budget=MagicMock())
    state.budget.check_budget.return_value = {"allowed": True, "percentage": 10.0}

    def play(steps: Sequence[Step], **options: Any) -> ClosingClient:
        """Remplace le modèle joué."""
        state.client = ClosingClient(steps, **options)
        return state.client

    state.play = play
    state.builder = builder
    monkeypatch.setattr(dependencies, "create_selection_client", lambda *_: state.client)
    overrides = {
        dependencies.get_context_builder: lambda: builder,
        dependencies.get_gdd_system_pages: lambda: pages,
        dependencies.get_cost_governance_service: lambda: state.budget,
    }
    app.dependency_overrides.update(overrides)
    yield state
    for dependency in (*overrides, get_current_user):
        app.dependency_overrides.pop(dependency, None)


def rendered(body: Dict[str, Any], category: str) -> List[str]:
    """Noms des fiches rendues d'une catégorie."""
    return [
        item["name"]
        for section in body["context"]["sections"]
        for group in section["categories"]
        if group["type"] == category
        for item in group["items"]
    ]


def test_success_returns_selection_context_and_trace(client: TestClient, api: SimpleNamespace) -> None:
    """Fiches, flag, système et homonymes choisis : tous dans le contexte, compté ; client fermé."""
    model = api.play([
        [("search_bm25", {"query": "contrebande"})],
        submit(element(AMBRE), element(flag_id(1)), element(REPUTATION), *(element(ref) for ref in HOMONYMS)),
    ])

    response = client.post(URL, json={"user_instructions": "Ambre au port", "seed": 3})

    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == {"selected_elements", "context", "trace"}
    assert body["selected_elements"]["characters"]["Ambre du Quai"]["id"] == AMBRE
    assert sorted(rendered(body, "characters")) == ["Ambre du Quai", "Le Veilleur", "Le Veilleur"]
    assert rendered(body, "flags") == ["Flag_double"] and rendered(body, "game_systems") == ["Réputation"]
    trace = body["trace"]
    assert trace["fallback_reason"] is None and trace["seed"] == 3 and trace["turns"] == 2
    assert trace["context_tokens"] == body["context"]["metadata"]["totalTokens"] > 0
    assert model.closed


@pytest.mark.parametrize(
    ("steps", "usage", "seconds", "reason"),
    [
        pytest.param([RuntimeError("panne")], 1100, 120.0, "llm_error", id="erreur-du-modele"),
        pytest.param([[("count", {})] * 51], 1100, 120.0, "tool_call_limit", id="limite-d-appels"),
        pytest.param([[("count", {})]], 80000, 120.0, "token_limit", id="limite-de-tokens"),
        pytest.param([[("count", {})]], 1100, 0.0, "time_limit", id="limite-de-duree"),
        pytest.param(None, 0, 120.0, "tools_unsupported", id="pas-de-cle"),
    ],
)
def test_model_failure_returns_the_imposed_context(
    client: TestClient, api: SimpleNamespace, monkeypatch: pytest.MonkeyPatch,
    steps: Any, usage: int, seconds: float, reason: str,
) -> None:
    """Repli en 200 : contexte des fiches imposées, cause tracée ; vide sans fiche imposée."""
    monkeypatch.setattr(RLMContextSelector, "MAX_EXPLORATION_SECONDS", seconds)
    for hints, expected in ((AMBRE_HINT, ["Ambre du Quai"]), ({}, [])):
        if steps is None:
            api.client = DummyLLMClient()
        else:
            api.play(steps, usage=ToolTurnUsage(usage - 100, 100, usage))

        response = client.post(URL, json={"user_instructions": "Une scène", "hints": hints})

        assert response.status_code == 200, response.text
        body = response.json()
        assert body["trace"]["fallback_reason"] == reason
        assert rendered(body, "characters") == expected
        assert bool(body["context"]["sections"]) is bool(expected)
        assert (body["trace"]["context_tokens"] > 0) is bool(expected)


def test_budget_is_checked_at_the_selection_model_price(client: TestClient, api: SimpleNamespace) -> None:
    """Quota dépassé par l'estimation : 429, aucun tour ; prix du modèle économique sur le plafond."""
    model = api.play([submit()])
    api.budget.check_budget.return_value = {"allowed": False, "percentage": 100.0, "warning": "Quota atteint"}

    response = client.post(URL, json={"user_instructions": "Une scène"})

    assert response.status_code == 429
    assert response.json()["error"]["code"] == "QUOTA_EXCEEDED"
    assert model.requests == [] and model.closed
    expected = LLMPricingService().calculate_cost(
        model_name=ModelNames.ECONOMY, prompt_tokens=135000, completion_tokens=15000, service_tier="fast"
    )
    assert expected == pytest.approx(0.042)
    assert api.budget.check_budget.call_args.kwargs["estimated_cost"] == pytest.approx(expected)
    assert URL not in GENERATION_ENDPOINTS


def test_guest_and_anonymous_are_refused(
    client: TestClient, api: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Sans session : 401. Invité : 403. Aucun tour."""
    model = api.play([submit()])
    monkeypatch.setattr(dependencies.get_security_config(), "disable_auth", False)
    assert client.post(URL, json={"user_instructions": "Une scène"}).status_code == 401

    app.dependency_overrides[get_current_user] = lambda: {"id": "guest-1", "username": "invite", "role": "guest"}
    assert client.post(URL, json={"user_instructions": "Une scène"}).status_code == 403
    assert model.requests == []


@pytest.mark.parametrize("payload", [{}, {"user_instructions": ""}, {"user_instructions": "  \n"}])
def test_missing_instruction_names_the_field(
    client: TestClient, api: SimpleNamespace, payload: Dict[str, Any]
) -> None:
    """Consigne absente ou vide : 422, champ nommé, aucun tour."""
    model = api.play([submit()])

    response = client.post(URL, json=payload)

    assert response.status_code == 422
    assert "user_instructions" in response.json()["error"]["details"]
    assert model.requests == []


@pytest.mark.parametrize(
    ("hint", "excluded"),
    [("Ambre du Quai", "ambre du quai"), ("La Passeuse", "Ambre du Quai"), ("Ambre du Quai", AMBRE)],
    ids=["nom", "alias", "id"],
)
def test_entry_both_imposed_and_excluded_is_refused(
    client: TestClient, api: SimpleNamespace, hint: str, excluded: str
) -> None:
    """Imposée et exclue, par nom, alias ou id : 422 qui la nomme, aucun tour."""
    model = api.play([submit()])

    response = client.post(
        URL, json={"user_instructions": "Une scène", "hints": {"characters": [hint]}, "exclude": [excluded]}
    )

    assert response.status_code == 422
    assert f"imposées et exclues : {hint}" in response.text
    assert model.requests == []


def test_rendering_failure_is_a_generic_error(
    client: TestClient, api: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """Panne du rendu : 500 sans détail ; le détail est dans les logs."""
    def broken(*_: Any, **__: Any) -> None:
        """Rendu en panne."""
        raise RuntimeError("secret interne")

    monkeypatch.setattr(api.builder, "build_context_json", broken)
    with caplog.at_level(logging.ERROR, logger=context_select.__name__):
        response = client.post(URL, json={"user_instructions": "Une scène"})

    assert response.status_code == 500
    assert "secret interne" not in response.text and "secret interne" in caplog.text


def test_two_requests_build_the_index_once(
    client: TestClient, api: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """GDD inchangé : le second appel réutilise l'index du premier."""
    built: List[Any] = []
    real = gdd_tools_provider._Corpus
    monkeypatch.setattr(gdd_tools_provider, "_Corpus", lambda sources: built.append(sources) or real(sources))

    for _ in range(2):
        api.play([submit(element(flag_id(1)))])
        assert client.post(URL, json={"user_instructions": "Une scène"}).status_code == 200

    assert len(built) == 1


def test_container_shares_one_system_pages_reader() -> None:
    """Un seul lecteur des pages système dans le container."""
    container = app.state.container

    assert container.get_gdd_system_pages() is container.get_gdd_system_pages()
