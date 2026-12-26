"""Choix des passages : ce qui est proposé, ce qui est gardé, limites et repli."""
from __future__ import annotations

import asyncio
import logging
import time
from typing import Any, Callable, Dict, List, Optional, Sequence
from unittest.mock import AsyncMock, MagicMock

import pytest
from openai.types.responses import ResponseFunctionToolCall
from pydantic import ValidationError

from models.context_selection import SelectedElement
from models.gdd_search import ContextSelectionResult, SelectContextRequest
from constants import ModelNames
from core.llm.llm_client import DummyLLMClient
from core.llm.openai.client import OpenAIClient
from core.llm.answers import CallUsage
from core.llm.tool_calling import ToolTurnError
from services.element_repository import ElementRepository
from services.gdd_passage_selector import (
    CHOOSE_TOOL, GddPassageSelector, ImposedAndExcludedError, create_selection_client,
)
from services.gdd_system_pages import GddSystemPagesReader
from tests.core.llm.test_tool_turn import response
from tests.fixtures.mini_gdd import AMBRE, flag_id
from tests.fixtures.scripted_selection import ScriptedClient, choose

Select = Callable[..., Any]
SCENE = "Ambre du Quai doit payer sa dette au port : l'argent manque pour régler les dettes"
HINT = {"characters": ["Ambre du Quai"]}


def usual(entry_type: str, key: str, element: SelectedElement) -> Optional[Sequence[str]]:
    """Extrait habituel du mini-GDD."""
    return ["Nom", "values.Occupation"]


@pytest.fixture
def select(mini_repository: ElementRepository, mini_system_pages: GddSystemPagesReader) -> Select:
    """Lance une recherche sur le mini-GDD."""
    async def run(client: Any, instructions: str = SCENE, usual_fields: Any = usual, **request: Any) -> ContextSelectionResult:
        """Une recherche avec ce modèle."""
        stop = request.pop("should_stop", None)
        selector = GddPassageSelector(mini_repository, client, mini_system_pages)
        return await selector.select(
            SelectContextRequest(user_instructions=instructions, **request), usual_fields, stop
        )

    return run


def fiches(result: ContextSelectionResult) -> Dict[str, List[str]]:
    """Clés choisies, par type."""
    return {entry_type: list(group) for entry_type, group in result.selected_elements.items()}


async def test_one_call_returns_the_chosen_passages(select: Select) -> None:
    """Un appel : passages rangés par fiche et section, raison calculée, trace complète."""
    client = ScriptedClient([choose("a grandi sur les quais", "ne pardonne aucun retard", "noyé de brouillard")])

    result = await select(client, hints=HINT, seed=7)

    assert len(client.requests) == 1
    ambre = result.selected_elements["characters"]["Ambre du Quai"]
    text = "Ambre a grandi sur les quais du Port-Gris. Elle doit une dette à Brume."
    assert ambre.section_filters.model_dump() == {
        "include": ["sections.biographie"], "exclude": [], "reason": None,
        "passages": {"sections.biographie": [text]},
    }
    assert (ambre.mode, ambre.justification.reason) == ("excerpt", "hint_explicit")
    brume = result.selected_elements["characters"]["Brume"]
    assert brume.section_filters.include == ["Nom", "sections.biographie"]
    assert (brume.justification.reason, brume.justification.proof) == ("related_to_selection", "Ambre du Quai")
    assert fiches(result) == {"characters": ["Ambre du Quai", "Brume"], "locations": ["Port-Gris"]}
    trace = result.trace
    assert (trace.seed, trace.passages, trace.prompt_tokens, trace.completion_tokens) == (7, 3, 1000, 100)
    assert trace.candidates > 3 and trace.fallback_reason is None


async def test_request_settings(select: Select) -> None:
    """Outil strict imposé, réflexion basse, palier rapide, sortie bornée."""
    client = ScriptedClient([choose()])
    await select(client)

    [request] = client.requests
    [tool] = request["tools"]
    assert (tool["name"], tool["strict"], request["tool_choice"]) == (CHOOSE_TOOL, True, "required")
    assert (request["reasoning_effort"], request["service_tier"]) == ("low", "fast")
    assert request["max_output_tokens"] == GddPassageSelector.MAX_OUTPUT_TOKENS
    assert client.message.startswith(f"Consigne de l'auteur :\n{SCENE}")


