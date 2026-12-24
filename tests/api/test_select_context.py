"""``POST /api/v1/context/select-context`` : vrai sélecteur sur mini-GDD, modèle joué."""
from __future__ import annotations

import json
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
from services.context_search_stops import ContextSearchStops
from services.document_persistence_service import DialogueAccessDeniedError
from services.llm_call_provenance import report_llm_cost
from services.llm_pricing_service import LLMPricingService
from services.rlm_context_selector import RLMContextSelector
from tests.fixtures.mini_gdd import AMBRE, GUILDE, REPUTATION, flag_id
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
    assert set(body) == {"selected_elements", "context", "trace", "cost_eur"}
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


def test_estimate_gives_the_ceiling_in_euros(client: TestClient, api: SimpleNamespace) -> None:
    """Coût au plus, converti par le serveur, sans tour."""
    model = api.play([submit()])

    response = client.get(f"{URL}/estimate")

    assert response.json() == {"max_cost_eur": pytest.approx(0.042 * 0.92, abs=1e-6)}
    assert model.requests == []


def _spending(steps: Sequence[Step], cost_usd: float) -> ClosingClient:
    """Modèle joué dont chaque tour inscrit une dépense."""
    model = ClosingClient(steps)
    turn = model.run_tool_turn

    async def billed(**options: Any) -> Any:
        """Tour facturé, réussi ou non."""
        try:
            return await turn(**options)
        finally:
            report_llm_cost(cost_usd)

    model.run_tool_turn = billed  # type: ignore[method-assign]
    return model


@pytest.mark.parametrize(
    ("steps", "turns"),
    [([[("count", {})], submit()], 2), ([[("count", {})], RuntimeError("panne")], 2)],
    ids=["reussie", "en-echec"],
)
def test_real_cost_covers_every_turn(
    client: TestClient, api: SimpleNamespace, steps: Sequence[Step], turns: int
) -> None:
    """Dépense réelle en euros, tours en échec compris."""
    api.client = _spending(steps, 0.01)

    body = client.post(URL, json={"user_instructions": "Une scène"}).json()

    assert body["cost_eur"] == pytest.approx(turns * 0.01 * 0.92)


def test_stop_during_a_turn_lets_it_finish_and_starts_no_other(
    client: TestClient, api: SimpleNamespace
) -> None:
    """Interrompre : le tour en vol est compté, aucun ne le suit ; un arrêt ne sert qu'une fois."""
    model = _spending([[("count", {})], submit(element(AMBRE))], 0.01)
    billed = model.run_tool_turn

    async def stopped_meanwhile(**options: Any) -> Any:
        """L'auteur clique Interrompre pendant ce tour."""
        assert client.post(f"{URL}/recherche-1/cancel").status_code == 204
        return await billed(**options)

    model.run_tool_turn = stopped_meanwhile  # type: ignore[method-assign]
    api.client = model

    body = client.post(URL, json={"user_instructions": "Une scène", "search_id": "recherche-1"}).json()

    assert body["trace"]["fallback_reason"] == "cancelled" and body["trace"]["turns"] == 1
    assert body["selected_elements"] == {} and body["cost_eur"] == pytest.approx(0.0092)

    api.play([submit(element(AMBRE))])
    again = client.post(URL, json={"user_instructions": "Une scène", "search_id": "recherche-1"}).json()
    assert again["trace"]["fallback_reason"] is None


def test_stop_received_before_the_search_prevents_any_turn(client: TestClient, api: SimpleNamespace) -> None:
    """Les deux requêtes partent de deux connexions : l'arrêt peut arriver le premier."""
    model = api.play([submit(element(AMBRE))])
    client.post(f"{URL}/recherche-2/cancel")

    body = client.post(URL, json={"user_instructions": "Une scène", "search_id": "recherche-2"}).json()

    assert body["trace"]["fallback_reason"] == "cancelled"
    assert model.requests == [] and body["cost_eur"] == 0


def test_stop_belongs_to_its_author() -> None:
    """Un auteur n'arrête pas la recherche d'un autre."""
    stops = ContextSearchStops()
    stops.stop("alice", "s")

    assert stops.is_stopped("alice", "s") and not stops.is_stopped("bob", "s")
    stops.forget("alice", "s")
    assert not stops.is_stopped("alice", "s")


def test_sections_are_named_and_additions_told_apart(client: TestClient, api: SimpleNamespace) -> None:
    """Fiche imposée : sections habituelles puis ajoutées ; choisie : les siennes ; entière : aucune."""
    api.play([submit(
        element(AMBRE, include_sections=["sections.biographie"]),
        element(GUILDE, mode="excerpt", include_sections=["sections.but"]),
        element(flag_id(1)),
    )])

    body = client.post(URL, json={"user_instructions": "Une scène", "hints": AMBRE_HINT}).json()

    chosen = body["selected_elements"]
    ambre = chosen["characters"]["Ambre du Quai"]["sections"]
    assert [section for section in ambre if section["added"]] == [
        {"path": "sections.biographie", "title": "Biographie", "added": True}
    ]
    assert ambre[-1]["added"] and "Occupation" in [section["title"] for section in ambre]
    assert chosen["communities"]["Guilde des Prêteurs"]["sections"] == [
        {"path": "sections.but", "title": "But", "added": True}
    ]
    assert [chosen["characters"]["Ambre du Quai"]["sections_chosen"],
            chosen["communities"]["Guilde des Prêteurs"]["sections_chosen"]] == [True, True]
    assert [flag["sections"] for flag in chosen["flags"].values()] == [[]]
    assert {entry["name"] for group in chosen.values() for entry in group.values()} >= {
        "Ambre du Quai", "Guilde des Prêteurs",
    }


