"""Expansion BFS d'un dialogue Unity complet (START + N rounds de choix PJ)."""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from functools import partial
from typing import Any, Awaitable, Callable, Dict, List, Optional

from models.context_selection import ContextSelection
from services.opening_request import GenerateUnityDialogueRequest
from core.context.context_builder import ContextBuilder
from core.llm.llm_client import ILLMClient
from services.document_choice_id_service import ensure_document_choice_ids
from services.generation_stream import describe_generation_error
from services.graph_choice_slots import (
    TEST_OUTCOMES,
    count_parent_open_slots,
    split_test_node_id,
)
from services.graph_node_orchestrator import GenerationResult, GraphNodeOrchestrator
from services.prompt_settings import PromptSettings
from services.scene_dramatis import (
    enrich_context_selections_for_scene,
    place_scene_selections,
    resolve_scene_dramatis,
)
from services.sibling_tasks import sibling_tasks
from services.unity_document_format import UNITY_SCHEMA_VERSION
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


class TreeExpansionError(ValueError):
    """Réplique en échec qui arrête tout l'arbre ; le message en nomme la cause, pour l'auteur."""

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


@dataclass
class _GrowingTree:
    """Arbre en cours d'écriture : ses répliques, les appels payés, les réponses en échec."""

    write_children: Callable[..., Awaitable[GenerationResult]]
    allow_partial: bool
    max_llm_calls: Optional[int]
    progress_callback: Optional[ProgressCallback]
    nodes: Dict[str, Dict[str, Any]]
    llm_calls: int = 1
    ceiling_reached: bool = False
    failures: List[TreeExpansionParentFailure] = field(default_factory=list)

    async def grow_level(
        self, parents: List[Dict[str, Any]], *, round_num: int, max_choices: int, max_concurrency: int
    ) -> List[str]:
        """Développe toutes les répliques d'un niveau ; rend les ids du suivant."""
        next_ids: List[str] = []
        # File partagée plutôt qu'un sémaphore : la place d'un parent en échec n'est reprise par personne.
        waiting = enumerate(parents, start=1)

        async def grow_waiting_parents() -> None:
            for rank, parent in waiting:
                children = await self._grow_parent(parent, round_num, max_choices)
                if children is None:
                    continue
                next_ids.extend(children)
                if self.progress_callback:
                    self.progress_callback(round_num, rank, len(parents), len(self.nodes))

        async with sibling_tasks() as level:
            for _ in range(min(max(1, max_concurrency), len(parents))):
                level.create_task(grow_waiting_parents())
        return next_ids

    async def _grow_parent(
        self, parent: Dict[str, Any], round_num: int, max_choices: int
    ) -> Optional[List[str]]:
        """Écrit la suite de chaque réponse d'une réplique.

        Returns:
            Ids des nœuds à développer au niveau suivant, ou ``None`` si la réplique est restée
            telle quelle, en échec ou au-delà du plafond d'appels.

        Raises:
            TreeExpansionError: La génération a échoué sans ``allow_partial``.
        """
        parent_id = parent["id"]
        parent_calls = count_parent_open_slots(parent)
        if self.max_llm_calls is not None and self.llm_calls + parent_calls > self.max_llm_calls:
            self.ceiling_reached = True
            return None
        self.llm_calls += parent_calls
        try:
            result = await self.write_children(
                parent_node_id=parent_id,
                parent_node_content=parent,
                max_choices=max_choices,
                dialogue_nodes=list(self.nodes.values()),
            )
        except Exception as exc:
            failure = TreeExpansionParentFailure(
                parent_id=parent_id, round_num=round_num, error=describe_generation_error(exc)[0]
            )
            logger.error(
                "Échec expansion parent %s (round %s): %s", parent_id, round_num, exc, exc_info=True
            )
            if not self.allow_partial:
                title = str(parent.get("title") or "").strip()
                place = f"à la réplique « {title} »" if title else "à une réplique sans titre"
                raise TreeExpansionError(
                    f"Arbre arrêté {place} : {failure.error}",
                    failure=failure,
                ) from exc
            self.failures.append(failure)
            return None

        if result.failed_choices_count:
            self.failures.append(
                TreeExpansionParentFailure(
                    parent_id=parent_id, round_num=round_num, error=" ".join(result.warnings)
                )
            )
        for generated in result.nodes:
            _truncate_choices(generated, max_choices)
            validate_enriched_node(generated, max_choices=max_choices, choices_mode="capped")
        return _apply_connections(self.nodes, parent_id, result.suggested_connections, result.nodes)


