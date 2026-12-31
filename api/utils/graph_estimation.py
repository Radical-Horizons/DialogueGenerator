"""Estimation d'une génération du graphe : prompt réellement envoyé, tokens, budget.

Une seule construction pour ``estimate-cost``, ``prompt-preview``, l'ouverture, le lot de scène,
l'expansion et le contrôle de budget : le montant refusé est celui que l'auteur a vu.
"""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass
from typing import Any, Iterable, List, Optional, Union

from api.routers.graph_router_helpers import raise_if_over_budget, resolve_and_enrich_graph_context
from services.opening_request import GenerateUnityDialogueRequest
from api.schemas.graph import EstimateCostRequest
from constants import Defaults, ModelNames, PlayableCharacters
from core.context.context_builder import ContextBuilder
from core.prompt.prompt_engine import BuiltPrompt, require_system_prompt
from services.configuration_service import ConfigurationService
from services.cost_governance_service import CostGovernanceService
from services.generation_intention import resolve_intent_notes
from services.graph_choice_slots import count_generation_calls
from services.graph_prompt_body import next_prompt
from services.graph_prompt_context import (
    GraphPromptContext,
    GraphPromptContextFactory,
    MemoizedPromptContextFactory,
)
from services.llm_pricing_service import LLMPricingService
from services.prompt_settings import PromptSettings
from services.scene_dramatis import SceneDramatis, resolve_scene_dramatis
from services.token_estimation_service import TokenEstimationService, expected_completion_tokens
from services.unity_node_validation_service import ChoicesMode


@dataclass(frozen=True)
class GraphEstimatePrompt:
    """Prompt d'une suite du graphe, tel que l'estimation et l'aperçu le construisent."""

    full_prompt: str
    body: str
    built: Optional[BuiltPrompt] = None
    dramatis: Optional[SceneDramatis] = None
    enriched_selections: Optional[dict] = None
    path_steps: tuple = ()
    prompt_context: Optional[GraphPromptContext] = None
    instructions: str = ""
    """Consigne de l'auteur avec la progression et les contraintes ajoutées."""


