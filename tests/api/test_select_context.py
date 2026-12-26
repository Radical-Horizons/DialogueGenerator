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
from core.llm.answers import CallUsage
from core.llm.tool_calling import ToolTurnError
from services import gdd_catalog
from services.context_search_stops import ContextSearchStops
from services.dialogue_access import DialogueAccessDeniedError
from services.gdd_passage_selector import GddPassageSelector
from services.llm_call_provenance import BilledCall, report_llm_cost
from services.llm_pricing_service import LLMPricingService
from tests.fixtures.mini_gdd import AMBRE
from tests.fixtures.scripted_selection import (
    HOMONYMS,
    ScriptedClient,
    Step,
    build_selection_gdd,
    choose,
)

URL = "/api/v1/context/select-context"
AMBRE_HINT = {"characters": ["Ambre du Quai"]}
SCENE = "Ambre du Quai au port, sa dette envers la Guilde des Prêteurs"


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
    state = SimpleNamespace(client=ClosingClient([choose()]), budget=MagicMock())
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
    model = api.play([choose("a grandi", "Flag_double", "change le prix", "compte les")])
    ask = "Ambre du Quai au port, le Veilleur, sa réputation, Flag_double"

    response = client.post(URL, json={"user_instructions": ask, "seed": 3})

    assert response.status_code == 200, response.text
    body = response.json()
    assert set(body) == {"selected_elements", "context", "trace", "cost_eur"}
    assert body["selected_elements"]["characters"]["Ambre du Quai"]["id"] == AMBRE
    assert sorted(rendered(body, "characters")) == ["Ambre du Quai", "Le Veilleur", "Le Veilleur"]
    assert rendered(body, "flags") == ["Flag_double"] * 2 and rendered(body, "game_systems") == ["Réputation"]
    trace = body["trace"]
    assert trace["fallback_reason"] is None and trace["seed"] == 3 and trace["passages"] == 6
    assert trace["context_tokens"] == body["context"]["metadata"]["totalTokens"] > 0
    assert model.closed


@pytest.mark.parametrize(
    ("steps", "seconds", "reason"),
    [
        pytest.param([RuntimeError("panne")], 60.0, "llm_error", id="erreur-du-modele"),
        pytest.param(
            [ToolTurnError("Coupée", CallUsage(900, 100, 1000), output_limit_reached=True)], 60.0, "token_limit",
            id="reponse-coupee",
        ),
        pytest.param([30.0], 0.02, "time_limit", id="limite-de-duree"),
        pytest.param(None, 60.0, "tools_unsupported", id="pas-de-cle"),
    ],
)
def test_model_failure_returns_the_imposed_context(
    client: TestClient, api: SimpleNamespace, monkeypatch: pytest.MonkeyPatch,
    steps: Any, seconds: float, reason: str,
) -> None:
    """Repli en 200 : contexte des fiches imposées, cause tracée ; vide sans fiche imposée."""
    monkeypatch.setattr(GddPassageSelector, "MAX_SECONDS", seconds)
    for hints, expected in ((AMBRE_HINT, ["Ambre du Quai"]), ({}, [])):
        if steps is None:
            api.client = DummyLLMClient()
        else:
            api.play(steps)

        response = client.post(URL, json={"user_instructions": SCENE, "hints": hints})

        assert response.status_code == 200, response.text
        body = response.json()
        assert body["trace"]["fallback_reason"] == reason
        assert rendered(body, "characters") == expected
        assert bool(body["context"]["sections"]) is bool(expected)
        assert (body["trace"]["context_tokens"] > 0) is bool(expected)


def test_budget_is_checked_at_the_selection_model_price(client: TestClient, api: SimpleNamespace) -> None:
    """Quota dépassé par l'estimation : 429, aucun tour ; prix du modèle économique sur le plafond."""
    model = api.play([choose()])
    api.budget.check_budget.return_value = {"allowed": False, "percentage": 100.0, "warning": "Quota atteint"}

    response = client.post(URL, json={"user_instructions": "Une scène"})

    assert response.status_code == 429
    assert response.json()["error"]["code"] == "QUOTA_EXCEEDED"
    assert model.requests == [] and model.closed
    expected = LLMPricingService().calculate_cost(
        model_name=ModelNames.ECONOMY, prompt_tokens=20000, completion_tokens=4000, service_tier="fast"
    )
    assert expected == pytest.approx(0.008)
    assert api.budget.check_budget.call_args.kwargs["estimated_cost"] == pytest.approx(expected)
    assert URL not in GENERATION_ENDPOINTS


def test_estimate_gives_the_ceiling_in_euros(client: TestClient, api: SimpleNamespace) -> None:
    """Coût au plus, converti par le serveur, sans tour."""
    model = api.play([choose()])

    response = client.get(f"{URL}/estimate")

    assert response.json() == {"max_cost_eur": pytest.approx(0.008 * 0.92, abs=1e-6)}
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
            report_llm_cost(BilledCall(cost_usd, prompt_tokens=9_000, completion_tokens=200))

    model.run_tool_turn = billed  # type: ignore[method-assign]
    return model


@pytest.mark.parametrize("step", [choose(), RuntimeError("panne")], ids=["reussie", "en-echec"])
def test_real_cost_is_returned(client: TestClient, api: SimpleNamespace, step: Step) -> None:
    """Dépense réelle en euros, appel en échec compris."""
    api.client = _spending([step], 0.01)

    body = client.post(URL, json={"user_instructions": SCENE}).json()

    assert body["cost_eur"] == pytest.approx(0.0092)


