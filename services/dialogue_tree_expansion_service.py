"""Expansion BFS d'un dialogue Unity complet (START + N rounds de choix PJ)."""
from __future__ import annotations

import asyncio
import json
import logging
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional

from api.schemas.dialogue import ContextSelection, GenerateUnityDialogueRequest
from core.llm.llm_client import ILLMClient
from services.document_choice_id_service import ensure_document_choice_ids
from services.generation_stream import describe_generation_error
from services.graph_choice_slots import (
    TEST_OUTCOMES,
    count_parent_open_slots,
    split_test_node_id,
)
from services.graph_node_orchestrator import GraphNodeOrchestrator
from services.llm_call_provenance import capture_llm_calls, link_nodes_to_calls
from services.scene_dramatis import (
    enrich_context_selections_for_scene,
    place_scene_selections,
    resolve_scene_dramatis,
)
from services.unity_dialogue_orchestrator import UnityDialogueOrchestrator
from services.unity_node_validation_service import (
    ChoicesMode,
    infer_choices_mode,
    validate_enriched_node,
)

logger = logging.getLogger(__name__)

ProgressCallback = Callable[[int, int, int, int], None]
ExpansionStatus = str

# Type de connexion d'une issue de test → champ de la réponse testée.
_OUTCOME_FIELDS: Dict[str, str] = {f"test-{name}": choice_field for choice_field, name in TEST_OUTCOMES}


@dataclass
class TreeExpansionParentFailure:
    """Échec structuré d'expansion sur un nœud parent."""

    parent_id: str
    round_num: int
    error: str
    error_code: str = "expansion_failed"


class TreeExpansionError(Exception):
    """Erreur bloquante pendant l'expansion BFS (fail-fast)."""

    def __init__(
        self,
        message: str,
        *,
        failure: Optional[TreeExpansionParentFailure] = None,
        failed_parent_details: Optional[List[TreeExpansionParentFailure]] = None,
    ) -> None:
        """Initialise avec message et détails optionnels."""
        super().__init__(message)
        self.failure = failure
        self.failed_parent_details = failed_parent_details or (
            [failure] if failure else []
        )


@dataclass
class TreeExpansionResult:
    """Résultat d'une expansion d'arbre de dialogue."""

    document: Dict[str, Any]
    node_count: int
    llm_calls: int
    levels_expanded: int
    failed_parents: List[str] = field(default_factory=list)
    failed_parent_details: List[TreeExpansionParentFailure] = field(default_factory=list)
    expansion_status: ExpansionStatus = "complete"
    title: str = "Dialogue auto"


def estimate_tree_llm_calls(max_depth: int, max_choices: int) -> int:
    """Estime le nombre d'appels LLM pour une expansion complète, sans réponse à test.

    Une réponse à test demande quatre appels, un par issue, mais aucun ensuite : ses issues
    restent des feuilles.

    Args:
        max_depth: Nombre de rounds de choix PJ après le START.
        max_choices: Nombre de choix par nœud intermédiaire.

    Returns:
        Nombre total d'appels LLM (START + enfants à chaque niveau).
    """
    total = 1
    parents = 1
    for _round in range(1, max_depth + 1):
        total += parents * max_choices
        parents *= max_choices
    return total


def _parse_nodes_from_unity_json(json_content: str) -> List[Dict[str, Any]]:
    """Extrait la liste de nœuds depuis une réponse Unity JSON."""
    parsed = json.loads(json_content)
    if isinstance(parsed, list):
        return parsed
    if isinstance(parsed, dict):
        nodes = parsed.get("nodes")
        if isinstance(nodes, list):
            return nodes
        return [parsed]
    raise ValueError("Format Unity JSON invalide pour l'expansion d'arbre.")