def build_graph_prompt_for_estimate(
    parent_node_content: dict,
    user_instructions: str,
    context_selections: dict,
    *,
    parent_node_id: Optional[str] = None,
    dialogue_nodes: Optional[list] = None,
    player_choice_label: str = PlayableCharacters.DEFAULT_PLAYER,
    prompt_context_factory: Optional[
        Union[GraphPromptContextFactory, MemoizedPromptContextFactory]
    ] = None,
    context_builder: Optional[ContextBuilder] = None,
    npc_speaker_id: Optional[str] = None,
    narrative_tags: Optional[list[str]] = None,
    author_profile: Optional[str] = None,
    model_id: Optional[str] = None,
    max_choices: Optional[int] = None,
    max_context_tokens: Optional[int] = None,
    system_prompt_override: Optional[str] = None,
    game_rules: Optional[str] = None,
    prompt_settings: Optional[PromptSettings] = None,
    choices_mode: Optional[ChoicesMode] = None,
    max_depth: Optional[int] = None,
    target_choice_index: Optional[int] = None,
    generate_all_choices: bool = False,
    target_outcome: Optional[str] = None,
) -> GraphEstimatePrompt:
    """Construit le prompt d'une suite sans appel LLM (estimation, budget, aperçu).

    Avec ``prompt_context_factory``, c'est le prompt réellement envoyé par ``generate-node`` :
    fiches GDD, catalogues, et le corps écrit par ``services/graph_prompt_body.py``, comme lui
    (premier appel d'un lot ou d'un test). ``max_depth`` : arbre planifié. Sans elle, repli sur
    l'historique précédé des seuls noms sélectionnés (sous-estimation).
    ``max_context_tokens`` absent = budget AUTO (plafond serveur).
    ``system_prompt_override`` et ``game_rules`` : ceux des Réglages, comme ``generate-node``
    (une surcharge vide vaut le prompt système du serveur).
    """
    prompt = next_prompt(
        parent_node_id=parent_node_id,
        parent_node_content=parent_node_content,
        user_instructions=user_instructions,
        dialogue_nodes=dialogue_nodes,
        player_choice_label=player_choice_label,
        max_choices=max_choices,
        choices_mode=choices_mode,
        max_depth=max_depth,
        target_choice_index=target_choice_index,
        generate_all_choices=generate_all_choices,
        target_outcome=target_outcome,
    )
    if prompt_context_factory is not None:
        dramatis, enriched = resolve_and_enrich_graph_context(
            context_selections or {},
            player_character_id=player_choice_label,
            npc_speaker_id=npc_speaker_id,
            context_builder=context_builder,
        )
        prompt_context = prompt_context_factory.build(
            enriched,
            npc_speaker_id=dramatis.npc_speaker_id,
            player_character_id=dramatis.player_character_id,
            scene_instruction=prompt.raw_instructions,
            narrative_tags=narrative_tags,
            author_profile=author_profile,
            game_rules=game_rules,
            prompt_settings=prompt_settings,
            llm_model_identifier=model_id,
            max_context_tokens=max_context_tokens or Defaults.CONTEXT_TOKENS,
        )
        system_prompt = (
            system_prompt_override
            if system_prompt_override and system_prompt_override.strip()
            else prompt_context_factory.default_system_prompt()
        )
        built = prompt_context.render_built(prompt.body, prompt.max_choices)
        return GraphEstimatePrompt(
            full_prompt=f"{system_prompt}\n\n{built.raw_prompt}",
            body=prompt.body,
            built=built,
            dramatis=dramatis,
            enriched_selections=enriched,
            path_steps=prompt.path_steps,
            prompt_context=prompt_context,
            instructions=prompt.instructions,
        )

    context_blob = json.dumps(context_selections, ensure_ascii=False) if context_selections else ""
    return GraphEstimatePrompt(
        full_prompt=f"{context_blob}\n\n{prompt.body}" if context_blob else prompt.body,
        body=prompt.body,
        path_steps=prompt.path_steps,
        instructions=prompt.instructions,
    )


#: Réplique parente d'un arbre pas encore écrit.
REPRESENTATIVE_PARENT = {"speaker": "PNJ", "line": "Ligne représentative pour estimation."}


def representative_prompt_for_estimate(
    parent_node_content: dict,
    user_instructions: str,
    context_selections: dict,
    **kwargs: Any,
) -> str:
    """Texte du prompt de :func:`build_graph_prompt_for_estimate` (expansion, estimation)."""
    return build_graph_prompt_for_estimate(
        parent_node_content, user_instructions, context_selections, **kwargs
    ).full_prompt


def resolve_model_and_provider(llm_model_identifier: Optional[str]) -> tuple[str, str]:
    """(modèle, fournisseur) d'une demande ; sans modèle, celui que ``generate-node`` appelle."""
    model_id = (llm_model_identifier or "").strip() or ModelNames.STANDARD
    provider = "mistral" if "mistral" in model_id.lower() else "openai"
    return (model_id, provider)


def count_request_calls(request_data: EstimateCostRequest) -> int:
    """Appels LLM de la demande (un par nœud écrit)."""
    return count_generation_calls(
        parent_node_id=request_data.parent_node_id,
        parent_node_content=request_data.parent_node_content,
        target_choice_index=request_data.target_choice_index,
        generate_all_choices=request_data.generate_all_choices,
        dialogue_nodes=request_data.dialogue_nodes,
        target_outcome=request_data.target_outcome,
    )


