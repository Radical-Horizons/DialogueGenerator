"""Contrat de la sélection automatique du contexte (la route arrive avec la story 15.3)."""
from __future__ import annotations

from typing import Any, Dict

import pytest
from pydantic import ValidationError

from api.schemas.context import SelectContextRequest, SelectContextResponse
from models.llm_usage import NOT_NODE_GENERATION_ENDPOINTS, SELECT_CONTEXT_ENDPOINT


def test_request_defaults() -> None:
    """Une consigne suffit."""
    request = SelectContextRequest(user_instructions="Une scène au port")

    assert (request.expansion_radius, request.max_tokens_target, request.seed) == (1, 15000, None)
    assert request.hints == {} and request.hints_mode == {} and request.exclude == []


@pytest.mark.parametrize(
    "fields",
    [
        {"user_instructions": "   "},
        {"expansion_radius": 3},
        {"hints_mode": {"Brume": "résumé"}},
        {"hints": {"characters": ["Uresaïr"]}, "exclude": ["  URESAIR "]},
        {"hints": {"locations": ["L’Antre"]}, "exclude": ["L'Antre"]},
    ],
    ids=["consigne-vide", "rayon", "mode", "hint-exclu", "apostrophe"],
)
def test_invalid_requests_are_refused(fields: Dict[str, Any]) -> None:
    """Consigne vide, bornes, mode inconnu, fiche imposée et exclue."""
    with pytest.raises(ValidationError):
        SelectContextRequest(**{"user_instructions": "Une scène", **fields})


def test_response_carries_the_documented_element_shape() -> None:
    """Forme d'un élément de l'ADR-005 : type → nom → mode, filtres, justification."""
    response = SelectContextResponse.model_validate({
        "selected_elements": {"characters": {"Uresaïr": {
            "id": "x", "mode": "excerpt",
            "section_filters": {"include": ["sections.biographie"], "exclude": [], "reason": "Son passé"},
            "justification": {"reason": "mentioned_explicitly", "proof": "p"},
        }}},
        "context": {"sections": []},
        "trace": {"max_tokens_target": 15000},
    })

    filters = response.selected_elements["characters"]["Uresaïr"].section_filters
    assert filters.include == ["sections.biographie"] and filters.passages == {}
    assert response.trace.fallback_reason is None


def test_selection_usage_is_not_a_node_generation() -> None:
    """L'étiquette d'usage ne compte jamais comme l'écriture d'un nœud."""
    assert SELECT_CONTEXT_ENDPOINT == "context/select-context"
    assert SELECT_CONTEXT_ENDPOINT in NOT_NODE_GENERATION_ENDPOINTS
