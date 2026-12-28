"""Première réplique d'une scène : son prompt et son nœud, dans la chaîne du graphe."""
from __future__ import annotations

import threading
from dataclasses import fields
from typing import Any, Callable, Dict, List, Optional
from unittest.mock import MagicMock

import pytest

from models.context_selection import ContextSelection
from services.opening_request import GenerateUnityDialogueRequest
from core.llm.llm_client import ILLMClient
from core.prompt.prompt_engine import PromptInput
from models.dialogue_structure.unity_dialogue_node import UnityDialogueGenerationResponse
from services.graph_node_orchestrator import GenerationResult, GraphNodeOrchestrator
from services.dialogue_dramatic_progression import compose_generation_instructions
from services.graph_prompt_context import GraphPromptContextFactory
from services.skill_check_catalog import load_attribute_ids_for_prompt

NPC = "L'aubergiste"
PLAYER = "L'Éthérée"


def _request(**extra: Any) -> GenerateUnityDialogueRequest:
    return GenerateUnityDialogueRequest(
        user_instructions="  Elle ouvre la porte.  ",
        context_selections=ContextSelection(characters_full=[NPC]),
        npc_speaker_id=NPC,
        llm_model_identifier="gpt-6-luna",
        **extra,
    )


class _Client(ILLMClient):
    """Rend toujours le même nœud ; garde la demande reçue."""

    model_name = "gpt-6-luna"

    def __init__(self, node: Dict[str, Any]) -> None:
        self.answer = {"title": "Au comptoir", "node": node}
        self.received: Dict[str, Any] = {}

    async def generate_variants(self, **kwargs: Any) -> List[Any]:
        """Un appel d'un bloc."""
        self.received = kwargs
        return [UnityDialogueGenerationResponse.model_validate(self.answer)]


async def _open(client: _Client, request: Optional[GenerateUnityDialogueRequest] = None) -> GenerationResult:
    factory = MagicMock()
    factory.build_opening.return_value.raw_prompt = "prompt"
    return await GraphNodeOrchestrator(prompt_context_factory=factory).generate_opening(
        request or _request(), client
    )


async def test_opening_prompt_is_built_off_the_event_loop() -> None:
    """Fiches, contexte et prompt prennent plusieurs centaines de ms : pas dans la boucle."""
    threads: Dict[str, int] = {}

    def record(name: str, value: Any) -> Callable[..., Any]:
        def call(*_args: Any, **_kwargs: Any) -> Any:
            threads[name] = threading.get_ident()
            return value

        return call

    context_builder, engine = MagicMock(), MagicMock()
    context_builder.get_characters_names.side_effect = record("catalogue", [NPC, "Uresaïr"])
    context_builder.serialize_context_to_text.side_effect = record("contexte", "Contexte")
    engine.build_prompt.side_effect = record("prompt", MagicMock(raw_prompt="prompt"))
    factory = GraphPromptContextFactory(context_builder, engine, MagicMock(), MagicMock())

    await GraphNodeOrchestrator(prompt_context_factory=factory).generate_opening(
        _request(), _Client({"line": "« Entrez. »"})
    )

    assert set(threads) == {"catalogue", "contexte", "prompt"}
    assert threading.get_ident() not in threads.values()
    [prompt_input] = engine.build_prompt.call_args.args
    assert prompt_input.npc_speaker_id == NPC
    assert prompt_input.user_instructions.startswith("Elle ouvre la porte.")
    assert prompt_input.context_summary == "Contexte"


