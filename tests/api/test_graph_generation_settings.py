"""Réglages de génération des scènes (story 20.27 lot C).

Règles du jeu, prompt système, nombre de réponses et longueur maximale des Réglages
doivent atteindre le prompt (ou le client LLM) sur chaque voie du graphe : suite, test,
lot de choix, job de lot, estimation et expand-tree. On lit le prompt
réellement passé au client factice, avec le vrai ``PromptEngine``. Aucun appel LLM réel.
Le lieu d'une fiche de scène est rangé en région + sous-lieu (``split_scene_place``).
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Dict, List
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from api.dependencies import (
    get_config_service,
    get_dialogue_tree_expansion_service,
    get_llm_pricing_service,
    get_token_estimation_service,
)
from api.main import app
from api.routers.graph_router_helpers import apply_max_completion_tokens
from models.context_selection import ContextSelection
from core.context.context_builder import ContextBuilder
from core.llm.fallback_client import FallbackLLMClient
from services.dialogue_tree_expansion_service import (
    DialogueTreeExpansionService,
    TreeExpansionResult,
)
from services.graph_node_orchestrator import GenerationResult, GraphNodeOrchestrator
from services.opening_request import GenerateUnityDialogueRequest
from services.prompt_settings import PromptSettings
from services.scene_dramatis import split_scene_place
from services.vocabulary_service import VocabularyService

# Fixtures partagées avec le test d'inventaire de 20.4 (vraie fabrique, LLM factice).
from tests.api.test_graph_scene_tone_profile import (  # noqa: F401
    BASE,
    NPC,
    PARENT,
    PARENT_WITH_CHOICES,
    PLAYER,
    SELECTIONS,
    TEST_VALUE,
    _run_batch_job,
    _sent,
    client,
    factory,
    llm_client,
    orchestrator,
)

RULES = "Règle maison : aucun choix ne mentionne l'argent."
SYSTEM = "PROMPT SYSTÈME DES RÉGLAGES"
REGION = "Les Fonderies"
SUB_PLACE = "La Forge"
SETTINGS: Dict[str, Any] = {
    "game_rules": RULES,
    "system_prompt_override": SYSTEM,
    "max_choices": 3,
    "choices_mode": "capped",
    "max_completion_tokens": 2000,
}


@pytest.fixture
def context_builder(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> ContextBuilder:
    """GDD factice : deux personnages, une région de scène et son sous-lieu."""
    categories = tmp_path / "categories"
    categories.mkdir()
    import_dir = tmp_path / "import"
    import_dir.mkdir()
    characters = [{"Nom": NPC, "Introduction": "Archiviste."}, {"Nom": PLAYER}]
    places = [
        {"Nom": REGION, "Introduction": "Quartier des hauts fourneaux."},
        {"Nom": SUB_PLACE, "Introduction": "Atelier au cœur des Fonderies."},
    ]
    (categories / "personnages.json").write_text(
        json.dumps({"personnages": characters}, ensure_ascii=False), encoding="utf-8"
    )
    (categories / "lieux.json").write_text(
        json.dumps({"lieux": places}, ensure_ascii=False), encoding="utf-8"
    )
    (import_dir / "Vision.json").write_text("{}", encoding="utf-8")
    builder = ContextBuilder(gdd_categories_path=categories, gdd_import_path=import_dir)
    builder.load_gdd_files()
    monkeypatch.setattr(builder, "get_scene_region_names", lambda: [REGION])
    monkeypatch.setattr(
        builder,
        "get_scene_sub_location_names",
        lambda region: [SUB_PLACE] if region == REGION else [],
    )
    return builder


def _system_prompts(llm_client: MagicMock) -> List[Any]:
    return [
        call.kwargs.get("user_system_prompt_override")
        for call in llm_client.generate_variants.call_args_list
    ]


def _assert_settings_in(prompt: str) -> None:
    assert "<game_rules>" in prompt
    assert RULES in prompt
    assert "Nombre de choix : Entre 1 et 3" in prompt


def _assert_settings_absent(prompt: str) -> None:
    assert RULES not in prompt
    assert "Entre 1 et 3" not in prompt


GENERATE_BODIES: Dict[str, Dict[str, Any]] = {
    "suite": {"parent_node_id": "P", "parent_node_content": PARENT},
    "test": {
        "parent_node_id": "test-node-P-choice-0",
        "parent_node_content": {"type": "testNode", "test": TEST_VALUE, "line": ""},
        "dialogue_nodes": [PARENT_WITH_CHOICES],
    },
    "lot-de-choix": {
        "parent_node_id": "P",
        "parent_node_content": PARENT_WITH_CHOICES,
        "generate_all_choices": True,
    },
    "choix-teste": {
        "parent_node_id": "P",
        "parent_node_content": PARENT_WITH_CHOICES,
        "target_choice_index": 0,
    },
}


@pytest.mark.parametrize("mode", list(GENERATE_BODIES))
@pytest.mark.parametrize("settings", [SETTINGS, {}], ids=["reglages", "defaut"])
def test_generate_node_applies_scene_settings(
    mode: str,
    settings: Dict[str, Any],
    client: TestClient,
    llm_client: MagicMock,
) -> None:
    """Suite, test et lot de choix : règles et plafond au prompt, système et longueur au client."""
    llm_client.max_tokens = 4000
    response = client.post(
        f"{BASE}/generate-node",
        json={
            "user_instructions": "Continue.",
            "context_selections": SELECTIONS,
            "player_character_id": PLAYER,
            "npc_speaker_id": NPC,
            **GENERATE_BODIES[mode],
            **settings,
        },
    )

    assert response.status_code == 200, response.text
    prompts = _sent(llm_client)
    assert prompts
    for prompt in prompts:
        (_assert_settings_in if settings else _assert_settings_absent)(prompt)
    systems = _system_prompts(llm_client)
    if settings:
        assert systems == [SYSTEM] * len(prompts)
        assert llm_client.max_tokens == 2000
    else:
        assert SYSTEM not in systems
        assert all(system for system in systems), "le prompt système du serveur reste envoyé"
        assert llm_client.max_tokens == 4000


def test_generate_node_blank_system_prompt_keeps_server_default(
    client: TestClient, llm_client: MagicMock
) -> None:
    """Prompt système vidé dans les Réglages : le serveur garde le sien."""
    response = client.post(
        f"{BASE}/generate-node",
        json={
            "user_instructions": "Continue.",
            "context_selections": SELECTIONS,
            "player_character_id": PLAYER,
            "npc_speaker_id": NPC,
            "system_prompt_override": "   ",
            **GENERATE_BODIES["suite"],
        },
    )

    assert response.status_code == 200, response.text
    systems = _system_prompts(llm_client)
    assert systems and all(system and system.strip() for system in systems)


@pytest.mark.parametrize("endpoint", ["estimate-cost", "prompt-preview"])
@pytest.mark.parametrize("settings", [SETTINGS, {}], ids=["reglages", "defaut"])
def test_estimate_counts_scene_settings(
    settings: Dict[str, Any], endpoint: str, client: TestClient
) -> None:
    """Estimation et aperçu : le prompt compté porte les réglages, la longueur max plafonne la réponse."""
    counted: List[str] = []
    tokens = MagicMock()

    def estimate(prompt: str, _model: str) -> tuple[int, int]:
        counted.append(prompt)
        return (100, 5000)

    tokens.estimate_tokens.side_effect = estimate
    pricing = MagicMock()
    pricing.calculate_cost.return_value = 0.01
    pricing.get_model_pricing.return_value = None
    app.dependency_overrides[get_token_estimation_service] = lambda: tokens
    app.dependency_overrides[get_llm_pricing_service] = lambda: pricing

    response = client.post(
        f"{BASE}/{endpoint}",
        json={
            "parent_node_id": "P",
            "parent_node_content": PARENT,
            "user_instructions": "Continue.",
            "context_selections": SELECTIONS,
            "player_character_id": PLAYER,
            "npc_speaker_id": NPC,
            "llm_model_identifier": "gpt-4o",
            **settings,
        },
    )

    assert response.status_code == 200, response.text
    (_assert_settings_in if settings else _assert_settings_absent)(counted[0])
    if settings:
        assert SYSTEM in counted[0]
    completion = pricing.calculate_cost.call_args.args[2]
    assert completion == (2000 if settings else 5000)
    if endpoint == "prompt-preview":
        assert response.json()["completion_tokens"] == completion


def test_batch_job_applies_scene_settings(
    client: TestClient,
    orchestrator: GraphNodeOrchestrator,
    llm_client: MagicMock,
) -> None:
    """Job de lot (N >= 10) : la route transmet au service, le service à chaque prompt."""
    llm_client.max_tokens = 4000
    llm_client.reasoning_effort = None
    seen = _run_batch_job(client, orchestrator, SETTINGS)

    assert seen["game_rules"] == RULES
    assert seen["system_prompt_override"] == SYSTEM
    assert llm_client.max_tokens == 2000
    prompts = _sent(llm_client)
    assert len(prompts) >= 10
    for prompt in prompts:
        assert RULES in prompt
    assert set(_system_prompts(llm_client)) == {SYSTEM}


def test_generate_node_splits_scene_place_into_region(
    client: TestClient, llm_client: MagicMock
) -> None:
    """Le lieu de la fiche, sous-lieu d'une région : la région entre au prompt."""
    response = client.post(
        f"{BASE}/generate-node",
        json={
            "user_instructions": "Continue.",
            "context_selections": {**SELECTIONS, "scene_location": {"lieu": SUB_PLACE}},
            "player_character_id": PLAYER,
            "npc_speaker_id": NPC,
            **GENERATE_BODIES["suite"],
        },
    )

    assert response.status_code == 200, response.text
    prompt = _sent(llm_client)[0]
    assert f"<nom_extrait>{REGION}</nom_extrait>" in prompt


