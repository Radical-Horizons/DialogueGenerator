"""Router pour le vocabulaire Alteir : synchronisation Notion et comptes de termes."""
import logging
from typing import Annotated
from fastapi import APIRouter, Depends, status

from api.authz import require_admin_user
from api.routers.auth import get_current_user
from datetime import datetime, timezone

from api.dependencies import (
    get_narrative_guides_service,
    get_vocabulary_service,
    get_notion_import_service,
    get_request_id
)
from api.exceptions import InternalServerException
from core.errors import public_error_message
from api.schemas.vocabulary import (
    VocabularySyncResponse,
    VocabularyStatsResponse,
)
from services.narrative_guides_service import NarrativeGuidesService
from services.vocabulary_service import VocabularyService
from services.notion_import_service import NotionImportService
from services.notion_cache import get_notion_cache

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/vocabulary",
    tags=["vocabulary"],
    dependencies=[Depends(get_current_user)],
)


@router.post(
    "/sync",
    response_model=VocabularySyncResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_admin_user)],
)
async def sync_vocabulary(
    notion_service: Annotated[NotionImportService, Depends(get_notion_import_service)],
    request_id: Annotated[str, Depends(get_request_id)]
) -> VocabularySyncResponse:
    """Synchronise le vocabulaire depuis Notion.
    
    Args:
        notion_service: Service d'import Notion injecté.
        request_id: ID de la requête.
    
    Returns:
        Réponse de synchronisation.
    """
    try:
        logger.info(f"Démarrage de la synchronisation du vocabulaire depuis Notion (request_id: {request_id})")
        
        # Synchroniser depuis Notion
        terms = await notion_service.sync_vocabulary()
        
        # Sauvegarder dans le cache
        last_sync = datetime.now(timezone.utc).isoformat()
        cache = get_notion_cache()
        cache.set("vocabulary", {"terms": terms, "synced_at": last_sync})
        
        logger.info(
            f"Synchronisation terminée: {len(terms)} termes "
            f"(request_id: {request_id})"
        )
        
        return VocabularySyncResponse(
            success=True,
            terms_count=len(terms),
            last_sync=last_sync,
            error=None
        )
        
    except ValueError as e:
        # Erreur de configuration (pas de clé API)
        logger.warning(f"Configuration Notion manquante (request_id: {request_id}): {e}")
        return VocabularySyncResponse(
            success=False,
            terms_count=0,
            last_sync=None,
            error="Token Notion absent du serveur (NOTION_API_KEY). Prévenir l'administrateur."
        )
    except Exception as e:
        logger.exception(f"Erreur lors de la synchronisation du vocabulaire (request_id: {request_id}): {e}")
        return VocabularySyncResponse(
            success=False,
            terms_count=0,
            last_sync=None,
            error=public_error_message(e)
        )


@router.get(
    "/stats",
    response_model=VocabularyStatsResponse,
    status_code=status.HTTP_200_OK
)
def get_vocabulary_stats(
    vocabulary_service: Annotated[VocabularyService, Depends(get_vocabulary_service)],
    guides_service: Annotated[NarrativeGuidesService, Depends(get_narrative_guides_service)],
    notion_service: Annotated[NotionImportService, Depends(get_notion_import_service)],
    request_id: Annotated[str, Depends(get_request_id)]
) -> VocabularyStatsResponse:
    """Compte les termes du vocabulaire et date sa synchronisation et celle des guides.
    
    Args:
        vocabulary_service: Service de vocabulaire injecté.
        guides_service: Service des guides injecté.
        notion_service: Service d'import Notion injecté.
        request_id: ID de la requête.
    
    Returns:
        Nombre de termes, au total et par niveau, dates de synchronisation et présence du token.
    """
    try:
        all_terms = vocabulary_service.load_vocabulary()
        stats = vocabulary_service.get_statistics(all_terms)
        
        logger.info(f"Statistiques vocabulaire récupérées (request_id: {request_id})")
        
        return VocabularyStatsResponse(
            total=stats.get("total", 0),
            by_popularité=stats.get("by_popularité", {}),
            last_sync=vocabulary_service.last_sync(),
            guides_last_sync=guides_service.last_sync(),
            token_configured=notion_service.token_configured,
        )
    except Exception as e:
        logger.exception(f"Erreur lors de la récupération des statistiques (request_id: {request_id}): {e}")
        raise InternalServerException(
            message="Erreur lors de la récupération des statistiques du vocabulaire",
            details={"error": str(e)},
            request_id=request_id
        )

