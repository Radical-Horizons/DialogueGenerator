"""Notes d'intention d'une génération du graphe (story 20.23, R23).

Interrupteur coupé : exactement le schéma de sortie d'aujourd'hui. Ouvert : ``intention``
avant ``node``, rangée par nœud, jamais dans le nœud ni dans l'export.
"""

from __future__ import annotations

import asyncio
import copy
from typing import Any, Dict, List, Optional
from unittest.mock import MagicMock

import pytest

from core.llm.llm_client import DummyLLMClient
from core.llm.openai.parameter_builder import OpenAIParameterBuilder
from models.dialogue_structure.unity_dialogue_node import (
    INTENTION_FIRST_SENTENCE,
    UnityDialogueGenerationResponse,
    UnityDialogueGenerationWithIntentResponse,
    is_unity_generation_model,
)
from services.generation_intention import (
    generation_response_model,
    intent_notes,
    intent_notes_enabled,
    record_node_intention,
    resolve_intent_notes,
)
from services.generation_stream import (
    GenerationStreamSink,
    extract_partial_node,
    stream_generation_to,
)
from services.graph_node_orchestrator import GraphNodeOrchestrator
from services.unity_dialogue_generation_service import UnityDialogueGenerationService
from services.unity_export_normalizer import normalize_unity_export_document

INTENTION = "Faire douter le garde pour ouvrir une négociation, en reprenant la fiche du poste."


class RecordingClient:
    """Faux client d'un bloc : mémorise le schéma demandé, rend un nœud (avec intention si demandée)."""

    def __init__(self, intention: str = INTENTION) -> None:
        self.models: List[Any] = []
        self.intention = intention

    async def generate_variants(
        self,
        prompt: str,
        k: int = 1,
        response_model: Any = None,
        previous_dialogue_context: Optional[List[Dict[str, Any]]] = None,
        user_system_prompt_override: Optional[str] = None,
    ) -> List[Any]:
        """Rend un nœud conforme au schéma reçu."""
        self.models.append(response_model)
        payload: Dict[str, Any] = {
            "title": "Garde",
            "node": {
                "displayName": "Le garde hésite",
                "speaker": "Garde",
                "line": "*Il baisse sa lance.* Halte !",
                "choices": [{"text": "Je passe"}, {"text": "Je recule", "test": "Charisme+Persuasion:8"}],
            },
        }
        if response_model is UnityDialogueGenerationWithIntentResponse:
            payload["intention"] = self.intention
        return [response_model.model_validate(payload)]

    def get_max_tokens(self) -> int:
        """Plafond factice."""
        return 1000


def _tool_schema(response_model: Any) -> Dict[str, Any]:
    """Schéma réellement envoyé à OpenAI (mode strict) pour ``response_model``."""
    tool = OpenAIParameterBuilder.build_tool_definition(response_model)
    assert tool is not None
    return tool["parameters"]