async def test_what_the_scene_already_sends_is_not_proposed(select: Select) -> None:
    """Extrait habituel jamais reproposé ; fiche imposée entière ou sans extrait : aucun passage."""
    def with_biography(*_: Any) -> List[str]:
        """La biographie part déjà."""
        return ["Nom", "sections.biographie"]

    client = ScriptedClient([choose()])
    await select(client, hints=HINT)
    assert "a grandi sur les quais" in client.message
    await select(client, hints=HINT, usual_fields=with_biography)
    assert "a grandi sur les quais" not in client.message and "Ambre du Quai (" in client.message
    for options in ({"hints_mode": {"Ambre du Quai": "full"}}, {"usual_fields": lambda *_: None}):
        await select(client, hints=HINT, **options)
        assert "Ambre du Quai (" not in client.message


async def test_related_fiches_stay_within_the_radius(select: Select) -> None:
    """Ambre → Brume → Guilde : la Guilde n'est proposée comme liée qu'à deux sauts permis."""
    async def reason(radius: int, fiche: str) -> Optional[str]:
        """Raison d'une fiche choisie, ``None`` si elle n'est pas proposée."""
        client = ScriptedClient([choose(f"## {fiche}")])
        result = await select(client, hints=HINT, expansion_radius=radius)
        chosen = [e for g in result.selected_elements.values() for e in g.values() if e.justification.reason != "hint_explicit"]
        return chosen[0].justification.reason if chosen else None

    assert await reason(1, "Brume") == "related_to_selection"
    assert await reason(0, "Brume") == "deduction"
    assert await reason(1, "Guilde") != "related_to_selection"
    assert await reason(2, "Guilde") == "related_to_selection"


async def test_reasons_of_named_and_system_fiches(select: Select) -> None:
    """Nommée par la consigne, alias compris ; règle du jeu ; flag entier, sans filtre."""
    client = ScriptedClient([choose("a grandi", "change le prix", "Flag_003")])
    result = await select(client, "La Passeuse perd en réputation, pose Flag_003")

    chosen = result.selected_elements
    assert chosen["characters"]["Ambre du Quai"].justification.reason == "mentioned_explicitly"
    assert chosen["game_systems"]["Réputation"].mode == "excerpt"
    flag = chosen["flags"]["Flag_003"]
    assert (flag.mode, flag.section_filters, flag.justification.reason) == ("full", None, "mentioned_explicitly")


async def test_candidates_are_bounded(select: Select, monkeypatch: pytest.MonkeyPatch) -> None:
    """Plafonds par fiche et en tokens : les passages les plus proches restent, dans l'ordre de la fiche."""
    client = ScriptedClient([choose()])
    monkeypatch.setattr(GddPassageSelector, "MAX_PASSAGES_IMPOSED", 1)
    monkeypatch.setattr(GddPassageSelector, "MAX_FLAGS", 0)
    result = await select(client, "Ambre du Quai a grandi sur les quais", hints=HINT)
    assert client.message.count("## Ambre du Quai") == 1 and "a grandi" in client.message

    monkeypatch.setattr(GddPassageSelector, "MAX_CANDIDATE_TOKENS", 1)
    result = await select(client, hints=HINT)
    assert result.trace.candidates == 0 and result.trace.fallback_reason is None and len(client.requests) == 1


async def test_unknown_numbers_are_discarded(select: Select) -> None:
    """Numéros inventés écartés et tracés, doublons fondus ; une liste vide est une réponse."""
    client = ScriptedClient([[(CHOOSE_TOOL, {"passages": [1, 1, 999, 0]})]])
    result = await select(client)

    assert result.trace.passages == 1
    assert [d.element for d in result.trace.decisions if d.action == "discarded"] == ["[0]", "[999]"]
    empty = await select(ScriptedClient([choose()]), hints=HINT)
    assert fiches(empty) == {"characters": ["Ambre du Quai"]} and empty.trace.fallback_reason is None


