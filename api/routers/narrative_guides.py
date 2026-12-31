"""Router des guides narratifs : synchronisation depuis Notion et parties envoyées au modèle."""
import logging
from typing import Annotated
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, status

from api.authz import require_admin_user
from api.routers.auth import get_current_user

from api.dependencies import (
    get_narrative_guides_service,
    get_notion_import_service,
    get_request_id
)
from core.errors import public_error_message
from api.schemas.vocabulary import (
    NarrativeGuidesStatusResponse,
    NarrativeGuidesSyncResponse,
    NarrativeGuideStatus,
)
from services.narrative_guides_service import NarrativeGuidesService
from services.notion_import_service import NotionImportService
from services.notion_cache import get_notion_cache

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/narrative-guides",
    tags=["narrative-guides"],
    dependencies=[Depends(get_current_user)],
)


@router.get("/status", response_model=NarrativeGuidesStatusResponse, status_code=status.HTTP_200_OK)
def get_narrative_guides_status(
    guides_service: Annotated[NarrativeGuidesService, Depends(get_narrative_guides_service)],
) -> NarrativeGuidesStatusResponse:
    """Par guide, les titres envoyés au modèle et ceux que la page Notion n'a plus.

    Args:
        guides_service: Service des guides injecté.

    Returns:
        L'état de chaque guide.
    """
    return NarrativeGuidesStatusResponse(
        guides=[NarrativeGuideStatus(**vars(guide)) for guide in guides_service.coverage()]
    )


@router.post(
    "/sync",
    response_model=NarrativeGuidesSyncResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(require_admin_user)],
)
async def sync_narrative_guides(
    notion_service: Annotated[NotionImportService, Depends(get_notion_import_service)],
    request_id: Annotated[str, Depends(get_request_id)]
) -> NarrativeGuidesSyncResponse:
    """Synchronise les guides narratifs depuis Notion.
    
    Args:
        notion_service: Service d'import Notion injecté.
        request_id: ID de la requête.
    
    Returns:
        Réponse de synchronisation.
    """
    try:
        logger.info(f"Démarrage de la synchronisation des guides depuis Notion (request_id: {request_id})")
        
        dialogue_guide_id = NotionImportService.get_dialogue_guide_page_id()
        narrative_guide_id = NotionImportService.get_narrative_guide_page_id()
        
        dialogue_content = await notion_service.sync_guide(dialogue_guide_id)
        narrative_content = await notion_service.sync_guide(narrative_guide_id)
        
        last_sync = datetime.now(timezone.utc).isoformat()
        cache = get_notion_cache()
        unread = []
        for key, label, content in (
            ("dialogue_guide", "Guide des dialogues", dialogue_content),
            ("narrative_guide", "Guide de narration", narrative_content),
        ):
            if content:
                cache.set(key, {"content": content, "synced_at": last_sync})
            else:
                unread.append(label)
        
        logger.info(
            f"Synchronisation terminée: dialogue ({len(dialogue_content) if dialogue_content else 0} chars), "
            f"narration ({len(narrative_content) if narrative_content else 0} chars) "
            f"(request_id: {request_id})"
        )
        
        return NarrativeGuidesSyncResponse(
            success=not unread,
            dialogue_guide_length=len(dialogue_content) if dialogue_content else 0,
            narrative_guide_length=len(narrative_content) if narrative_content else 0,
            last_sync=None if unread else last_sync,
            error=f"Page Notion illisible ou vide : {', '.join(unread)}." if unread else None
        )
        
    except ValueError as e:
        # Erreur de configuration (pas de clé API)
        logger.warning(f"Configuration Notion manquante (request_id: {request_id}): {e}")
        return NarrativeGuidesSyncResponse(
            success=False,
            dialogue_guide_length=0,
            narrative_guide_length=0,
            last_sync=None,
            error="Token Notion absent du serveur (NOTION_API_KEY). Prévenir l'administrateur."
        )
    except Exception as e:
        logger.exception(f"Erreur lors de la synchronisation des guides (request_id: {request_id}): {e}")
        return NarrativeGuidesSyncResponse(
            success=False,
            dialogue_guide_length=0,
            narrative_guide_length=0,
            last_sync=None,
            error=public_error_message(e)
        )