def test_plain_excerpts_are_not_marked_as_chosen_sections(client: TestClient, api: SimpleNamespace) -> None:
    """Extrait habituel, imposé ou choisi : le modèle n'a pris aucune section, la ligne dira EXTRAIT."""
    api.play([submit(element(GUILDE, mode="excerpt"))])

    chosen = client.post(
        URL, json={"user_instructions": "Une scène", "hints": AMBRE_HINT}
    ).json()["selected_elements"]

    for fiche in (chosen["characters"]["Ambre du Quai"], chosen["communities"]["Guilde des Prêteurs"]):
        assert not fiche["sections_chosen"] and not any(section["added"] for section in fiche["sections"])


def test_guest_and_anonymous_are_refused(
    client: TestClient, api: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Sans session : 401. Invité : 403. Aucun tour."""
    model = api.play([submit()])
    monkeypatch.setattr(dependencies.get_security_config(), "disable_auth", False)
    assert client.post(URL, json={"user_instructions": "Une scène"}).status_code == 401

    app.dependency_overrides[get_current_user] = lambda: {"id": "guest-1", "username": "invite", "role": "guest"}
    assert client.post(URL, json={"user_instructions": "Une scène"}).status_code == 403
    assert client.get(f"{URL}/estimate").status_code == 403
    assert client.post(f"{URL}/x/cancel").status_code == 403
    assert model.requests == []


def test_reader_of_the_scene_is_refused_before_any_turn(client: TestClient, api: SimpleNamespace) -> None:
    """Scène ouverte en lecture seule : 403, ni contrôle du budget ni tour."""
    model = api.play([submit()])
    persistence = MagicMock()
    persistence.is_registered.return_value = True
    persistence.require_edit.side_effect = DialogueAccessDeniedError("lecture seule")
    app.dependency_overrides[dependencies.get_document_persistence_service] = lambda: persistence
    try:
        response = client.post(URL, json={"user_instructions": "Une scène", "dialogue_id": "scene-lue"})
    finally:
        app.dependency_overrides.pop(dependencies.get_document_persistence_service)

    assert response.status_code == 403
    assert response.json()["error"]["code"] == "dialogue_access_denied"
    assert model.requests == []
    api.budget.check_budget.assert_not_called()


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


# --- État des fiches choisies (story 15.6) ---


def _found(page_id: str, include: List[str]) -> Dict[str, Any]:
    """Fiche choisie, telle que le front la renvoie."""
    return {
        "id": page_id, "mode": "excerpt", "section_filters": {"include": include},
        "justification": {"reason": "deduction", "proof": None},
    }


@pytest.mark.parametrize("role", ["admin", "guest"])
def test_status_reads_the_loaded_gdd_without_model(client: TestClient, api: SimpleNamespace, role: str) -> None:
    """Fiche partie et sections parties, par type et id ; un invité lit, aucun tour ni budget."""
    app.dependency_overrides[get_current_user] = lambda: {"id": "1", "username": role, "role": role}
    model = api.play([submit()])
    gone = "90000000-0000-4000-8000-000000000009"
    body = {"selected_elements": {"characters": {
        "Ambre du Quai": _found(AMBRE, ["Nom", "sections.biographie"]),
        "Le Veilleur": _found(HOMONYMS[0], ["Nom", "sections.disparue"]),
        "Perdu": _found(gone, ["Nom"]),
    }}, "searched": False}

    response = client.post(f"{URL}/status", json=body)

    assert response.status_code == 200, response.text
    assert response.json() == {"missing": {"characters": [gone]}, "sections_gone": {"characters": [HOMONYMS[0]]}}
    assert model.requests == []
    api.budget.check_budget.assert_not_called()


def test_status_fails_when_the_gdd_is_not_loaded(client: TestClient, api: SimpleNamespace) -> None:
    """GDD non chargé : une erreur, jamais « toutes les fiches sont parties »."""
    api.builder._element_resolver = None

    response = client.post(f"{URL}/status", json={"selected_elements": {"characters": {"X": _found(AMBRE, ["Nom"])}}})

    assert response.status_code == 500


def test_dummy_client_plays_the_script_file(
    client: TestClient, api: SimpleNamespace, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Fichier relu à chaque recherche ; illisible : le repli d'un modèle sans outils."""
    script = tmp_path / "script.json"
    monkeypatch.setenv("DUMMY_TOOL_SCRIPT", str(script))

    def search() -> Dict[str, Any]:
        api.client = DummyLLMClient(delay_seconds=0)
        return client.post(URL, json={"user_instructions": "Une scène"}).json()

    script.write_text(json.dumps([[["count", {}]], submit(element(AMBRE))]), encoding="utf-8")
    first = search()
    script.write_text(json.dumps([submit(element(REPUTATION))]), encoding="utf-8")
    second = search()
    script.write_text("[", encoding="utf-8")

    assert first["trace"]["turns"] == 2 and list(first["selected_elements"]) == ["characters"]
    assert list(second["selected_elements"]) == ["game_systems"]
    assert search()["trace"]["fallback_reason"] == "tools_unsupported"