async def test_hints_are_always_present(select: Select) -> None:
    """Imposée non choisie : gardée, à son mode ; nom ou type inconnu écarté et tracé."""
    result = await select(
        ScriptedClient([choose("noyé de brouillard")]),
        hints={"characters": ["ambre du quai", "Brume", "Personne"], "machins": ["X"]}, hints_mode={"Brume": "full"},
    )

    characters = result.selected_elements["characters"]
    assert {name: (e.mode, e.section_filters) for name, e in characters.items()} == {
        "Ambre du Quai": ("excerpt", None), "Brume": ("full", None),
    }
    assert {d.element for d in result.trace.decisions if d.action == "discarded"} == {"Personne", "X"}


@pytest.mark.parametrize(
    ("client", "reason", "tokens"),
    [
        (ScriptedClient([RuntimeError("API en panne")]), "llm_error", 0),
        (ScriptedClient([TimeoutError("réseau")]), "llm_error", 0),
        (ScriptedClient([ToolTurnError("Réponse failed", CallUsage(900, 100, 1000))]), "llm_error", 1000),
        (
            ScriptedClient([ToolTurnError("Coupée", CallUsage(900, 100, 1000), output_limit_reached=True)]),
            "token_limit", 1000,
        ),
        (ScriptedClient([[]]), "no_submission", 1100),
        (ScriptedClient([[(CHOOSE_TOOL, {"numeros": [1]})]]), "no_submission", 1100),
        (DummyLLMClient(), "tools_unsupported", 0),
    ],
    ids=["erreur-api", "delai-reseau", "reponse-en-echec", "reponse-coupee", "sans-appel", "hors-schema", "sans-outils"],
)
async def test_model_failure_keeps_hints_without_raising(
    select: Select, caplog: pytest.LogCaptureFixture, client: Any, reason: str, tokens: int
) -> None:
    """Tout échec du modèle rend les hints, trace la cause et compte ce qui a été facturé."""
    with caplog.at_level(logging.WARNING):
        result = await select(client, hints=HINT)

    trace = result.trace
    assert trace.fallback_reason == reason and trace.fallback_detail and trace.fallback_detail in caplog.text
    assert trace.prompt_tokens + trace.completion_tokens == tokens
    assert fiches(result) == {"characters": ["Ambre du Quai"]}


async def test_answer_too_late_falls_back_to_hints(select: Select, monkeypatch: pytest.MonkeyPatch) -> None:
    """Appel qui ne finit pas à temps : interrompu, son entrée est comptée."""
    monkeypatch.setattr(GddPassageSelector, "MAX_SECONDS", 0.05)
    result = await select(ScriptedClient([30.0]), hints=HINT)

    assert result.trace.fallback_reason == "time_limit" and result.trace.prompt_tokens > 0
    assert fiches(result) == {"characters": ["Ambre du Quai"]}


