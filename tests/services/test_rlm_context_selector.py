"""Sélecteur de contexte : exploration, limites, vérification, repli."""
from __future__ import annotations

import asyncio
import logging
from typing import Any, Callable, Dict, Optional

import pytest
from pydantic import ValidationError

from constants import ModelNames
from core.llm.llm_client import DummyLLMClient
from core.llm.tool_calling import ToolTurn, ToolTurnError, ToolTurnUsage
from services.element_repository import ElementRepository
from services.gdd_system_pages import GddSystemPagesReader
from services.rlm_context_selector import (
    BUDGET_WARNING, SUBMIT_TOOL, TURN_OUTPUT_TOKENS, ImposedAndExcludedError, RLMContextSelector,
    create_selection_client,
)
from tests.fixtures.mini_gdd import AMBRE, BRUME, CORAIL_ESPECE, PORT, REPUTATION, flag_id
from tests.fixtures.scripted_selection import ScriptedClient, element, submit

@pytest.fixture
def selector(
    mini_repository: ElementRepository, mini_system_pages: GddSystemPagesReader
) -> Callable[[Any], RLMContextSelector]:
    """Fabrique un sélecteur sur le mini-GDD."""
    return lambda client: RLMContextSelector(mini_repository, client, mini_system_pages)


async def test_explores_then_returns_a_verified_selection(selector: Any) -> None:
    """Recherche puis soumission : fiche, mode, champs, justification et trace."""
    client = ScriptedClient([
        [("search_bm25", {"query": "contrebande sel"}), ("get_node", {"id": AMBRE})],
        submit(
            element(
                AMBRE, mode="excerpt", include_sections=["sections.biographie", "values.Occupation"],
                exclude_sections=["sections.secrets"], sections_reason="Sa dette", reason="mentioned_explicitly",
                proof="Ambre doit payer",
            ),
            element(PORT),
        ),
    ])

    result = await selector(client).select_context("Ambre doit payer sa dette au port", seed=7)

    ambre = result.selected_elements["characters"]["Ambre du Quai"]
    assert ambre.model_dump() == {
        "id": AMBRE,
        "name": None,
        "mode": "excerpt",
        "section_filters": {
            "include": ["sections.biographie", "values.Occupation"],
            "exclude": ["sections.secrets"],
            "reason": "Sa dette",
        },
        "justification": {
            "reason": "mentioned_explicitly", "proof": "Ambre doit payer",
            "search_trace": ["search_bm25", "get_node"],
        },
        "sections": [],
        "sections_chosen": False,
    }
    assert result.selected_elements["locations"]["Port-Gris"].section_filters is None
    trace = result.trace
    assert (trace.seed, trace.turns, trace.exploration_tokens) == (7, 2, 2200)
    assert [(c.turn, c.tool, c.ok) for c in trace.tool_calls] == [(1, "search_bm25", True), (1, "get_node", True)]
    assert [d.element for d in trace.decisions if d.action == "kept"] == ["Ambre du Quai", "Port-Gris"]
    assert trace.fallback_reason is None


async def test_field_submitted_in_both_lists_stays_excluded(selector: Any) -> None:
    """Champ gardé et retiré à la fois : il reste dans ``exclude``, qui l'emporte au rendu."""
    both = ["sections.biographie", "sections.secrets"]
    client = ScriptedClient([submit(element(AMBRE, include_sections=both, exclude_sections=["sections.secrets"]))])

    result = await selector(client).select_context("Ambre au port")

    filters = result.selected_elements["characters"]["Ambre du Quai"].section_filters
    assert (filters.include, filters.exclude) == (both, ["sections.secrets"])


async def test_conversation_replays_every_item_with_constant_settings(selector: Any) -> None:
    """Raisonnement et appels rejoués, un résultat par appel, consigne et outils inchangés."""
    client = ScriptedClient([[("count", {}), ("schema_overview", {})], submit()])

    await selector(client).select_context("Une scène")

    first, second = client.requests
    assert [i.get("type") for i in second["input_items"]] == [
        None, "reasoning", "function_call", "function_call", "function_call_output", "function_call_output",
    ]
    assert [i["call_id"] for i in second["input_items"][-2:]] == ["call_1_0", "call_1_1"]
    for key in ("instructions", "tools", "tool_choice", "reasoning_effort", "service_tier"):
        assert first[key] == second[key]
    assert len(first["tools"]) == 14
    remaining = client.outputs()[-1]["remaining"]
    assert remaining["calls"] == 48 and 0 < remaining["tokens"] < RLMContextSelector.MAX_EXPLORATION_TOKENS


