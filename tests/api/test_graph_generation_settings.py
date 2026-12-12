"""Réglages de génération des scènes (story 20.27 lot C).

Règles du jeu, prompt système, nombre de réponses et longueur maximale des Réglages
doivent atteindre le prompt (ou le client LLM) sur chaque voie du graphe : suite, test,
lot de choix, régénération, job de lot, estimation et expand-tree. On lit le prompt
réellement passé au client factice, avec le vrai ``PromptEngine``. Aucun appel LLM réel.
Le lieu d'une fiche de scène est rangé en région + sous-lieu (``split_scene_place``).
"""
from __future__ import annotations

import json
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
    get_unity_dialogue_orchestrator,
)
from api.main import app
from api.routers.graph_router_helpers import apply_max_completion_tokens
from api.schemas.dialogue import ContextSelection, GenerateUnityDialogueResponse
from core.context.context_builder import ContextBuilder
from core.llm.fallback_client import FallbackLLMClient
from services.dialogue_tree_expansion_service import (
    DialogueTreeExpansionService,
    TreeExpansionResult,
)
from services.graph_node_orchestrator import GenerationResult, GraphNodeOrchestrator
from services.scene_dramatis import split_scene_place
from services.unity_dialogue_orchestrator import UnityDialogueOrchestrator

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


@pytest.mark.parametrize("settings", [SETTINGS, {}], ids=["reglages", "defaut"])
def test_regenerate_applies_scene_settings(
    settings: Dict[str, Any], client: TestClient, llm_client: MagicMock
) -> None:
    """Régénération : mêmes réglages que la suite."""
    llm_client.max_tokens = 4000
    response = client.post(
        f"{BASE}/nodes/node-1/regenerate",
        json={
            "dialogue_id": "current",
            "new_instructions": "Plus court",
            "parent_node_id": "P",
            "parent_node_content": PARENT,
            "context_selections": SELECTIONS,
            "player_character_id": PLAYER,
            **settings,
        },
    )

    assert response.status_code == 200, response.text
    (_assert_settings_in if settings else _assert_settings_absent)(_sent(llm_client)[0])
    if settings:
        assert _system_prompts(llm_client)[0] == SYSTEM
        assert llm_client.max_tokens == 2000


@pytest.mark.parametrize("endpoint", ["estimate-cost", "prompt-preview"])
@pytest.mark.parametrize("settings", [SETTINGS, {}], ids=["reglages", "defaut"])
def test_estimate_counts_scene_settings(
    settings: Dict[str, Any], endpoint: str, client: TestClient
) -> None:
    """Estimation et aperçu : le prompt compté porte les réglages, la réponse vaut la longueur max."""
    counted: List[str] = []
    tokens = MagicMock()

    def estimate(prompt: str, _model: str) -> tuple[int, int]:
        counted.append(prompt)
        return (100, 50)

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
    assert completion == (2000 if settings else 50)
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
            title="Réglages",
        )
    )
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_dialogue_tree_expansion_service] = lambda: expansion
    app.dependency_overrides[get_unity_dialogue_orchestrator] = lambda: MagicMock(
        spec=UnityDialogueOrchestrator
    )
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
    assert kwargs["max_completion_tokens"] == 2000
    assert kwargs["reasoning_effort"] == "high"
    assert fake_client.max_tokens == 2000


@pytest.mark.asyncio
async def test_expand_tree_service_passes_settings_to_start_and_children() -> None:
    """Expand-tree : le START et chaque suite reçoivent règles et prompt système."""
    unity = MagicMock()
    start_json = json.dumps(
        [{"id": "START", "speaker": NPC, "line": "Bonjour", "choices": [{"text": "A"}]}]
    )
    unity.generate = AsyncMock(
        return_value=GenerateUnityDialogueResponse(
            json_content=start_json,
            title="Test",
            raw_prompt="prompt",
            prompt_hash="hash",
            estimated_tokens=100,
        )
    )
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
    service = DialogueTreeExpansionService(graph_orchestrator=graph)
    await service.expand(
        unity_orchestrator=unity,
        llm_client=MagicMock(),
        user_instructions="Scène",
        context_selections=ContextSelection(characters_full=[NPC]),
        max_depth=1,
        max_choices=1,
        llm_model_identifier="gpt-5.6-luna",
        system_prompt_override=SYSTEM,
        game_rules=RULES,
        max_completion_tokens=2000,
        reasoning_effort="high",
    )

    start = unity.generate.await_args.args[0]
    assert start.game_rules == RULES
    assert start.system_prompt_override == SYSTEM
    assert start.max_completion_tokens == 2000
    assert start.reasoning_effort == "high"
    assert children
    for kwargs in children:
        assert kwargs["game_rules"] == RULES
        assert kwargs["system_prompt_override"] == SYSTEM


@pytest.mark.asyncio
async def test_expand_tree_start_splits_place_and_keeps_default_on_blank_prompt(
    context_builder: ContextBuilder,
) -> None:
    """Expand-tree : le lieu du START est rangé en région + sous-lieu ; un prompt blanc = défaut."""
    unity = MagicMock()
    unity.dialogue_service.context_builder = context_builder
    unity.generate = AsyncMock(
        return_value=GenerateUnityDialogueResponse(
            json_content=json.dumps([{"id": "START", "speaker": NPC, "line": "Bonjour"}]),
            title="Test",
            raw_prompt="prompt",
            prompt_hash="hash",
            estimated_tokens=100,
        )
    )
    service = DialogueTreeExpansionService(graph_orchestrator=MagicMock())
    await service.expand(
        unity_orchestrator=unity,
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

    start = unity.generate.await_args.args[0]
    assert start.system_prompt_override is None
    assert start.context_selections.scene_location == {"lieu": REGION, "sous_lieu": SUB_PLACE}
    assert REGION in (start.context_selections.locations_excerpt or [])


def test_fallback_client_applies_max_tokens_to_every_client() -> None:
    """Longueur maximale : le client de repli la pose sur le client créé et sur ceux à venir."""
    created: List[Any] = []

    def create(model_id: str, **_kwargs: Any) -> Any:
        client = MagicMock()
        client.max_tokens = 4000
        client.get_max_tokens.return_value = 4000
        created.append(client)
        return client

    fallback = FallbackLLMClient(["gpt-a", "gpt-b"], create, {}, usage_service=None)
    apply_max_completion_tokens(fallback, 2000)
    first = fallback._get_client(0)
    second = fallback._get_client(1)

    assert fallback.get_max_tokens() == 2000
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