@pytest.mark.parametrize(
    ("place", "expected"),
    [
        ({"lieu": SUB_PLACE}, {"lieu": REGION, "sous_lieu": SUB_PLACE}),
        ({"lieu": "la forge"}, {"lieu": REGION, "sous_lieu": SUB_PLACE}),
        ({"lieu": REGION}, {"lieu": REGION}),
        ({"lieu": "Lieu inconnu"}, {"lieu": "Lieu inconnu"}),
        ({"lieu": SUB_PLACE, "sous_lieu": "Autre"}, {"lieu": SUB_PLACE, "sous_lieu": "Autre"}),
        (None, None),
    ],
    ids=["sous-lieu", "casse", "region", "inconnu", "deja-range", "absent"],
)
def test_split_scene_place(
    place: Any, expected: Any, context_builder: ContextBuilder
) -> None:
    """Rangement du lieu de la fiche en région + sous-lieu."""
    assert split_scene_place(place, context_builder) == expected


def test_expand_tree_route_passes_scene_settings() -> None:
    """Expand-tree : la route transmet les réglages au service et règle le client."""
    config = MagicMock()
    config.get_llm_config.return_value = {}
    config.get_available_llm_models.return_value = []
    config.get_llm_fallback_chain.return_value = []
    config.get_unity_dialogues_path.return_value = "data/test_dialogues"
    expansion = MagicMock()
    expansion.expand = AsyncMock(
        return_value=TreeExpansionResult(
            document={"schemaVersion": "1.2.0", "nodes": [{"id": "START", "line": "Hi"}]},
            node_count=1,
            llm_calls=1,
            levels_expanded=0,
            failed_parents=[],
            failed_parent_details=[],
            expansion_status="complete",
        )
    )
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_dialogue_tree_expansion_service] = lambda: expansion
    fake_client = MagicMock()
    fake_client.max_tokens = 4000
    try:
        with patch(
            "api.routers.graph_expansion.create_llm_client_for_router",
            return_value=fake_client,
        ):
            response = TestClient(app).post(
                f"{BASE}/expand-tree",
                json={
                    "user_instructions": "Une rencontre.",
                    "context_selections": {
                        "characters_full": [NPC],
                        "locations_full": [REGION],
                    },
                    "max_depth": 1,
                    "max_choices": 2,
                    "title": "Réglages",
                    "persist": False,
                    "game_rules": RULES,
                    "system_prompt_override": SYSTEM,
                    "max_completion_tokens": 2000,
                    "reasoning_effort": "high",
                },
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200, response.text
    kwargs = expansion.expand.await_args.kwargs
    assert kwargs["game_rules"] == RULES
    assert kwargs["system_prompt_override"] == SYSTEM
    assert kwargs["llm_client"] is fake_client
    assert (fake_client.max_tokens, fake_client.reasoning_effort) == (2000, "high")


@pytest.mark.asyncio
async def test_expand_tree_service_passes_settings_to_start_and_children() -> None:
    """Expand-tree : le START et chaque suite reçoivent règles et prompt système."""
    start_node = {"id": "START", "speaker": NPC, "line": "Bonjour", "choices": [{"text": "A"}]}
    children: List[Dict[str, Any]] = []

    async def fake_generate(**kwargs: Any) -> GenerationResult:
        children.append(kwargs)
        leaf = {"id": f"LEAF_{kwargs['parent_node_id']}", "line": "Fin"}
        return GenerationResult(
            nodes=[leaf],
            suggested_connections=[
                {
                    "from": kwargs["parent_node_id"],
                    "to": leaf["id"],
                    "via_choice_index": 0,
                    "connection_type": "choice",
                }
            ],
            parent_node_id=str(kwargs["parent_node_id"]),
            generated_choices_count=1,
        )

    graph = MagicMock()
    graph.generate = fake_generate
    graph.generate_opening = AsyncMock(
        return_value=GenerationResult(nodes=[start_node], suggested_connections=[], parent_node_id="")
    )
    service = DialogueTreeExpansionService(graph, MagicMock())
    llm_client = MagicMock()
    await service.expand(
        llm_client=llm_client,
        user_instructions="Scène",
        context_selections=ContextSelection(characters_full=[NPC]),
        max_depth=1,
        max_choices=1,
        llm_model_identifier="gpt-5.6-luna",
        system_prompt_override=SYSTEM,
        game_rules=RULES,
        prompt_settings=PromptSettings(**PROMPT_SETTINGS),
    )

    start, start_client = graph.generate_opening.await_args.args
    assert start_client is llm_client
    assert start.game_rules == RULES
    assert start.prompt_settings() == PromptSettings(**PROMPT_SETTINGS)
    assert start.system_prompt_override == SYSTEM
    assert children
    for kwargs in children:
        assert kwargs["llm_client"] is llm_client
        assert kwargs["game_rules"] == RULES
        assert kwargs["prompt_settings"] == PromptSettings(**PROMPT_SETTINGS)
        assert kwargs["system_prompt_override"] == SYSTEM


@pytest.mark.asyncio
async def test_expand_tree_start_splits_place_and_keeps_default_on_blank_prompt(
    context_builder: ContextBuilder,
) -> None:
    """Expand-tree : le lieu du START est rangé en région + sous-lieu ; un prompt blanc = défaut."""
    graph = MagicMock()
    graph.generate_opening = AsyncMock(
        return_value=GenerationResult(
            nodes=[{"id": "START", "speaker": NPC, "line": "Bonjour"}],
            suggested_connections=[],
            parent_node_id="",
        )
    )
    await DialogueTreeExpansionService(graph, context_builder).expand(
        llm_client=MagicMock(),
        user_instructions="Scène",
        context_selections=ContextSelection(
            characters_full=[NPC], scene_location={"lieu": SUB_PLACE}
        ),
        max_depth=1,
        max_choices=1,
        llm_model_identifier="gpt-5.6-luna",
        system_prompt_override="   ",
    )

    start = graph.generate_opening.await_args.args[0]
    assert start.system_prompt_override is None
    assert start.context_selections.scene_location == {"lieu": REGION, "sous_lieu": SUB_PLACE}
    assert REGION in (start.context_selections.locations_excerpt or [])


def test_fallback_client_applies_max_tokens_to_every_client() -> None:
    """Longueur maximale : le client de repli la pose sur le client créé et sur ceux à venir."""
    created: List[Any] = []

    def create(model_id: str, **_kwargs: Any) -> Any:
        client = MagicMock()
        client.max_tokens = 4000
        created.append(client)
        return client

    fallback = FallbackLLMClient(["gpt-a", "gpt-b"], create, {}, usage_service=None)
    apply_max_completion_tokens(fallback, 2000)
    first = fallback._get_client(0)
    second = fallback._get_client(1)

    assert fallback.max_tokens == 2000
    assert first.max_tokens == 2000
    assert second.max_tokens == 2000


def test_fallback_client_applies_reasoning_summary_to_every_client() -> None:
    """Trace demandée : le client de repli pose `reasoning_summary` sur chaque client de la chaîne."""
    created: List[Any] = []

    def create(model_id: str, **_kwargs: Any) -> Any:
        client = MagicMock()
        client.reasoning_summary = None
        created.append(client)
        return client

    fallback = FallbackLLMClient(["gpt-a", "gpt-b"], create, {}, usage_service=None)
    fallback.reasoning_summary = "auto"
    first = fallback._get_client(0)
    second = fallback._get_client(1)

    assert fallback.reasoning_summary == "auto"
    assert first.reasoning_summary == "auto"
    assert second.reasoning_summary == "auto"



PROMPT_SETTINGS: Dict[str, Any] = {
    "field_configs": {"character": ["Nom"]},
    "organization_mode": "minimal",
    "vocabulary_config": {"Localement": "auto"},
    "include_narrative_guides": False,
}


@pytest.fixture
def references(factory: Any) -> None:
    """Vocabulaire et guides factices : un terme cité par la fiche, un autre par rien."""
    builder = factory._prompt_engine._prompt_builder
    builder._vocab_service = VocabularyService()
    builder._vocab_service.load_vocabulary = lambda: [
        {"term": NPC, "definition": "Terme cité.", "popularité": "Localement"},
        {"term": "Zorblax", "definition": "Terme absent.", "popularité": "Localement"},
    ]
    builder._guides_service = MagicMock()
    builder._guides_service.load_for_prompt.return_value = {"dialogue_guide": "Guide maison."}


def _assert_prompt_settings_in(prompt: str) -> None:
    assert "Archiviste." not in prompt, "champ décoché envoyé"
    assert "Terme cité." in prompt
    assert "Terme absent." not in prompt, "terme que les fiches ne citent pas"
    assert "<narrative_guides>" not in prompt


@pytest.mark.usefixtures("references")
@pytest.mark.parametrize("mode", list(GENERATE_BODIES))
def test_generate_node_applies_prompt_settings(
    mode: str, client: TestClient, llm_client: MagicMock
) -> None:
    """Champs, vocabulaire et guides des Réglages : sans effet sur les générations jusqu'au 2026-12-28."""
    body = {
        "user_instructions": "Continue.",
        "context_selections": SELECTIONS,
        "player_character_id": PLAYER,
        "npc_speaker_id": NPC,
        **GENERATE_BODIES[mode],
    }
    response = client.post(f"{BASE}/generate-node", json={**body, **PROMPT_SETTINGS})
    assert response.status_code == 200, response.text
    prompts = _sent(llm_client)
    assert prompts
    for prompt in prompts:
        _assert_prompt_settings_in(prompt)

    assert client.post(f"{BASE}/generate-node", json=body).status_code == 200
    for prompt in _sent(llm_client)[len(prompts) :]:
        assert "Archiviste." in prompt
        assert "<narrative_guides>" in prompt
        assert "Terme cité." not in prompt


@pytest.mark.usefixtures("references")
def test_batch_job_applies_prompt_settings(
    client: TestClient, orchestrator: GraphNodeOrchestrator, llm_client: MagicMock
) -> None:
    seen = _run_batch_job(client, orchestrator, PROMPT_SETTINGS)

    assert seen["prompt_settings"] == PromptSettings(**PROMPT_SETTINGS)
    prompts = _sent(llm_client)
    assert len(prompts) >= 10
    for prompt in prompts:
        _assert_prompt_settings_in(prompt)


@pytest.mark.usefixtures("references")
def test_opening_applies_prompt_settings(factory: Any) -> None:
    built = factory.build_opening(
        GenerateUnityDialogueRequest(
            user_instructions="Elle entre.",
            context_selections=ContextSelection.model_validate(SELECTIONS),
            npc_speaker_id=NPC,
            player_character_id=PLAYER,
            **PROMPT_SETTINGS,
        )
    )
    _assert_prompt_settings_in(built.raw_prompt)


SRC = Path(__file__).resolve().parents[2]


def test_every_route_with_graph_settings_forwards_the_prompt_settings() -> None:
    """Une route qui transmet ``game_rules`` sans ``prompt_settings()`` ignorerait ces réglages en silence."""
    forgotten = [
        path.name
        for path in [*(SRC / "api/routers").glob("*.py"), SRC / "api/utils/graph_estimation.py"]
        if re.search(r"\.game_rules\b", source := path.read_text(encoding="utf-8"))
        and len(re.findall(r"\.prompt_settings\(\)", source)) < len(re.findall(r"\.game_rules\b", source))
    ]
    assert forgotten == []