async def test_hints_are_always_present(selector: Any) -> None:
    """Hint absent de la soumission : gardé, ``excerpt`` ou mode demandé ; hint inconnu écarté et tracé."""
    result = await selector(ScriptedClient([submit(element(PORT))])).select_context(
        "Une scène",
        hints={"characters": ["ambre du quai", "Brume", "Personne"], "machins": ["X"]},
        hints_mode={"Brume": "full"},
    )

    characters = result.selected_elements["characters"]
    assert {name: (e.mode, e.justification.reason) for name, e in characters.items()} == {
        "Ambre du Quai": ("excerpt", "hint_explicit"), "Brume": ("full", "hint_explicit"),
    }
    assert "Port-Gris" in result.selected_elements["locations"]
    assert {d.element for d in result.trace.decisions if d.action == "discarded"} == {"Personne", "X"}


async def test_model_never_refines_a_hint_asked_as_full(selector: Any) -> None:
    """Le mode vient de l'auteur ; le modèle précise les champs d'un extrait, pas d'une fiche entière."""
    proposal = {"mode": "excerpt", "include_sections": ["sections.biographie"]}
    client = ScriptedClient([submit(element(AMBRE, **proposal), element(BRUME, **proposal))])
    result = await selector(client).select_context(
        "Une scène", hints={"Personnages": ["La Passeuse", "Brume"]}, hints_mode={"La Passeuse": "full"}
    )

    characters = result.selected_elements["characters"]
    assert characters["Ambre du Quai"].mode == "full" and characters["Ambre du Quai"].section_filters is None
    assert characters["Brume"].section_filters.include == ["sections.biographie"]
    assert characters["Brume"].justification.reason == "hint_explicit"
    message = client.requests[0]["input_items"][0]["content"]
    assert f"id {AMBRE}, full)" in message and f"id {BRUME}, excerpt)" in message
    assert "garde toujours ses champs habituels" in message


async def test_fifty_first_call_falls_back_to_hints(selector: Any, caplog: pytest.LogCaptureFixture) -> None:
    """Le 51e appel n'est pas exécuté : hints seuls, cause tracée, avertissement journalisé."""
    client = ScriptedClient([[("count", {})] * 17])

    with caplog.at_level(logging.WARNING):
        result = await selector(client).select_context("Une scène", hints={"characters": ["Brume"]})

    assert result.trace.fallback_reason == "tool_call_limit"
    assert len(result.trace.tool_calls) == RLMContextSelector.MAX_TOOL_CALLS == 50
    assert list(result.selected_elements) == ["characters"]
    assert BUDGET_WARNING in caplog.text


async def test_fifty_calls_then_a_submission_is_accepted(selector: Any) -> None:
    """La soumission n'est pas un appel d'outil de plus ; le modèle a été prévenu avant."""
    client = ScriptedClient([[("count", {})] * 50, submit(element(PORT))])

    result = await selector(client).select_context("Une scène")

    assert result.trace.fallback_reason is None and "locations" in result.selected_elements
    outputs = client.outputs()
    assert "submit_now" not in outputs[0]["remaining"] and outputs[-1]["remaining"]["submit_now"] is True


async def test_turn_that_would_exceed_the_token_budget_is_not_sent(
    selector: Any, caplog: pytest.LogCaptureFixture
) -> None:
    """Le tour qui dépasserait 150 000 tokens n'est pas envoyé."""
    client = ScriptedClient([[("count", {})]], usage=ToolTurnUsage(60000, 1000, 61000))

    with caplog.at_level(logging.WARNING):
        result = await selector(client).select_context("Une scène", hints={"characters": ["Brume"]})

    # 61 000 dépensés, 61 000 à relire : 122 000, puis plus de place pour un troisième tour.
    assert len(client.requests) == 2
    assert result.trace.fallback_reason == "token_limit"
    assert result.trace.exploration_tokens == 122000 <= RLMContextSelector.MAX_EXPLORATION_TOKENS == 150000
    assert list(result.selected_elements["characters"]) == ["Brume"]
    assert BUDGET_WARNING in caplog.text


