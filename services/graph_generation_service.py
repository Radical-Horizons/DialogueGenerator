"""Service pour générer des nœuds de dialogue en batch pour tous les choix d'un nœud parent."""
import asyncio
import logging
from dataclasses import dataclass, field
from typing import List, Dict, Any, Optional, Callable, Tuple

from models.dialogue_structure.unity_dialogue_node import UnityDialogueChoiceContent
from services.dialogue_path_context import (
    DialoguePathStep,
    build_ancestor_path_steps,
    build_enriched_generation_prompt,
)
from services.graph_choice_slots import (
    TEST_OUTCOMES,
    choice_has_test,
    count_open_slots,
    open_test_outcomes,
)
from services.graph_prompt_context import PromptRenderer
from services.generation_intention import record_node_intention
from services.llm_call_provenance import capture_llm_calls, link_nodes_to_calls
from services.generation_stream import describe_generation_error
from services.sibling_tasks import sibling_tasks
from services.unity_dialogue_generation_service import (
    UnityDialogueGenerationService,
    generate_stable_node_id,
    unwritten_outcomes_message,
)
from services.unity_node_validation_service import ChoicesMode, validate_enriched_node
from core.llm.errors import provider_failure
from core.llm.llm_client import ILLMClient

logger = logging.getLogger(__name__)


def _build_test_outcome_connections(
    source_test_node_id: str,
    connection_data: Dict[str, Any],
) -> List[Dict[str, Any]]:
    """Construit les connexions test-* des issues générées, depuis l'ID du TestNode."""
    connections: List[Dict[str, Any]] = []
    for field_name, handle_id in TEST_OUTCOMES:
        target_node_id = connection_data.get(field_name)
        if target_node_id:
            connections.append(
                {
                    "from": source_test_node_id,
                    "to": target_node_id,
                    "via_choice_index": None,
                    "connection_type": f"test-{handle_id}",
                }
            )
    return connections


@dataclass(frozen=True)
class _Batch:
    """Ce que partagent les réponses d'un même lot."""

    llm_client: ILLMClient
    parent_id: str
    parent_speaker: str
    parent_line: str
    instructions: str
    system_prompt_override: Optional[str]
    max_choices: Optional[int]
    """Plafond envoyé au modèle : ``None`` = libre, ``0`` = feuille."""
    choices_mode: ChoicesMode
    dialogue_nodes: Optional[List[Dict[str, Any]]]
    path_steps: List[DialoguePathStep]
    player_choice_label: str
    render_prompt: Optional[PromptRenderer]
    allow_partial: bool


@dataclass(frozen=True)
class _ChoiceResult:
    """Suite écrite sous une réponse ; une erreur peut accompagner des issues de test écrites en partie."""

    choice_index: int
    choice_text: str
    nodes: List[Dict[str, Any]] = field(default_factory=list)
    connections: List[Dict[str, Any]] = field(default_factory=list)
    error: Optional[str] = None
    exception: Optional[Exception] = None