async def test_answer_received_in_time_survives_a_slow_recording(
    select: Select, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Réponse arrivée à temps, inscrite après le délai : payée, elle sert."""
    monkeypatch.setattr(GddPassageSelector, "MAX_SECONDS", 0.05)
    usage = MagicMock()
    usage.track_usage.side_effect = lambda **_: time.sleep(0.2)
    client = OpenAIClient(
        api_key="sk-test-not-used", config={"default_model": ModelNames.ECONOMY}, usage_service=usage
    )
    call = ResponseFunctionToolCall(
        type="function_call", id="fc_1", call_id="c1", name=CHOOSE_TOOL, arguments='{"passages": [1]}'
    )
    monkeypatch.setattr(client.client.responses, "create", AsyncMock(return_value=response([call])))

    result = await select(client, hints=HINT)

    assert result.trace.fallback_reason is None and result.trace.passages == 1
    assert result.trace.prompt_tokens == 1000
    assert [call.kwargs["success"] for call in usage.track_usage.call_args_list] == [True]


async def test_instructions_too_long_never_reach_the_model(select: Select) -> None:
    """Une consigne qui remplit l'entrée à elle seule n'est pas envoyée."""
    client = ScriptedClient([choose()])
    result = await select(client, "brouillard salé " * 10000)

    assert client.requests == [] and result.trace.fallback_reason == "token_limit"


async def test_stop_before_or_during_the_call(select: Select) -> None:
    """Arrêt avant : aucun appel. Pendant : l'appel est compté, son résultat abandonné."""
    client = ScriptedClient([choose("noyé de brouillard")])
    before = await select(client, should_stop=lambda: True)
    assert before.trace.fallback_reason == "cancelled" and client.requests == []

    during = await select(client, should_stop=lambda: bool(client.requests))
    assert (during.trace.fallback_reason, during.trace.prompt_tokens) == ("cancelled", 1000)
    assert during.selected_elements == {}


async def test_cancelling_the_request_is_not_swallowed(select: Select) -> None:
    """Une requête abandonnée annule la recherche au lieu de se replier."""
    client = ScriptedClient([30.0])
    task = asyncio.create_task(select(client))
    while not client.requests:
        await asyncio.sleep(0.01)
    task.cancel()

    with pytest.raises(asyncio.CancelledError):
        await task


async def test_special_token_text_is_ordinary_text(select: Select) -> None:
    """« <|endoftext|> » dans la consigne ne fait pas échouer le comptage de tokens."""
    result = await select(ScriptedClient([choose("noyé de brouillard")]), "Une scène <|endoftext|> au port")

    assert result.trace.fallback_reason is None and "locations" in result.selected_elements


async def test_excluded_entry_is_never_proposed(select: Select) -> None:
    """Fiche exclue : absente du message. Imposée sous un autre nom : requête refusée sans appel."""
    client = ScriptedClient([choose()])
    await select(client, exclude=["Ambre du Quai"])
    assert "Ambre du Quai (" not in client.message

    client = ScriptedClient([choose()])
    for hint, excluded in (("La Passeuse", "Ambre du Quai"), ("Ambre du Quai", AMBRE), (AMBRE, "La Passeuse")):
        with pytest.raises(ImposedAndExcludedError, match=f"Fiches à la fois imposées et exclues : {hint}"):
            await select(client, hints={"characters": [hint]}, exclude=[excluded])
    with pytest.raises(ValidationError, match="imposées et exclues"):
        await select(client, hints={"characters": ["Brume"]}, exclude=["brume"])
    assert client.requests == []


async def test_homonyms_keep_their_own_entry(select: Select) -> None:
    """Deux flags homonymes choisis : chacun sous son id ; l'un exclu, l'autre reste imposé."""
    both = await select(ScriptedClient([choose("Flag_double")]), "Pose Flag_double")
    assert set(both.selected_elements["flags"]) == {flag_id(1), flag_id(2)}

    imposed = await select(ScriptedClient([choose()]), hints={"flags": ["Flag_double"]}, exclude=[flag_id(1)])
    assert [e.id for e in imposed.selected_elements["flags"].values()] == [flag_id(2)]


def test_client_is_the_economy_model_with_its_own_label() -> None:
    """Modèle économique, sans repli, usage étiqueté."""
    from unittest.mock import MagicMock, patch

    with patch("services.gdd_passage_selector.LLMClientFactory.create_client") as create:
        create_selection_client(MagicMock(), None, "requete")

    assert create.call_args.kwargs["model_id"] == ModelNames.ECONOMY
    assert create.call_args.kwargs["endpoint"] == "context/select-context"


async def test_a_named_fiche_is_always_proposed(select: Select, monkeypatch: pytest.MonkeyPatch) -> None:
    """Nommée par la consigne, une fiche passe devant celles qui ne font que lui ressembler."""
    monkeypatch.setattr(GddPassageSelector, "MAX_FICHES", 1)
    client = ScriptedClient([choose()])
    await select(client, "Brume. Un port noyé de brouillard, des quais noyés de brouillard", expansion_radius=0)

    assert "## Brume (" in client.message and "## Port-Gris (" not in client.message