async def test_turn_output_is_capped_by_the_remaining_budget(selector: Any) -> None:
    """La réponse d'un tour ne peut pas franchir le plafond."""
    client = ScriptedClient([[("count", {})], submit()], usage=ToolTurnUsage(72000, 1000, 73000))

    await selector(client).select_context("Une scène")

    first, second = (request["max_output_tokens"] for request in client.requests)
    assert first == TURN_OUTPUT_TOKENS
    assert 1500 <= second < 150000 - 73000 - 73000


async def test_instructions_too_long_never_reach_the_model(selector: Any) -> None:
    """Une consigne qui remplit le budget à elle seule n'est pas envoyée."""
    client = ScriptedClient([submit()])

    result = await selector(client).select_context("brouillard salé " * 60000)

    assert client.requests == [] and result.trace.fallback_reason == "token_limit"


@pytest.mark.parametrize(
    ("client", "reason", "tokens"),
    [
        (ScriptedClient([RuntimeError("API en panne")]), "llm_error", 0),
        (ScriptedClient([ToolTurnError("Réponse incomplete", ToolTurnUsage(900, 100, 1000))]), "llm_error", 1000),
        (ScriptedClient([[]]), "no_submission", 1100),
        (DummyLLMClient(), "tools_unsupported", 0),
    ],
    ids=["erreur-api", "reponse-tronquee", "fin-sans-soumission", "client-sans-outils"],
)
async def test_model_failure_keeps_hints_without_raising(
    selector: Any, caplog: pytest.LogCaptureFixture, client: Any, reason: str, tokens: int
) -> None:
    """Tout échec du modèle rend les hints, trace la cause et compte ce qui a été facturé."""
    with caplog.at_level(logging.WARNING):
        result = await selector(client).select_context("Une scène", hints={"characters": ["Brume"]})

    assert result.trace.fallback_reason == reason and result.trace.fallback_detail
    assert result.trace.exploration_tokens == tokens
    assert list(result.selected_elements["characters"]) == ["Brume"]
    assert result.trace.fallback_detail in caplog.text


@pytest.mark.parametrize(
    ("spent", "cut", "reason"),
    [(73000, True, "token_limit"), (1000, True, "llm_error"), (73000, False, "llm_error")],
    ids=["plafond-abaisse", "plafond-normal", "autre-cause"],
)
async def test_answer_cut_by_the_remaining_budget_is_a_token_limit(
    selector: Any, caplog: pytest.LogCaptureFixture, spent: int, cut: bool, reason: str
) -> None:
    """Réponse coupée parce que le budget restant bornait la sortie : limite de tokens, pas panne du modèle."""
    error = ToolTurnError("Réponse incomplete", ToolTurnUsage(900, 100, 1000), output_limit_reached=cut)
    client = ScriptedClient([[("count", {})], error], usage=ToolTurnUsage(spent - 100, 100, spent))

    with caplog.at_level(logging.WARNING):
        result = await selector(client).select_context("Une scène", hints={"characters": ["Brume"]})

    assert result.trace.fallback_reason == reason
    assert (BUDGET_WARNING in caplog.text) is (reason == "token_limit")
    assert result.trace.exploration_tokens == spent + 1000