class GraphGenerationService:
    """Service pour générer des nœuds de dialogue en batch.

    Pour chaque choix sans cible (ou END) : un nœud par issue de test encore vide si le
    choix a un test, sinon 1 nœud.
    Gère les IDs et les connexions (``choice`` ou ``test-*`` depuis le TestNode).
    """
    
    def __init__(self, generation_service: Optional[UnityDialogueGenerationService] = None):
        """Initialise le service.
        
        Args:
            generation_service: Service de génération Unity (par défaut: nouvelle instance).
        """
        self.generation_service = generation_service or UnityDialogueGenerationService()
        logger.info("GraphGenerationService initialisé")
    
    async def generate_nodes_for_all_choices(
        self,
        parent_node: Dict[str, Any],
        instructions: str,
        llm_client: ILLMClient,
        system_prompt_override: Optional[str] = None,
        max_choices: Optional[int] = None,
        progress_callback: Optional[Callable[[int, int], None]] = None,
        dialogue_nodes: Optional[List[Dict[str, Any]]] = None,
        player_choice_label: str = "PJ",
        choices_mode: ChoicesMode = "capped",
        render_prompt: Optional[PromptRenderer] = None,
        allow_partial: bool = True,
    ) -> Dict[str, Any]:
        """Génère la suite pour chaque choix du parent sans cible (ou END).

        Un choix avec attribut ``test`` non vide produit un nœud par issue **vide** et
        des connexions ``test-*`` depuis le TestNode (une issue déjà écrite n'est jamais
        régénérée) ; les autres choix : un nœud et une connexion ``choice`` depuis le parent.

        Args:
            parent_node: Nœud parent avec choix (format Unity JSON).
            instructions: Instructions pour guider la génération.
            llm_client: Client LLM pour la génération.
            system_prompt_override: Surcharge du system prompt (optionnel).
            max_choices: Nombre maximum de choix pour chaque nœud généré (optionnel).
            render_prompt: Enveloppe chaque corps dans le prompt complet (contexte GDD,
                catalogues) ; sans lui, le corps part seul.
            allow_partial: Si False, la première réponse en échec arrête les autres, issues de
                test comprises.

        Returns:
            Dictionnaire avec ``nodes``, ``connections`` (SuggestedConnection), compteurs batch.

        Raises:
            Exception: Une réponse a échoué sans ``allow_partial``, ou le fournisseur n'en a rendu aucune.
        """
        parent_id = parent_node["id"]
        parent_choices = parent_node.get("choices", [])
        open_choices = [(i, choice) for i, choice in enumerate(parent_choices) if count_open_slots(choice)]
        batch = _Batch(
            llm_client=llm_client,
            parent_id=parent_id,
            parent_speaker=parent_node.get("speaker", "PNJ"),
            parent_line=parent_node.get("line", ""),
            instructions=instructions,
            system_prompt_override=system_prompt_override,
            max_choices=None if choices_mode == "free" and max_choices != 0 else max_choices,
            choices_mode=choices_mode,
            dialogue_nodes=dialogue_nodes,
            path_steps=build_ancestor_path_steps(dialogue_nodes, parent_id) if dialogue_nodes else [],
            player_choice_label=player_choice_label,
            render_prompt=render_prompt,
            allow_partial=allow_partial,
        )

        logger.info("Génération batch: %s réponse(s) à suivre pour le parent %s", len(open_choices), parent_id)
        results = await self._write_choices(batch, open_choices, progress_callback)
        nodes = [node for result in results for node in result.nodes]
        failures = [result for result in results if result.error]
        if not nodes:
            _raise_provider_failure(failures)
        logger.log(
            logging.WARNING if failures else logging.INFO,
            "Génération batch terminée: %s nœud(s), %s échec(s) pour le parent %s",
            len(nodes),
            len(failures),
            parent_id,
        )

        return {
            "nodes": nodes,
            "connections": [connection for result in results for connection in result.connections],
            "failed_choices": [
                {"choice_index": f.choice_index, "choice_text": f.choice_text, "error": f.error} for f in failures
            ],
            "connected_choices_count": len(parent_choices) - len(open_choices),
            "generated_choices_count": len(nodes),
            "failed_choices_count": len(failures),
            "total_choices_count": len(parent_choices),
        }

    async def _write_choices(
        self,
        batch: _Batch,
        open_choices: List[Tuple[int, Dict[str, Any]]],
        progress_callback: Optional[Callable[[int, int], None]],
    ) -> List[_ChoiceResult]:
        """Écrit ensemble la suite de chaque réponse, rendue dans l'ordre des réponses."""
        results: List[_ChoiceResult] = []
        async with sibling_tasks() as group:
            tasks: List[asyncio.Task[_ChoiceResult]] = []
            for choice_index, choice in open_choices:
                tasks.append(group.create_task(self._write_choice(batch, choice_index, choice)))
                await asyncio.sleep(0)

            for finished in asyncio.as_completed(tasks):
                results.append(await finished)
                if progress_callback:
                    try:
                        progress_callback(len(results), len(open_choices))
                    except Exception as e:
                        logger.warning("Erreur dans progress_callback: %s", e)

        return sorted(results, key=lambda result: result.choice_index)

    async def _write_choice(self, batch: _Batch, choice_index: int, choice: Dict[str, Any]) -> _ChoiceResult:
        """Suite d'une réponse, ou son erreur : elle ne perd pas les autres, déjà payées."""
        write = self._write_test_outcomes if choice_has_test(choice) else self._write_followup
        try:
            return await write(batch, choice_index, choice)
        except Exception as e:
            logger.error(
                "Erreur génération réponse %s du parent %s: %s", choice_index, batch.parent_id, e, exc_info=True
            )
            if not batch.allow_partial:
                raise
            return _ChoiceResult(
                choice_index, choice.get("text", ""), error=describe_generation_error(e)[0], exception=e
            )

    async def _write_test_outcomes(
        self, batch: _Batch, choice_index: int, choice: Dict[str, Any]
    ) -> _ChoiceResult:
        """Écrit les issues encore vides d'une réponse à test, reliées depuis son TestNode."""
        written = await self.generation_service.generate_nodes_for_choice_with_test(
            llm_client=batch.llm_client,
            choice_content=UnityDialogueChoiceContent.model_validate(choice),
            parent_node_id=batch.parent_id,
            choice_index=choice_index,
            instructions=batch.instructions,
            parent_speaker=batch.parent_speaker,
            parent_line=batch.parent_line,
            system_prompt_override=batch.system_prompt_override,
            path_steps=batch.path_steps or None,
            player_choice_label=batch.player_choice_label,
            render_prompt=batch.render_prompt,
            outcomes=open_test_outcomes(choice),
            max_choices=batch.max_choices,
            allow_partial=batch.allow_partial,
        )
        failed_outcomes = written.get("failed_outcomes")
        return _ChoiceResult(
            choice_index,
            choice.get("text", ""),
            nodes=written["nodes"],
            connections=_build_test_outcome_connections(
                f"test-node-{batch.parent_id}-choice-{choice_index}", written["connections"][0]
            ),
            error=unwritten_outcomes_message(failed_outcomes) if failed_outcomes else None,
        )

    async def _write_followup(
        self, batch: _Batch, choice_index: int, choice: Dict[str, Any]
    ) -> _ChoiceResult:
        """Écrit la réplique qui suit une réponse sans test, reliée depuis le parent."""
        choice_text = choice.get("text", "")
        prompt = build_enriched_generation_prompt(
            nodes=batch.dialogue_nodes,
            parent_node_id=batch.parent_id,
            parent_speaker=batch.parent_speaker,
            parent_line=batch.parent_line,
            user_instructions=batch.instructions,
            choice_text=choice_text,
            player_choice_label=batch.player_choice_label,
        )
        if batch.render_prompt:
            prompt = batch.render_prompt(prompt, batch.max_choices)

        # Capture posée dans la tâche du choix : appels concurrents, liens distincts.
        with capture_llm_calls() as llm_calls:
            response = await self.generation_service.generate_dialogue_node(
                llm_client=batch.llm_client,
                prompt=prompt,
                system_prompt_override=batch.system_prompt_override,
                max_choices=batch.max_choices,
            )
        node = self.generation_service.enrich_with_ids(content=response, start_id=generate_stable_node_id())[0]
        validate_enriched_node(node, max_choices=batch.max_choices, choices_mode=batch.choices_mode)
        link_nodes_to_calls([node["id"]], llm_calls)
        record_node_intention([node["id"]], response)
        return _ChoiceResult(
            choice_index,
            choice_text,
            nodes=[node],
            connections=[
                {
                    "from": batch.parent_id,
                    "to": node["id"],
                    "via_choice_index": choice_index,
                    "connection_type": "choice",
                }
            ],
        )


def _raise_provider_failure(failures: List[_ChoiceResult]) -> None:
    """Relève la panne du fournisseur, s'il y en a une : la route la traduit mieux qu'un échec de lot."""
    for failure in failures:
        if failure.exception is not None and provider_failure(failure.exception) is not None:
            raise failure.exception