class TestSchemaSwitch:
    """Interrupteur coupé : schéma d'aujourd'hui ; ouvert : intention avant le nœud."""

    def test_default_outside_any_request_is_todays_schema(self) -> None:
        """Hors requête et interrupteur coupé : ``UnityDialogueGenerationResponse`` lui-même."""
        assert generation_response_model() is UnityDialogueGenerationResponse
        with intent_notes(False):
            assert not intent_notes_enabled()
            assert generation_response_model() is UnityDialogueGenerationResponse
        assert "intention" not in _tool_schema(UnityDialogueGenerationResponse)["properties"]

    def test_enabled_schema_declares_intention_before_node(self) -> None:
        """Ouvert : ``title``, ``intention``, ``node`` dans cet ordre, intention requise."""
        with intent_notes(True):
            model = generation_response_model()
        assert model is UnityDialogueGenerationWithIntentResponse
        schema = _tool_schema(model)
        assert list(schema["properties"]) == ["title", "intention", "node"]
        assert "intention" in schema["required"]
        assert "60 mots" in schema["properties"]["intention"]["description"]
        assert schema["properties"]["node"] == _tool_schema(UnityDialogueGenerationResponse)["properties"]["node"]

    def test_enabled_schema_description_is_the_parents_plus_one_sentence(self) -> None:
        """Les deux bras ne diffèrent que par l'intention : description du parent + une phrase."""
        parent = UnityDialogueGenerationResponse.model_json_schema()["description"]
        with_intent = UnityDialogueGenerationWithIntentResponse.model_json_schema()["description"]
        assert with_intent == f"{parent}\n\n{INTENTION_FIRST_SENTENCE}"

    def test_both_models_are_unity_generation_models(self) -> None:
        """Les correspondances des clients reconnaissent les deux schémas, et eux seuls."""
        assert is_unity_generation_model(UnityDialogueGenerationResponse)
        assert is_unity_generation_model(UnityDialogueGenerationWithIntentResponse)
        assert not is_unity_generation_model(dict)
        assert not is_unity_generation_model(None)

    @pytest.mark.asyncio
    async def test_service_sends_todays_schema_when_off(self) -> None:
        """AC R23 : coupé, le client reçoit exactement ``UnityDialogueGenerationResponse``."""
        client = RecordingClient()
        await UnityDialogueGenerationService().generate_dialogue_node(client, "p")  # type: ignore[arg-type]
        with intent_notes(False):
            await UnityDialogueGenerationService().generate_dialogue_node(client, "p")  # type: ignore[arg-type]
        assert client.models == [UnityDialogueGenerationResponse, UnityDialogueGenerationResponse]

    @pytest.mark.asyncio
    async def test_service_asks_for_intention_when_on(self) -> None:
        """Ouvert : schéma avec intention, réponse validée qui la porte."""
        client = RecordingClient()
        with intent_notes(True):
            result = await UnityDialogueGenerationService().generate_dialogue_node(client, "p")  # type: ignore[arg-type]
        assert client.models == [UnityDialogueGenerationWithIntentResponse]
        assert isinstance(result, UnityDialogueGenerationWithIntentResponse)
        assert result.intention == INTENTION

    def test_dict_result_is_validated_against_the_requested_schema(self) -> None:
        """Un client qui rend un dict garde l'intention s'il l'a demandée."""
        raw = {"title": "T", "intention": INTENTION, "node": {"line": "Halte !"}}
        result = UnityDialogueGenerationService().normalize_generation_response(
            raw, max_choices=0, response_model=UnityDialogueGenerationWithIntentResponse
        )
        assert isinstance(result, UnityDialogueGenerationWithIntentResponse)
        assert result.intention == INTENTION

    def test_config_default_and_request_override(self) -> None:
        """La requête l'emporte ; sans elle, ``intent_notes_default`` (seul ``true`` l'ouvre)."""
        config = MagicMock()
        config.get_llm_setting.return_value = True
        assert resolve_intent_notes(None, config) is True
        assert resolve_intent_notes(False, config) is False
        config.get_llm_setting.return_value = False
        assert resolve_intent_notes(None, config) is False
        assert resolve_intent_notes(True, config) is True
        assert resolve_intent_notes(None, MagicMock()) is False
        config.get_llm_setting.assert_called_with("intent_notes_default", False)


class TestRecording:
    """Une intention par nœud, rien quand c'est coupé ou vide."""

    def test_recorded_only_when_enabled_and_not_blank(self) -> None:
        """Coupé, hors requête ou vide : aucune entrée ; ouvert : texte sans blancs autour."""
        response = UnityDialogueGenerationWithIntentResponse.model_validate(
            {"title": "T", "intention": f"  {INTENTION}\n", "node": {"line": "x"}}
        )
        blank = UnityDialogueGenerationWithIntentResponse.model_validate(
            {"title": "T", "intention": "   ", "node": {"line": "x"}}
        )
        record_node_intention(["hors"], response)
        with intent_notes(False) as off:
            record_node_intention(["n1"], response)
        assert off == {}
        with intent_notes(True) as on:
            record_node_intention(["n1"], response)
            record_node_intention(["n2"], blank)
            record_node_intention(["n3"], UnityDialogueGenerationResponse.model_validate({"title": "T", "node": {}}))
        assert on == {"n1": INTENTION}

    @pytest.mark.asyncio
    async def test_child_tasks_share_the_request_table(self) -> None:
        """Les tâches filles (gather des issues) écrivent dans la table de la requête."""
        response = UnityDialogueGenerationWithIntentResponse.model_validate(
            {"title": "T", "intention": INTENTION, "node": {"line": "x"}}
        )

        async def child(node_id: str) -> None:
            await asyncio.sleep(0)
            record_node_intention([node_id], response)

        with intent_notes(True) as intentions:
            await asyncio.gather(child("a"), child("b"))
        assert set(intentions) == {"a", "b"}


