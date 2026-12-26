"""Budget de l'ouverture d'une scène, sur le prompt qu'elle enverra."""

from __future__ import annotations

import asyncio

from api.routers.graph_router_helpers import raise_if_over_budget
from api.schemas.dialogue import GenerateUnityDialogueRequest
from services.cost_governance_service import CostGovernanceService
from services.llm_pricing_service import LLMPricingService
from services.token_estimation_service import TokenEstimationService, capped_completion_tokens
from services.unity_dialogue_orchestrator import UnityDialogueOrchestrator


async def raise_if_opening_over_budget(
    request_data: GenerateUnityDialogueRequest,
    *,
    orchestrator: UnityDialogueOrchestrator,
    token_service: TokenEstimationService,
    pricing_service: LLMPricingService,
    cost_service: CostGovernanceService,
    request_id: str,
) -> None:
    """Refuse, avant tout job et tout appel, une ouverture qui dépasse le budget mensuel.

    Raises:
        APIException: 429 ``QUOTA_EXCEEDED``.
    """

    def check() -> None:
        model_id = request_data.llm_model_identifier
        prompt_tokens, completion_tokens = token_service.estimate_tokens(
            orchestrator.full_prompt(request_data), model_id
        )
        estimated_cost = pricing_service.calculate_cost(
            model_name=model_id,
            prompt_tokens=prompt_tokens,
            completion_tokens=capped_completion_tokens(
                completion_tokens, request_data.max_completion_tokens
            ),
        )
        raise_if_over_budget(cost_service, estimated_cost, request_id)

    await asyncio.to_thread(check)