def build_request_prompt(
    request_data: EstimateCostRequest,
    model_id: str,
    *,
    prompt_context_factory: Union[GraphPromptContextFactory, MemoizedPromptContextFactory],
    context_builder: ContextBuilder,
) -> GraphEstimatePrompt:
    """Prompt du premier nœud de cette requête, sans appel LLM (bloquant).

    Seule construction partagée par ``estimate-cost``, le contrôle de budget et
    ``prompt-preview`` : l'aperçu montre le prompt que la génération enverrait.
    """
    dramatis = resolve_scene_dramatis(
        player_character_id=request_data.player_character_id,
        npc_speaker_id=request_data.npc_speaker_id,
        context_selections=request_data.context_selections,
    )
    return build_graph_prompt_for_estimate(
        request_data.parent_node_content,
        request_data.user_instructions,
        request_data.context_selections,
        parent_node_id=request_data.parent_node_id,
        dialogue_nodes=request_data.dialogue_nodes,
        player_choice_label=dramatis.player_character_id,
        prompt_context_factory=prompt_context_factory,
        context_builder=context_builder,
        npc_speaker_id=dramatis.npc_speaker_id,
        narrative_tags=request_data.narrative_tags,
        author_profile=request_data.author_profile,
        model_id=model_id,
        max_choices=request_data.max_choices,
        max_context_tokens=request_data.max_context_tokens,
        system_prompt_override=request_data.system_prompt_override,
        game_rules=request_data.game_rules,
        prompt_settings=request_data.prompt_settings(),
        choices_mode=request_data.choices_mode,
        target_choice_index=request_data.target_choice_index,
        generate_all_choices=request_data.generate_all_choices,
        target_outcome=request_data.target_outcome,
    )


def request_tokens(
    prompt: GraphEstimatePrompt,
    request_data: EstimateCostRequest,
    model_id: str,
    *,
    config_service: ConfigurationService,
    token_service: TokenEstimationService,
) -> tuple[int, int]:
    """Tokens (prompt, réponse) d'un nœud de cette requête, raisonnement et note d'intention compris."""
    prompt_tokens, written_tokens = token_service.estimate_tokens(prompt.full_prompt, model_id)
    return prompt_tokens, expected_completion_tokens(
        written_tokens,
        model_id,
        reasoning_effort=request_data.reasoning_effort,
        max_completion_tokens=request_data.max_completion_tokens,
        intent_notes=resolve_intent_notes(request_data.intent_notes, config_service),
    )


def estimate_tokens_per_node(
    request_data: EstimateCostRequest,
    model_id: str,
    *,
    config_service: ConfigurationService,
    token_service: TokenEstimationService,
    prompt_context_factory: Union[GraphPromptContextFactory, MemoizedPromptContextFactory],
    context_builder: ContextBuilder,
) -> tuple[int, int]:
    """Tokens (prompt, réponse) d'un nœud de cette requête, sans appel LLM (bloquant).

    Même calcul que ``estimate-cost``, montré à l'auteur : contrôle de budget et lot de scène.
    """
    prompt = build_request_prompt(
        request_data,
        model_id,
        prompt_context_factory=prompt_context_factory,
        context_builder=context_builder,
    )
    return request_tokens(
        prompt, request_data, model_id, config_service=config_service, token_service=token_service
    )


def estimate_requests_tokens(
    requests: Iterable[EstimateCostRequest],
    model_id: str,
    *,
    config_service: ConfigurationService,
    token_service: TokenEstimationService,
    prompt_context_factory: GraphPromptContextFactory,
    context_builder: ContextBuilder,
) -> tuple[int, int, int]:
    """Total (prompt, réponse, appels) des demandes, une par parent.

    Chaque nœud écrit est un appel LLM qui renvoie le prompt complet (bloquant).
    """
    factory = MemoizedPromptContextFactory(prompt_context_factory)
    prompt_total = completion_total = call_total = 0
    for request_data in requests:
        calls = count_request_calls(request_data)
        if not calls:
            continue
        prompt_tokens, completion_tokens = estimate_tokens_per_node(
            request_data,
            model_id,
            config_service=config_service,
            token_service=token_service,
            prompt_context_factory=factory,
            context_builder=context_builder,
        )
        prompt_total += prompt_tokens * calls
        completion_total += completion_tokens * calls
        call_total += calls
    return prompt_total, completion_total, call_total