def _find_start_node(nodes: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Retourne le nœud START ou le premier nœud disponible."""
    for node in nodes:
        if node.get("id") == "START":
            return node
    if nodes:
        return nodes[0]
    raise ValueError("Aucun nœud dans le dialogue généré.")


def _truncate_choices(node: Dict[str, Any], max_choices: int) -> None:
    """Tronque les choix du nœud au plafond demandé."""
    choices = node.get("choices")
    if not choices or max_choices <= 0:
        return
    if len(choices) > max_choices:
        node["choices"] = choices[:max_choices]


def _apply_connections(
    node_registry: Dict[str, Dict[str, Any]],
    parent_id: str,
    connections: List[Dict[str, Any]],
    new_nodes: List[Dict[str, Any]],
) -> List[str]:
    """Enregistre les nouveaux nœuds et les relie à la réponse dont ils sont la suite.

    Args:
        node_registry: Nœuds de l'arbre par id, complété sur place.
        parent_id: Nœud développé.
        connections: Connexions suggérées par la génération.
        new_nodes: Nœuds écrits sous le parent.

    Returns:
        Ids des nœuds à développer au niveau suivant : les suites de réponses sans test. Les
        issues d'un test sont reliées mais restent des feuilles, sinon chaque test quadruple
        l'arbre au-delà du nombre d'appels annoncé.
    """
    for node in new_nodes:
        node_registry[node["id"]] = node

    next_ids: List[str] = []
    for conn in connections:
        source_id = conn.get("from") or conn.get("from_node") or ""
        target_id = conn.get("to") or conn.get("to_node") or ""
        choice_index = conn.get("via_choice_index")
        connection_type = conn.get("connection_type", "choice")
        target_field = _OUTCOME_FIELDS.get(connection_type)
        tested_choice = split_test_node_id(source_id) if target_field else None
        if tested_choice:
            source_id, choice_index = tested_choice
        elif connection_type == "choice":
            target_field = "targetNode"
        if target_field is None or choice_index is None:
            continue
        source = node_registry.get(source_id, node_registry[parent_id])
        choices = source.get("choices") or []
        if 0 <= choice_index < len(choices):
            choices[choice_index][target_field] = target_id
            if target_field == "targetNode":
                next_ids.append(target_id)
    return next_ids


class DialogueTreeExpansionService:
    """Orchestre la génération récursive BFS d'un dialogue complet."""

    def __init__(
        self,
        graph_orchestrator: Optional[GraphNodeOrchestrator] = None,
    ) -> None:
        """Initialise le service avec un orchestrateur graphe injectable."""
        self._graph_orchestrator = graph_orchestrator or GraphNodeOrchestrator()

    async def expand(
        self,
        *,
        unity_orchestrator: UnityDialogueOrchestrator,
        llm_client: ILLMClient,
        user_instructions: str,
        context_selections: ContextSelection,
        max_depth: int,
        max_choices: int,
        npc_speaker_id: Optional[str] = None,
        player_character_id: Optional[str] = None,
        llm_model_identifier: str,
        title: str = "Dialogue auto",
        progress_callback: Optional[ProgressCallback] = None,
        max_concurrency: int = 5,
        scene_type: Optional[str] = None,
        include_narrative_guides: bool = True,
        organization_mode: str = "narrative",
        max_context_tokens: Optional[int] = None,
        choices_mode: Optional[ChoicesMode] = None,
        allow_partial: bool = False,
        system_prompt_override: Optional[str] = None,
        game_rules: Optional[str] = None,
        max_completion_tokens: Optional[int] = None,
        reasoning_effort: Optional[str] = None,
        max_llm_calls: Optional[int] = None,
    ) -> TreeExpansionResult:
        """Génère un dialogue complet par expansion BFS.

        Args:
            unity_orchestrator: Orchestrateur pour le nœud START.
            llm_client: Client LLM pour les expansions graphe.
            user_instructions: Consignes utilisateur pour la scène.
            context_selections: Sélection GDD.
            max_depth: Rounds de choix PJ après le START.
            max_choices: Choix PJ par nœud intermédiaire (branching BFS).
            npc_speaker_id: PNJ interlocuteur (optionnel).
            llm_model_identifier: Modèle LLM pour le START.
            title: Titre du dialogue.
            progress_callback: ``(level, current, total, node_count)``.
            max_concurrency: Parallélisme max par niveau BFS.
            choices_mode: Mode capped/free (aligné UI ; défaut capped si plafond).
            allow_partial: Si False, échec immédiat ; si True, statut partial.
            system_prompt_override: Prompt système des Réglages (vide = celui du serveur).
            game_rules: Règles du jeu des Réglages, pour le START comme pour les suites.
            max_completion_tokens: Longueur maximale du START (les suites : client du router).
            reasoning_effort: Niveau de raisonnement du START (les suites : client du router).
            max_llm_calls: Appels au modèle au plus ; un parent qui le ferait dépasser n'est pas
                développé et le statut devient ``partial`` (``None`` : sans plafond).

        Returns:
            Résultat avec document Unity et métriques.

        Raises:
            TreeExpansionError: Échec parent en mode fail-fast.
        """
        from constants import Defaults

        effective_choices_mode = infer_choices_mode(choices_mode, max_choices)

        context_builder = unity_orchestrator.dialogue_service.context_builder
        character_catalog = context_builder.get_characters_names()
        placed_selections = place_scene_selections(context_selections.model_dump(), context_builder)
        dramatis = resolve_scene_dramatis(
            player_character_id=player_character_id,
            npc_speaker_id=npc_speaker_id,
            context_selections=placed_selections,
            character_catalog=character_catalog,
        )
        enriched_context = enrich_context_selections_for_scene(
            type(context_selections).model_validate(placed_selections),
            dramatis,
            character_catalog=character_catalog,
            random_excerpt_count=1,
            context_builder=context_builder,
        )
        # Défaut connu : la fabrique relit ce dictionnaire de service comme une sélection et n'y
        # trouve aucune fiche. Laissé tel quel sans recherche (« rien ne change », story 15.4).
        context_dict = (
            enriched_context.to_service_dict()
            if enriched_context.gdd_search is None
            else enriched_context.model_dump()
        )

        effective_max_context = (
            max_context_tokens if max_context_tokens is not None else Defaults.CONTEXT_TOKENS
        )

        start_request = GenerateUnityDialogueRequest(
            user_instructions=user_instructions.strip(),
            context_selections=enriched_context,
            max_choices=max_choices,
            choices_mode=effective_choices_mode,
            npc_speaker_id=dramatis.npc_speaker_id,
            player_character_id=dramatis.player_character_id,
            llm_model_identifier=llm_model_identifier,
            scene_type=scene_type,
            include_narrative_guides=include_narrative_guides,
            organization_mode=organization_mode,
            max_context_tokens=effective_max_context,
            system_prompt_override=(
                system_prompt_override if system_prompt_override and system_prompt_override.strip() else None
            ),
            reasoning_effort=reasoning_effort,
            game_rules=game_rules,
            max_completion_tokens=max_completion_tokens,
        )
        with capture_llm_calls() as start_calls:
            start_response = await unity_orchestrator.generate(start_request)
        start_nodes = _parse_nodes_from_unity_json(start_response.json_content)
        start_node = _find_start_node(start_nodes)
        link_nodes_to_calls([start_node.get("id")], start_calls)
        _truncate_choices(start_node, max_choices)
        validate_enriched_node(
            start_node,
            max_choices=max_choices,
            choices_mode="capped",
        )

        node_registry: Dict[str, Dict[str, Any]] = {start_node["id"]: start_node}
        llm_calls = 1
        failed_parents: List[str] = []
        failed_parent_details: List[TreeExpansionParentFailure] = []
        frontier = [start_node["id"]]
        levels_expanded = 0
        ceiling_reached = False

        semaphore = asyncio.Semaphore(max(1, max_concurrency))

        for round_num in range(1, max_depth + 1):
            child_max_choices = 0 if round_num == max_depth else max_choices
            parents_to_expand = [
                node_registry[pid]
                for pid in frontier
                if count_parent_open_slots(node_registry[pid])
            ]
            if not parents_to_expand:
                logger.info("Round %s : aucun parent à expandre, arrêt anticipé.", round_num)
                break

            levels_expanded = round_num
            next_frontier: List[str] = []
            total_parents = len(parents_to_expand)

            async def expand_one_parent(parent: Dict[str, Any], index: int) -> None:
                nonlocal llm_calls, ceiling_reached
                parent_id = parent["id"]
                parent_calls = count_parent_open_slots(parent)
                if max_llm_calls is not None and llm_calls + parent_calls > max_llm_calls:
                    ceiling_reached = True
                    return
                llm_calls += parent_calls
                async with semaphore:
                    try:
                        result = await self._graph_orchestrator.generate(
                            llm_client=llm_client,
                            parent_node_id=parent_id,
                            parent_node_content=parent,
                            user_instructions=user_instructions.strip(),
                            context_selections=context_dict,
                            max_choices=child_max_choices,
                            generate_all_choices=True,
                            dialogue_nodes=list(node_registry.values()),
                            player_character_id=dramatis.player_character_id,
                            npc_speaker_id=dramatis.npc_speaker_id,
                            max_depth=max_depth,
                            choices_mode=effective_choices_mode,
                            system_prompt_override=system_prompt_override,
                            game_rules=game_rules,
                        )
                    except Exception as exc:
                        failure = TreeExpansionParentFailure(
                            parent_id=parent_id,
                            round_num=round_num,
                            error=describe_generation_error(exc)[0],
                        )
                        logger.error(
                            "Échec expansion parent %s (round %s): %s",
                            parent_id,
                            round_num,
                            exc,
                            exc_info=True,
                        )
                        if not allow_partial:
                            raise TreeExpansionError(
                                f"Expansion interrompue sur parent '{parent_id}': {failure.error}",
                                failure=failure,
                            ) from exc
                        failed_parents.append(parent_id)
                        failed_parent_details.append(failure)
                        return

                if result.failed_choices_count:
                    failure = TreeExpansionParentFailure(
                        parent_id=parent_id, round_num=round_num, error=" ".join(result.warnings)
                    )
                    if not allow_partial:
                        raise TreeExpansionError(
                            f"Expansion interrompue sur parent '{parent_id}': {failure.error}",
                            failure=failure,
                        )
                    failed_parents.append(parent_id)
                    failed_parent_details.append(failure)

                for generated in result.nodes:
                    if child_max_choices > 0:
                        _truncate_choices(generated, max_choices)
                        validate_enriched_node(
                            generated,
                            max_choices=max_choices,
                            choices_mode="capped",
                        )
                    else:
                        validate_enriched_node(
                            generated,
                            max_choices=0,
                            choices_mode="capped",
                        )

                next_ids = _apply_connections(
                    node_registry,
                    parent_id,
                    result.suggested_connections,
                    result.nodes,
                )
                if child_max_choices > 0:
                    next_frontier.extend(next_ids)

                if progress_callback:
                    progress_callback(round_num, index + 1, total_parents, len(node_registry))

            await asyncio.gather(
                *[
                    expand_one_parent(parent, idx)
                    for idx, parent in enumerate(parents_to_expand)
                ]
            )
            frontier = next_frontier

        if ceiling_reached:
            logger.warning(
                "Expansion arrêtée à %s appels au modèle (plafond %s).", llm_calls, max_llm_calls
            )

        dialogue_title = start_response.title or title
        document: Dict[str, Any] = ensure_document_choice_ids(
            {
                "schemaVersion": "1.2.0",
                "nodes": list(node_registry.values()),
            }
        )
        expansion_status: ExpansionStatus = (
            "partial" if failed_parent_details or ceiling_reached else "complete"
        )
        return TreeExpansionResult(
            document=document,
            node_count=len(node_registry),
            llm_calls=llm_calls,
            levels_expanded=levels_expanded,
            failed_parents=failed_parents,
            failed_parent_details=failed_parent_details,
            expansion_status=expansion_status,
            title=dialogue_title,
        )
