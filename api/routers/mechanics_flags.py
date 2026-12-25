"""Router de lecture du catalogue des flags in-game (mécaniques RPG)."""
import logging
from typing import Annotated, Optional
from fastapi import APIRouter, Depends, Query, status

from api.routers.auth import get_current_user
from api.schemas.flags import (
    FlagsCatalogResponse,
    FlagDefinition,
)
from api.exceptions import InternalServerException
from api.dependencies import get_request_id
from services.flag_catalog_service import FlagCatalogService

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/v1/mechanics/flags",
    tags=["Mechanics - Flags"],
    dependencies=[Depends(get_current_user)],
)


def get_flag_catalog_service() -> FlagCatalogService:
    """Retourne une instance du service de catalogue de flags.
    
    Returns:
        Instance de FlagCatalogService.
    """
    return FlagCatalogService()


@router.get(
    "",
    response_model=FlagsCatalogResponse,
    status_code=status.HTTP_200_OK
)
async def list_flags(
    q: Optional[str] = Query(None, description="Terme de recherche (id, label, description, tags)"),
    category: Optional[str] = Query(None, description="Filtrer par catégorie"),
    favorites_only: bool = Query(False, description="Ne retourner que les favoris"),
    semantic_type: Optional[str] = Query(
        None,
        description="Filtre type FR89 : bool | compteur | enum",
    ),
    scope: Optional[str] = Query(
        None,
        description="Filtre portée : conversationnel | mécanique",
    ),
    flag_service: Annotated[FlagCatalogService, Depends(get_flag_catalog_service)] = None,
    request_id: Annotated[str, Depends(get_request_id)] = None
) -> FlagsCatalogResponse:
    """Liste les définitions de flags disponibles avec filtres optionnels.
    
    Args:
        q: Terme de recherche textuelle.
        category: Filtrer par catégorie (ex: "Event", "Choice", "Stat").
        favorites_only: Ne retourner que les flags favoris.
        flag_service: Service de catalogue injecté.
        request_id: ID de la requête.
        
    Returns:
        Liste des définitions de flags correspondant aux critères.
    """
    try:
        flags = flag_service.search(
            query=q,
            category=category,
            favorites_only=favorites_only,
            semantic_type=semantic_type,
            scope=scope,
        )
        
        # Convertir en modèles Pydantic (inclure defaultValueParsed si présent)
        flag_definitions = []
        for flag in flags:
            flag_def = FlagDefinition(
                id=flag.get("id", ""),
                type=flag.get("type", "bool"),
                category=flag.get("category", ""),
                label=flag.get("label", ""),
                description=flag.get("description"),
                defaultValue=flag.get("defaultValue", ""),
                defaultValueParsed=flag.get("defaultValueParsed"),
                tags=flag.get("tags", []),
                isFavorite=flag.get("isFavorite", False),
                semanticType=flag.get("semanticType"),
                scope=flag.get("scope"),
                minValue=flag.get("minValue"),
                maxValue=flag.get("maxValue"),
                enumValues=list(flag.get("enumValues") or []),
            )
            flag_definitions.append(flag_def)
        
        return FlagsCatalogResponse(
            flags=flag_definitions,
            total=len(flag_definitions)
        )
        
    except Exception as e:
        logger.exception(f"Erreur lors de la récupération des flags (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la récupération des flags",
            details={"error": str(e)},
            request_id=request_id
        )