async def test_exploration_too_long_falls_back_to_hints(
    selector: Any, caplog: pytest.LogCaptureFixture, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Tour qui ne finit pas à temps : interrompu, hints seuls, cause tracée."""
    monkeypatch.setattr(RLMContextSelector, "MAX_EXPLORATION_SECONDS", 0.05)

    class SlowClient(ScriptedClient):
        """Modèle qui ne répond pas."""

        async def run_tool_turn(self, **request: Any) -> ToolTurn:
            """Attend bien au-delà de la limite."""
            self.requests.append(request)
            await asyncio.sleep(30)
            raise AssertionError("le tour aurait dû être interrompu")

    client = SlowClient([submit()])
    with caplog.at_level(logging.WARNING):
        result = await selector(client).select_context("Une scène", hints={"characters": ["Brume"]})

    assert result.trace.fallback_reason == "time_limit" and len(client.requests) == 1
    assert result.trace.exploration_tokens == result.trace.prompt_tokens > 0
    assert list(result.selected_elements["characters"]) == ["Brume"]
    assert BUDGET_WARNING in caplog.text


async def test_no_turn_is_sent_once_the_time_is_up(selector: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    """Temps écoulé avant un tour : rien n'est envoyé."""
    monkeypatch.setattr(RLMContextSelector, "MAX_EXPLORATION_SECONDS", 0.0)
    client = ScriptedClient([submit(element(PORT))])

    result = await selector(client).select_context("Une scène")

    assert result.trace.fallback_reason == "time_limit" and client.requests == []
    assert result.trace.exploration_tokens == 0


async def test_timeout_raised_by_the_client_is_a_model_error(selector: Any) -> None:
    """Un délai réseau du client n'est pas la limite de durée de l'exploration."""
    result = await selector(ScriptedClient([TimeoutError("réseau")])).select_context("Une scène")

    assert result.trace.fallback_reason == "llm_error"


async def test_cancelling_the_request_is_not_swallowed(selector: Any) -> None:
    """Une requête abandonnée annule la sélection au lieu de se replier."""

    class HangingClient(ScriptedClient):
        """Modèle qui ne répond pas."""

        async def run_tool_turn(self, **request: Any) -> ToolTurn:
            """Signale son départ puis attend."""
            self.requests.append(request)
            await asyncio.sleep(30)
            raise AssertionError("jamais atteint")

    client = HangingClient([submit()])
    task = asyncio.create_task(selector(client).select_context("Une scène"))
    while not client.requests:
        await asyncio.sleep(0.01)
    task.cancel()

    with pytest.raises(asyncio.CancelledError):
        await task


async def test_special_token_text_is_ordinary_text(selector: Any) -> None:
    """« <|endoftext|> » dans la consigne ne fait pas échouer le comptage de tokens."""
    result = await selector(ScriptedClient([submit(element(PORT))])).select_context("Une scène <|endoftext|> au port")

    assert result.trace.fallback_reason is None and "locations" in result.selected_elements


async def test_invalid_calls_and_submission_go_back_to_the_model(selector: Any) -> None:
    """Appels fautifs et soumission hors schéma : erreur rendue, comptée, exploration poursuivie."""
    client = ScriptedClient([
        [("efface_tout", {}), ("search_regex", {"pattern": "("})],
        [(SUBMIT_TOOL, {"elements": [{"id": AMBRE}]})],
        submit(element(AMBRE)),
    ])

    result = await selector(client).select_context("Une scène")

    assert [c.ok for c in result.trace.tool_calls] == [False, False, False]
    outputs = client.outputs()
    assert all(o["error"] for o in outputs) and outputs[-1]["remaining"]["calls"] == 47
    assert "Ambre du Quai" in result.selected_elements["characters"]


async def test_invented_entries_and_fields_are_discarded(selector: Any) -> None:
    """Fiche inventée, nom ambigu, doublon et champ inventé écartés et tracés ; le reste est gardé."""
    client = ScriptedClient([submit(
        element("Fiche rêvée"),
        element("Corail"),
        element(AMBRE, mode="excerpt", include_sections=["sections.biographie", "sections.inventee"]),
        element(AMBRE),
        element(BRUME, mode="excerpt", include_sections=["sections.inventee"]),
        element(CORAIL_ESPECE),
    )])

    result = await selector(client).select_context("Une scène")

    characters = result.selected_elements["characters"]
    assert characters["Ambre du Quai"].section_filters.include == ["sections.biographie"]
    assert characters["Brume"].section_filters is None
    assert result.selected_elements["species"]["Corail"].id == CORAIL_ESPECE
    discarded = [d.element for d in result.trace.decisions if d.action == "discarded"]
    assert discarded == [
        "Fiche rêvée", "Corail", "Ambre du Quai · sections.inventee", "Ambre du Quai", "Brume · sections.inventee",
    ]


async def test_same_name_flags_are_both_kept(selector: Any) -> None:
    """Deux flags homonymes gardent chacun leur entrée, sous leur id."""
    result = await selector(ScriptedClient([submit(element(flag_id(1)), element(flag_id(2)))])).select_context("Un flag")

    assert set(result.selected_elements["flags"]) == {flag_id(1), flag_id(2)}


async def test_only_the_author_asks_for_a_whole_system_page(selector: Any) -> None:
    """Page soumise entière : extrait. Imposée ``full`` : entière. Un flag sort toujours entier, sans filtre."""
    flag = element(flag_id(3), mode="excerpt", include_sections=["values.Portée"])
    submission = [submit(element(REPUTATION), flag)]

    chosen = (await selector(ScriptedClient(submission)).select_context("Une scène")).selected_elements
    imposed = (await selector(ScriptedClient(submission)).select_context(
        "Une scène", hints={"game_systems": ["Réputation"]}, hints_mode={"Réputation": "full"}
    )).selected_elements

    assert chosen["game_systems"]["Réputation"].mode == "excerpt"
    assert imposed["game_systems"]["Réputation"].mode == "full"
    assert (chosen["flags"]["Flag_003"].mode, chosen["flags"]["Flag_003"].section_filters) == ("full", None)


async def test_excluded_entry_is_never_selected(selector: Any) -> None:
    """Fiche exclue soumise par id : écartée. Imposée sous un autre nom : requête refusée sans appel."""
    result = await selector(ScriptedClient([submit(element(AMBRE), element(BRUME))])).select_context(
        "Une scène", exclude=["Ambre du Quai"]
    )

    assert list(result.selected_elements["characters"]) == ["Brume"]
    assert {d.element for d in result.trace.decisions if d.action == "discarded"} == {AMBRE}

    client = ScriptedClient([submit()])
    for hint, excluded in (("La Passeuse", "Ambre du Quai"), ("Ambre du Quai", AMBRE), (AMBRE, "La Passeuse")):
        with pytest.raises(ImposedAndExcludedError, match=f"Fiches à la fois imposées et exclues : {hint}"):
            await selector(client).select_context("Une scène", hints={"characters": [hint]}, exclude=[excluded])
    assert client.requests == []


async def test_hint_with_a_visible_homonym_stays_valid(selector: Any) -> None:
    """Un des deux flags homonymes exclu par id : l'autre reste imposé."""
    result = await selector(ScriptedClient([submit()])).select_context(
        "Une scène", hints={"flags": ["Flag_double"]}, exclude=[flag_id(1)]
    )

    assert [e.id for e in result.selected_elements["flags"].values()] == [flag_id(2)]


async def test_hint_also_excluded_is_refused(selector: Any) -> None:
    """Un nom imposé et exclu est une requête invalide, avant tout appel."""
    client = ScriptedClient([submit()])

    with pytest.raises(ValidationError, match="imposées et exclues"):
        await selector(client).select_context("Une scène", hints={"characters": ["Brume"]}, exclude=["brume"])

    assert client.requests == []


@pytest.mark.parametrize(
    ("instructions", "expected"),
    [
        ("Pose un FLAG de quête", True), ("Sa réputation baisse", True), ("Un test de force", True),
        ("Ouvre par une cut-scene", True), ("Pose Flag_perso_voknir_rencontre", True), ("Elle proteste contre le testament", False),
    ],
)
async def test_system_terms_ask_for_the_overview_first(selector: Any, instructions: str, expected: bool) -> None:
    """Un terme système impose ``schema_overview`` d'abord et des extraits plutôt que des pages."""
    client = ScriptedClient([submit()])

    await selector(client).select_context(instructions)

    message = client.requests[0]["input_items"][0]["content"]
    assert ("appelle d'abord `schema_overview`" in message) is expected
    assert ("jamais une page entière" in message) is expected


async def test_expansion_radius_reaches_the_tools(selector: Any) -> None:
    """Par défaut un saut ; zéro coupe les relations."""
    async def depth(**options: Optional[int]) -> Dict[str, Any]:
        client = ScriptedClient([[("get_related", {"id": AMBRE, "depth": 2})], submit()])
        await selector(client).select_context("Une scène", **options)
        return client.outputs()[0]

    assert (await depth())["depth"] == 1
    assert (await depth(expansion_radius=2))["depth"] == 2
    assert "désactivées" in (await depth(expansion_radius=0))["error"]


def test_selection_client_is_the_economy_model_under_its_own_label(monkeypatch: pytest.MonkeyPatch) -> None:
    """Modèle économique imposé, sans repli, étiquette d'usage propre."""
    from core.llm.openai.client import OpenAIClient
    from services.configuration_service import ConfigurationService

    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-not-used")
    client = create_selection_client(ConfigurationService(), None, "req-1")

    assert isinstance(client, OpenAIClient)
    assert client.model_name == ModelNames.ECONOMY
    assert client.endpoint == "context/select-context"