class DialogueTreeExpansionService:
    """Orchestre la génération récursive BFS d'un dialogue complet."""

    def __init__(
        self,
        graph_orchestrator: GraphNodeOrchestrator,
        context_builder: ContextBuilder,
    ) -> None:
        """Injecte l'orchestrateur des répliques (START et suites) et le contexte GDD."""
        self._graph_orchestrator = graph_orchestrator
        self._context_builder = context_builder

    async def expand(
        self,
        *,
        llm_client: ILLMClient,
        user_instructions: str,
        context_selections: ContextSelection,
        max_depth: int,
        max_choices: int,
        npc_speaker_id: Optional[str] = None,
        player_character_id: Optional[str] = None,
        llm_model_identifier: str,
        progress_callback: Optional[ProgressCallback] = None,
        max_concurrency: int = 5,
        scene_type: Optional[str] = None,
        prompt_settings: Optional[PromptSettings] = None,
        max_context_tokens: Optional[int] = None,
        choices_mode: Optional[ChoicesMode] = None,
        allow_partial: bool = False,
        system_prompt_override: Optional[str] = None,
        game_rules: Optional[str] = None,
        max_llm_calls: Optional[int] = None,
    ) -> TreeExpansionResult:
        """Génère un dialogue complet par expansion BFS.

        Args:
            llm_client: Client LLM de tout l'arbre, déjà réglé (longueur, raisonnement).
            user_instructions: Consignes utilisateur pour la scène.
            context_selections: Sélection GDD.
            max_depth: Rounds de choix PJ après le START.
            max_choices: Choix PJ par nœud intermédiaire (branching BFS).
            npc_speaker_id: PNJ interlocuteur (optionnel).
            llm_model_identifier: Modèle du client, cité par le prompt du START.
            progress_callback: ``(level, current, total, node_count)``.
            max_concurrency: Parallélisme max par niveau BFS.
            choices_mode: Mode capped/free (aligné UI ; défaut capped si plafond).
            allow_partial: Si False, la première réponse en échec arrête l'arbre et ses appels en
                cours ; si True, statut partial.
            system_prompt_override: Prompt système des Réglages (vide = celui du serveur).
            game_rules: Règles du jeu des Réglages, pour le START comme pour les suites.
            prompt_settings: Champs, organisation, vocabulaire et guides, pour tout l'arbre.
            max_llm_calls: Appels au modèle au plus ; un parent qui le ferait dépasser n'est pas
                développé et le statut devient ``partial`` (``None`` : sans plafond).

        Returns:
            Résultat avec document Unity et métriques.

        Raises:
            TreeExpansionError: Une réponse a échoué sans ``allow_partial``.
        """
        from constants import Defaults

        settings = prompt_settings or PromptSettings()
        effective_choices_mode = infer_choices_mode(choices_mode, max_choices)

        context_builder = self._context_builder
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
            context_builder=context_builder,
        )
        # La fabrique du graphe relit une ``ContextSelection`` : le dictionnaire de service
        # (``to_service_dict``) y perdrait toutes les fiches.
        context_dict = enriched_context.model_dump()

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
            max_context_tokens=effective_max_context,
            system_prompt_override=(
                system_prompt_override if system_prompt_override and system_prompt_override.strip() else None
            ),
            game_rules=game_rules,
            **settings.model_dump(),
        )
        start = await self._graph_orchestrator.generate_opening(start_request, llm_client)
        start_node = start.nodes[0]
        _truncate_choices(start_node, max_choices)
        validate_enriched_node(
            start_node,
            max_choices=max_choices,
            choices_mode="capped",
        )

        tree = _GrowingTree(
            write_children=partial(
                self._graph_orchestrator.generate,
                llm_client=llm_client,
                user_instructions=user_instructions.strip(),
                context_selections=context_dict,
                generate_all_choices=True,
                player_character_id=dramatis.player_character_id,
                npc_speaker_id=dramatis.npc_speaker_id,
                max_depth=max_depth,
                choices_mode=effective_choices_mode,
                system_prompt_override=system_prompt_override,
                game_rules=game_rules,
                prompt_settings=settings,
                max_context_tokens=effective_max_context,
                allow_partial=allow_partial,
            ),
            allow_partial=allow_partial,
            max_llm_calls=max_llm_calls,
            progress_callback=progress_callback,
            nodes={start_node["id"]: start_node},
        )
        frontier = [start_node["id"]]
        levels_expanded = 0

        for round_num in range(1, max_depth + 1):
            parents = [
                tree.nodes[node_id] for node_id in frontier if count_parent_open_slots(tree.nodes[node_id])
            ]
            if not parents:
                logger.info("Round %s : aucun parent à expandre, arrêt anticipé.", round_num)
                break
            levels_expanded = round_num
            frontier = await tree.grow_level(
                parents,
                round_num=round_num,
                max_choices=0 if round_num == max_depth else max_choices,
                max_concurrency=max_concurrency,
            )

        if tree.ceiling_reached:
            logger.warning(
                "Expansion arrêtée à %s appels au modèle (plafond %s).", tree.llm_calls, max_llm_calls
            )
        document: Dict[str, Any] = ensure_document_choice_ids(
            {"schemaVersion": UNITY_SCHEMA_VERSION, "nodes": list(tree.nodes.values())}
        )
        return TreeExpansionResult(
            document=document,
            node_count=len(tree.nodes),
            llm_calls=tree.llm_calls,
            levels_expanded=levels_expanded,
            failed_parents=[failure.parent_id for failure in tree.failures],
            failed_parent_details=tree.failures,
            expansion_status="partial" if tree.failures or tree.ceiling_reached else "complete",
        )
