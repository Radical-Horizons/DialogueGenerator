"""Router API — conversion d'un dialogue Unity en graphe ReactFlow."""

from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, status

from api.dependencies import get_request_id
from api.exceptions import InternalServerException, ValidationException
from api.schemas.graph import (
    GraphMetadata,
    LoadGraphRequest,
    LoadGraphResponse,
)
from services.graph_conversion_service import GraphConversionService

logger = logging.getLogger(__name__)


router = APIRouter()


@router.post(
    "/load",
    response_model=LoadGraphResponse,
    status_code=status.HTTP_200_OK,
)
def load_graph(
    request_data: LoadGraphRequest,
    request_id: Annotated[str, Depends(get_request_id)] = None,
) -> LoadGraphResponse:
    """Charge un dialogue Unity JSON et le convertit en format graphe (nodes/edges).

    Args:
        request_data: Contenu JSON Unity.
        request_id: ID de la requête.

    Returns:
        Nœuds et edges ReactFlow avec métadonnées.

    Raises:
        ValidationException: Si le JSON est invalide.
        InternalServerException: Si la conversion échoue.
    """
    try:
        nodes, edges = GraphConversionService.unity_json_to_graph(request_data.json_content)

        metadata = GraphMetadata(
            title="Dialogue Unity",
            node_count=len(nodes),
            edge_count=len(edges),
        )

        logger.info(
            "Graphe chargé: %s nœuds, %s edges (request_id: %s)",
            metadata.node_count,
            metadata.edge_count,
            request_id,
        )

        return LoadGraphResponse(
            nodes=nodes,
            edges=edges,
            metadata=metadata,
        )

    except ValueError as e:
        logger.warning("Validation error lors du chargement (request_id: %s): %s", request_id, e)
        raise ValidationException(
            message=str(e),
            request_id=request_id,
        )
    except Exception as e:
        logger.exception("Erreur lors du chargement du graphe (request_id: %s)", request_id)
        raise InternalServerException(
            message="Erreur lors du chargement du graphe",
            details={"error": str(e)},
            request_id=request_id,
        )