def test_opening_prompt_receives_every_field_of_the_request(monkeypatch: pytest.MonkeyPatch) -> None:
    """Demande complète, aucune valeur par défaut : un champ oublié en route change le prompt sans bruit."""
    context_builder, engine, skills, traits = MagicMock(), MagicMock(), MagicMock(), MagicMock()
    context_builder.locations = []
    context_builder.context_config = {}
    context_builder.get_characters_names.return_value = [NPC, PLAYER]
    context_builder.get_character_details_by_name.return_value = {
        "sections": {"rencontre_initiale": "Elle essuie un verre sans lever les yeux."}
    }
    context_builder.serialize_context_to_text.return_value = "Fiches de la scène"
    skills.load_skills.return_value = ["rhetorique"]
    traits.get_trait_labels.return_value = ["Tenace"]
    scene_context = MagicMock(return_value="fiches structurées")
    monkeypatch.setattr("services.graph_prompt_context.build_scene_context", scene_context)
    location = {"lieu": "La Taverne"}
    asked: Dict[str, Any] = {
        "max_context_tokens": 23_456,
        "author_profile": "Phrases courtes.",
        "game_rules": "La magie coûte du sang.",
        "max_choices": 3,
        "choices_mode": "capped",
        "narrative_tags": ["tension"],
        "vocabulary_config": {"Mondialement": "all"},
        "include_narrative_guides": False,
        "in_game_flags": [{"id": "PORTE_OUVERTE", "value": True}],
        "llm_model_identifier": "gpt-6-luna",
    }

    built = GraphPromptContextFactory(context_builder, engine, skills, traits).build_opening(
        GenerateUnityDialogueRequest(
            user_instructions="  Elle ouvre la porte.  ",
            context_selections=ContextSelection(characters_full=[NPC], scene_location=location),
            npc_speaker_id=NPC,
            player_character_id=PLAYER,
            scene_type="first_meeting",
            organization_mode="minimal",
            field_configs={"character": ["Voix"]},
            **asked,
        )
    )

    assert built is engine.build_prompt.return_value
    instructions = compose_generation_instructions(
        "Elle ouvre la porte.\n\n"
        "--- Référence canonique (première rencontre in-game ; ne pas recopier mot pour mot) ---\n"
        "Elle essuie un verre sans lever les yeux.",
        is_start=True,
        scene_type="first_meeting",
    )
    [prompt_input] = engine.build_prompt.call_args.args
    assert prompt_input == PromptInput(
        user_instructions=instructions,
        npc_speaker_id=NPC,
        player_character_id=PLAYER,
        context_summary="Fiches de la scène",
        structured_context="fiches structurées",
        scene_location=location,
        skills_list=["rhetorique"],
        attributes_list=load_attribute_ids_for_prompt(),
        traits_list=["Tenace"],
        **asked,
    )
    left_out = [field.name for field in fields(PromptInput) if getattr(prompt_input, field.name) == field.default]
    assert left_out == [], "champ du prompt que l'ouverture ne transmet pas, ou que ce test laisse à son défaut"

    [_, selection] = scene_context.call_args.args
    assert (selection.characters_full, selection.characters_excerpt) == ([NPC], [PLAYER])
    assert scene_context.call_args.kwargs == {
        "scene_instruction": instructions,
        "organization_mode": "minimal",
        "max_tokens": 23_456,
        "field_configs": {"character": ["Voix"]},
    }


@pytest.mark.parametrize(
    ("label", "title"), [("Accueil froid", "Accueil froid"), (None, "Au comptoir")], ids=["libellé", "sans libellé"]
)
async def test_opening_node_is_start_with_a_title(label: Optional[str], title: str) -> None:
    """Un nœud START ; sans libellé de l'IA, il prend le titre du dialogue."""
    node = {"line": "« Entrez. »", "choices": [{"text": "Merci"}, {"text": "Non"}]}
    if label:
        node["displayName"] = label
    result = await _open(_Client(node))

    [start] = result.nodes
    assert (start["id"], start["title"], start["line"]) == ("START", title, "« Entrez. »")
    assert [(choice["text"], choice["targetNode"]) for choice in start["choices"]] == [
        ("Merci", "END"),
        ("Non", "END"),
    ]
    assert (result.parent_node_id, result.suggested_connections) == ("", [])


async def test_opening_respects_the_choices_ceiling_and_the_system_prompt() -> None:
    """Plafond des Réglages appliqué au nœud ; prompt système transmis tel quel, absent sinon."""
    node = {"line": "« Entrez. »", "choices": [{"text": str(index)} for index in range(4)]}
    client = _Client(node)
    capped = await _open(client, _request(max_choices=2, choices_mode="capped", system_prompt_override="Sec."))
    assert len(capped.nodes[0]["choices"]) == 2
    assert client.received["user_system_prompt_override"] == "Sec."

    free = await _open(client, _request(max_choices=2, choices_mode="free"))
    assert len(free.nodes[0]["choices"]) == 4
    assert client.received["user_system_prompt_override"] is None
