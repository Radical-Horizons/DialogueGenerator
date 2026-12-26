"""Service pour générer des nœuds de dialogue en batch pour tous les choix d'un nœud parent."""
import asyncio
import logging
from typing import List, Dict, Any, Optional, Callable, Tuple

from models.dialogue_structure.unity_dialogue_node import UnityDialogueChoiceContent
from services.dialogue_path_context import (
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
    UNUSABLE_ANSWER_MESSAGE,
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


def _choice_failure(exc: Exception, choice: Dict[str, Any]) -> Dict[str, Any]:
    """Échec d'une réponse : message lisible, texte de la réponse et erreur d'origine."""
    return {
        "error": describe_generation_error(exc)[0],
        "choice_text": choice.get("text", ""),
        "exception": exc,
    }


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
        context: Dict[str, Any],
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
            context: Sélection GDD enrichie (le contexte rendu arrive par ``render_prompt``).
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
        parent_id = parent_node.get("id", "UNKNOWN")
        parent_choices = parent_node.get("choices", [])
        
        # Ne garder que les choix avec au moins un emplacement à écrire
        choices_to_generate = []
        connected_choices_count = 0
        for i, choice in enumerate(parent_choices):
            if count_open_slots(choice):
                choices_to_generate.append((i, choice))
            else:
                connected_choices_count += 1
        
        if not choices_to_generate:
            logger.info(f"Aucun choix à générer pour le nœud parent {parent_id} (tous déjà connectés)")
            return {
                "nodes": [],
                "connections": [],
                "connected_choices_count": connected_choices_count,
                "generated_choices_count": 0,
                "failed_choices_count": 0,
                "total_choices_count": len(parent_choices)
            }
        
        logger.info(
            "Génération batch parallèle: %s groupe(s) de choix pour le parent %s",
            len(choices_to_generate),
            parent_id,
        )

        path_steps = (
            build_ancestor_path_steps(dialogue_nodes, str(parent_id)) if dialogue_nodes else []
        )

        llm_max_choices: Optional[int]
        if max_choices == 0:
            llm_max_choices = 0
        elif choices_mode == "free":
            llm_max_choices = None
        else:
            llm_max_choices = max_choices

        async def generate_for_one_choice(
            choice_index: int, choice: Dict[str, Any]
        ) -> Tuple[
            int,
            List[Dict[str, Any]],
            List[Dict[str, Any]],
            Optional[Dict[str, Any]],
        ]:
            """Retourne (index, nodes, connections, error_dict|None).

            Une erreur peut accompagner des nœuds : issues de test écrites en partie.
            """
            parent_speaker = parent_node.get("speaker", "PNJ")
            parent_line = parent_node.get("line", "")

            if choice_has_test(choice):
                try:
                    choice_content = UnityDialogueChoiceContent.model_validate(choice)
                    result = await self.generation_service.generate_nodes_for_choice_with_test(
                        llm_client=llm_client,
                        choice_content=choice_content,
                        parent_node_id=str(parent_id),
                        choice_index=choice_index,
                        instructions=instructions,
                        parent_speaker=parent_speaker,
                        parent_line=parent_line,
                        system_prompt_override=system_prompt_override,
                        path_steps=path_steps or None,
                        player_choice_label=player_choice_label,
                        render_prompt=render_prompt,
                        outcomes=open_test_outcomes(choice),
                        max_choices=llm_max_choices,
                        allow_partial=allow_partial,
                    )
                    nodes = result.get("nodes") or []
                    conns_raw = result.get("connections") or []
                    if not nodes or not conns_raw:
                        return (
                            choice_index,
                            [],
                            [],
                            {
                                "error": UNUSABLE_ANSWER_MESSAGE,
                                "choice_text": choice.get("text", ""),
                            },
                        )
                    test_node_id = f"test-node-{parent_id}-choice-{choice_index}"
                    connections = _build_test_outcome_connections(test_node_id, conns_raw[0])
                    failed_outcomes = result.get("failed_outcomes")
                    error = (
                        {
                            "error": unwritten_outcomes_message(failed_outcomes),
                            "choice_text": choice.get("text", ""),
                        }
                        if failed_outcomes
                        else None
                    )
                    return (choice_index, nodes, connections, error)
                except Exception as e:
                    logger.error(
                        "Erreur génération des issues de test, choix %s parent %s: %s",
                        choice_index,
                        parent_id,
                        e,
                        exc_info=True,
                    )
                    return (choice_index, [], [], _choice_failure(e, choice))

            choice_text = choice.get("text", "")
            enriched_instructions = build_enriched_generation_prompt(
                nodes=dialogue_nodes,
                parent_node_id=str(parent_id),
                parent_speaker=parent_speaker,
                parent_line=parent_line,
                user_instructions=instructions,
                choice_text=choice_text,
                player_choice_label=player_choice_label,
            )
            prompt = (
                render_prompt(enriched_instructions, llm_max_choices)
                if render_prompt
                else enriched_instructions
            )
            try:
                # Capture posée dans la tâche du choix : appels concurrents, liens distincts.
                with capture_llm_calls() as llm_calls:
                    response = await self.generation_service.generate_dialogue_node(
                        llm_client=llm_client,
                        prompt=prompt,
                        system_prompt_override=system_prompt_override,
                        max_choices=llm_max_choices,
                    )

                start_id = generate_stable_node_id()
                enriched_nodes = self.generation_service.enrich_with_ids(
                    content=response,
                    start_id=start_id,
                )

                if not enriched_nodes:
                    logger.warning(
                        "Aucun nœud enrichi pour choix %s du parent %s",
                        choice_index,
                        parent_id,
                    )
                    return (
                        choice_index,
                        [],
                        [],
                        {"error": UNUSABLE_ANSWER_MESSAGE, "choice_text": choice_text},
                    )
                generated_node = enriched_nodes[0]
                if not generated_node.get("id"):
                    logger.error("Nœud choix %s sans ID — ignoré", choice_index)
                    return (
                        choice_index,
                        [],
                        [],
                        {"error": UNUSABLE_ANSWER_MESSAGE, "choice_text": choice_text},
                    )
                validate_enriched_node(
                    generated_node,
                    max_choices=None if choices_mode == "free" and max_choices not in (0, None) else max_choices,
                    choices_mode="free" if choices_mode == "free" and max_choices not in (0, None) else choices_mode,
                )
                link_nodes_to_calls([generated_node["id"]], llm_calls)
                record_node_intention([generated_node["id"]], response)
                connection = {
                    "from": parent_id,
                    "to": generated_node["id"],
                    "via_choice_index": choice_index,
                    "connection_type": "choice",
                }
                return (choice_index, [generated_node], [connection], None)
            except Exception as e:
                logger.error(
                    "Erreur génération nœud choix %s parent %s: %s",
                    choice_index,
                    parent_id,
                    e,
                    exc_info=True,
                )
                return (choice_index, [], [], _choice_failure(e, choice))

        completed_count = 0
        total_count = len(choices_to_generate)
        results: List[
            Tuple[
                int,
                List[Dict[str, Any]],
                List[Dict[str, Any]],
                Optional[Dict[str, Any]],
            ]
        ] = []

        async with sibling_tasks() as group:
            tasks: List[asyncio.Task] = []
            for choice_index, choice in choices_to_generate:
                tasks.append(group.create_task(generate_for_one_choice(choice_index, choice)))
                await asyncio.sleep(0)

            for coro in asyncio.as_completed(tasks):
                result = await coro
                failure = result[3]
                if failure is not None and not allow_partial:
                    raise failure.get("exception") or ValueError(failure["error"])
                completed_count += 1
                results.append(result)

                if progress_callback:
                    try:
                        progress_callback(completed_count, total_count)
                    except Exception as e:
                        logger.warning("Erreur dans progress_callback: %s", e)

        results.sort(key=lambda x: x[0])

        generated_nodes: List[Dict[str, Any]] = []
        suggested_connections: List[Dict[str, Any]] = []
        failed_choices: List[Dict[str, Any]] = []

        for choice_index, nodes, conns, err in results:
            generated_nodes.extend(nodes)
            suggested_connections.extend(conns)
            if err is not None:
                failed_choices.append(
                    {
                        "choice_index": choice_index,
                        "choice_text": err.get("choice_text", ""),
                        "error": err.get("error", "Unknown error"),
                    }
                )

        if not generated_nodes:
            for _, _, _, err in results:
                cause = (err or {}).get("exception")
                if cause is not None and provider_failure(cause) is not None:
                    raise cause
        
        # Logger un avertissement si des échecs partiels
        if failed_choices:
            logger.warning(
                f"Génération batch partielle: {len(generated_nodes)}/{len(choices_to_generate)} "
                f"nœud(s) généré(s) avec succès, {len(failed_choices)} échec(s) pour le parent {parent_id}"
            )
        else:
            logger.info(
                f"Génération batch terminée: {len(generated_nodes)} nœud(s) généré(s) "
                f"pour le parent {parent_id}"
            )

        return {
            "nodes": generated_nodes,
            "connections": suggested_connections,
            "failed_choices": failed_choices,  # Retourner les échecs pour information
            "connected_choices_count": connected_choices_count,
            "generated_choices_count": len(generated_nodes),
            "failed_choices_count": len(failed_choices),
            "total_choices_count": len(parent_choices),
        }