async def raise_if_requests_over_budget(
    requests: List[EstimateCostRequest],
    model_id: Optional[str],
    *,
    config_service: ConfigurationService,
    token_service: TokenEstimationService,
    prompt_context_factory: GraphPromptContextFactory,
    context_builder: ContextBuilder,
    pricing_service: LLMPricingService,
    cost_service: CostGovernanceService,
    request_id: str,
) -> None:
    """Vérifie le budget sur la demande réelle (post-parsing du body), avant tout appel LLM.

    Le montant opposé au budget est celui qu'``estimate-cost`` montre à l'auteur :
    nœuds à écrire × (prompt complet + réponse). Il fait autorité sur le pré-check
    forfaitaire du middleware (``CostGovernanceMiddleware``), qui ne lit pas le body.
    """
    called_model, _provider = resolve_model_and_provider(model_id)
    prompt_tokens, completion_tokens, call_count = await asyncio.to_thread(
        estimate_requests_tokens,
        requests,
        called_model,
        config_service=config_service,
        token_service=token_service,
        prompt_context_factory=prompt_context_factory,
        context_builder=context_builder,
    )
    if not call_count:
        return
    estimated_cost = pricing_service.calculate_cost(
        model_name=called_model,
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
    )
    raise_if_over_budget(
        cost_service,
        estimated_cost,
        request_id,
        parent_count=len(requests),
        slot_count=call_count,
    )


def opening_system_prompt(override: Optional[str], config_service: ConfigurationService) -> str:
    """Prompt système d'une première réplique : celui des Réglages, sinon celui du client.

    Raises:
        SystemPromptMissingError: Aucun des deux ; à appeler avant tout job et tout appel.
    """
    return require_system_prompt(override or config_service.get_llm_config().get("system_prompt_template"))


def estimate_opening_tokens(
    request_data: GenerateUnityDialogueRequest,
    *,
    config_service: ConfigurationService,
    token_service: TokenEstimationService,
    prompt_context_factory: GraphPromptContextFactory,
) -> tuple[int, int]:
    """Tokens (prompt, réponse) de la première réplique d'une scène, sans appel LLM (bloquant).

    Même calcul pour le coût annoncé à l'auteur et pour le contrôle de budget.
    """
    model_id = request_data.llm_model_identifier
    system_prompt = opening_system_prompt(request_data.system_prompt_override, config_service)
    prompt = prompt_context_factory.build_opening(request_data).raw_prompt
    prompt_tokens, written_tokens = token_service.estimate_tokens(f"{system_prompt}\n\n{prompt}", model_id)
    return prompt_tokens, expected_completion_tokens(
        written_tokens,
        model_id,
        reasoning_effort=request_data.reasoning_effort,
        max_completion_tokens=request_data.max_completion_tokens,
    )


async def raise_if_opening_over_budget(
    request_data: GenerateUnityDialogueRequest,
    *,
    config_service: ConfigurationService,
    token_service: TokenEstimationService,
    prompt_context_factory: GraphPromptContextFactory,
    pricing_service: LLMPricingService,
    cost_service: CostGovernanceService,
    request_id: str,
) -> None:
    """Refuse, avant tout job et tout appel, une ouverture qui dépasse le budget mensuel.

    Le montant opposé au budget est celui qu'``opening/estimate-cost`` montre à l'auteur.

    Raises:
        APIException: 429 ``QUOTA_EXCEEDED``.
    """

    def check() -> None:
        prompt_tokens, completion_tokens = estimate_opening_tokens(
            request_data,
            config_service=config_service,
            token_service=token_service,
            prompt_context_factory=prompt_context_factory,
        )
        estimated_cost = pricing_service.calculate_cost(
            model_name=request_data.llm_model_identifier,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
        )
        raise_if_over_budget(cost_service, estimated_cost, request_id)

    await asyncio.to_thread(check)