def test_stop_during_the_call_counts_it_and_drops_its_result(client: TestClient, api: SimpleNamespace) -> None:
    """Interrompre : l'appel parti est compté, son résultat abandonné ; un arrêt ne sert qu'une fois."""
    model = _spending([choose("a grandi")], 0.01)
    billed = model.run_tool_turn

    async def stopped_meanwhile(**options: Any) -> Any:
        """L'auteur clique Interrompre pendant l'appel."""
        assert client.post(f"{URL}/recherche-1/cancel").status_code == 204
        return await billed(**options)

    model.run_tool_turn = stopped_meanwhile  # type: ignore[method-assign]
    api.client = model

    body = client.post(URL, json={"user_instructions": SCENE, "search_id": "recherche-1"}).json()

    assert body["trace"]["fallback_reason"] == "cancelled"
    assert body["selected_elements"] == {} and body["cost_eur"] == pytest.approx(0.0092)

    api.play([choose("a grandi")])
    again = client.post(URL, json={"user_instructions": SCENE, "search_id": "recherche-1"}).json()
    assert again["trace"]["fallback_reason"] is None


def test_stop_received_before_the_search_prevents_the_call(client: TestClient, api: SimpleNamespace) -> None:
    """Les deux requêtes partent de deux connexions : l'arrêt peut arriver le premier."""
    model = api.play([choose("a grandi")])
    client.post(f"{URL}/recherche-2/cancel")

    body = client.post(URL, json={"user_instructions": SCENE, "search_id": "recherche-2"}).json()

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
    api.play([choose("a grandi", "Tenir les dettes", "Flag_double")])

    body = client.post(URL, json={"user_instructions": f"{SCENE}, pose Flag_double", "hints": AMBRE_HINT}).json()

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
    assert [flag["sections"] for flag in chosen["flags"].values()] == [[], []]
    assert chosen["communities"]["Guilde des Prêteurs"]["section_filters"]["passages"] == {
        "sections.but": ["Tenir les dettes."]
    }
    assert {entry["name"] for group in chosen.values() for entry in group.values()} >= {
        "Ambre du Quai", "Guilde des Prêteurs",
    }


def test_plain_excerpt_is_not_marked_as_chosen(client: TestClient, api: SimpleNamespace) -> None:
    """Fiche imposée dont le modèle n'a rien pris : extrait habituel, la ligne dira EXTRAIT."""
    api.play([choose()])

    body = client.post(URL, json={"user_instructions": SCENE, "hints": AMBRE_HINT}).json()

    ambre = body["selected_elements"]["characters"]["Ambre du Quai"]
    assert not ambre["sections_chosen"] and not any(section["added"] for section in ambre["sections"])


def test_estimate_indexes_the_gdd_for_the_search_to_come(
    client: TestClient, api: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Ouvrir le tiroir prépare l'index : la recherche qui suit ne le construit pas."""
    built: List[Any] = []
    real = gdd_catalog._Corpus
    monkeypatch.setattr(gdd_catalog, "_Corpus", lambda sources: built.append(sources) or real(sources))

    assert client.get(f"{URL}/estimate").status_code == 200
    assert len(built) == 1
    assert client.post(URL, json={"user_instructions": SCENE}).status_code == 200
    assert len(built) == 1


def test_guest_and_anonymous_are_refused(
    client: TestClient, api: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Sans session : 401. Invité : 403. Aucun tour."""
    model = api.play([choose()])
    monkeypatch.setattr(dependencies.get_security_config(), "disable_auth", False)
    assert client.post(URL, json={"user_instructions": "Une scène"}).status_code == 401

    app.dependency_overrides[get_current_user] = lambda: {"id": "guest-1", "username": "invite", "role": "guest"}
    assert client.post(URL, json={"user_instructions": "Une scène"}).status_code == 403
    assert client.get(f"{URL}/estimate").status_code == 403
    assert client.post(f"{URL}/x/cancel").status_code == 403
    assert model.requests == []


def test_reader_of_the_scene_is_refused_before_any_turn(client: TestClient, api: SimpleNamespace) -> None:
    """Scène ouverte en lecture seule : 403, ni contrôle du budget ni tour."""
    model = api.play([choose()])
    persistence = MagicMock()
    persistence.access.is_registered.return_value = True
    persistence.access.require_edit.side_effect = DialogueAccessDeniedError("lecture seule")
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
    model = api.play([choose()])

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
    model = api.play([choose()])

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
    real = gdd_catalog._Corpus
    monkeypatch.setattr(gdd_catalog, "_Corpus", lambda sources: built.append(sources) or real(sources))

    for _ in range(2):
        api.play([choose("Flag_double")])
        assert client.post(URL, json={"user_instructions": "Pose Flag_double"}).status_code == 200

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
    model = api.play([choose()])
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
    """Fichier relu à chaque recherche, passages désignés par leur texte ; illisible : le repli d'un modèle sans outils."""
    script = tmp_path / "script.json"
    monkeypatch.setenv("DUMMY_TOOL_SCRIPT", str(script))

    def search() -> Dict[str, Any]:
        api.client = DummyLLMClient(delay_seconds=0)
        return client.post(URL, json={"user_instructions": f"{SCENE}, sa réputation"}).json()

    script.write_text(json.dumps([choose("a grandi")]), encoding="utf-8")
    first = search()
    script.write_text(json.dumps([choose("change le prix")]), encoding="utf-8")
    second = search()
    script.write_text("[", encoding="utf-8")

    assert list(first["selected_elements"]) == ["characters"]
    assert list(second["selected_elements"]) == ["game_systems"]
    assert search()["trace"]["fallback_reason"] == "tools_unsupported"