class TestOrchestrator:
    """Suite et test à 4 issues : une intention par nœud, nœud et export inchangés."""

    @staticmethod
    async def _generate(enabled: bool, parent: Dict[str, Any], **kwargs: Any) -> Any:
        orchestrator = GraphNodeOrchestrator(generation_service=UnityDialogueGenerationService())
        with intent_notes(enabled) as intentions:
            result = await orchestrator.generate(
                llm_client=RecordingClient(),  # type: ignore[arg-type]
                parent_node_id=parent["id"],
                parent_node_content=parent,
                user_instructions="Suite",
                context_selections={},
                **kwargs,
            )
        return result, dict(intentions)

    @pytest.mark.asyncio
    async def test_continuation_node_has_its_intention_but_no_intention_key(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """AC R23 : nœud (et export normalisé) identiques avec ou sans intention."""
        monkeypatch.setattr(
            "services.graph_node_orchestrator.generate_stable_node_id", lambda: "node-fixe"
        )
        parent = {"id": "P", "speaker": "PNJ", "line": "Que voulez-vous ?", "choices": [{"text": "Passer"}]}
        with_result, with_intentions = await self._generate(True, parent, target_choice_index=0)
        without_result, without_intentions = await self._generate(False, parent, target_choice_index=0)

        assert with_intentions == {"node-fixe": INTENTION}
        assert without_intentions == {}
        assert with_result.nodes == without_result.nodes
        assert "intention" not in str(with_result.nodes)

        def exported(nodes: List[Dict[str, Any]]) -> Any:
            document = {"schemaVersion": "1.2.0", "nodes": [copy.deepcopy(parent), *copy.deepcopy(nodes)]}
            return normalize_unity_export_document(document)

        assert exported(with_result.nodes) == exported(without_result.nodes)

    @pytest.mark.asyncio
    async def test_four_outcomes_each_get_their_intention(self) -> None:
        """Choix testé : 4 appels, 4 nœuds, une intention chacun."""
        parent = {
            "id": "P",
            "speaker": "PNJ",
            "line": "Que voulez-vous ?",
            "choices": [{"text": "Je force la porte", "test": "Force+Athletisme:8"}],
        }
        result, intentions = await self._generate(True, parent, target_choice_index=0)
        assert len(result.nodes) == 4
        assert set(intentions) == {node["id"] for node in result.nodes}
        assert all("intention" not in node for node in result.nodes)


class TestStreamed:
    """Voie diffusée : même schéma, brouillon intact pendant que l'intention arrive."""

    @pytest.mark.asyncio
    async def test_dummy_stream_carries_intention_when_on(self) -> None:
        """Dummy diffusant : intention dans le résultat, brouillon final = la réplique."""
        events: List[Dict[str, Any]] = []
        sink = GenerationStreamSink(model_name="m", publish=events.append, draft_interval_seconds=0)
        with intent_notes(True), stream_generation_to(sink):
            result = await UnityDialogueGenerationService().generate_dialogue_node(
                DummyLLMClient(delay_seconds=0), "p"
            )
        assert isinstance(result, UnityDialogueGenerationWithIntentResponse)
        assert result.intention
        drafts = [event["draft"] for event in events if event["type"] == "draft"]
        assert drafts[-1]["line"] == result.node.line

    def test_partial_intention_does_not_leak_into_the_draft(self) -> None:
        """Tant que seule l'intention est arrivée, le brouillon reste vide ; puis titre et réplique."""
        assert extract_partial_node('{"title":"Garde","intention":"Faire douter le') == {
            "title": "",
            "line": "",
            "choices": [],
        }
        draft = extract_partial_node(
            '{"title":"Garde","intention":"Faire douter.","node":{"displayName":"Le garde","line":"Hal'
        )
        assert draft == {"title": "Le garde", "line": "Hal", "choices": []}
