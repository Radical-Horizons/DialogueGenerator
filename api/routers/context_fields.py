"""Champs des fiches du GDD proposés au contexte : relevé, suggestions, aperçu."""
import asyncio
import logging
from typing import Annotated, Any, Dict, Optional

from fastapi import APIRouter, Depends, Request, status

from api.dependencies import get_config_service, get_context_builder, get_request_id
from api.exceptions import InternalServerException
from api.routers.auth import get_current_user
from api.schemas.config import (
    ContextFieldsResponse,
    ContextFieldSuggestionsRequest,
    ContextFieldSuggestionsResponse,
    ContextPreviewRequest,
    ContextPreviewResponse,
    DefaultFieldConfigResponse,
    FieldInfo,
)
from core.context.context_builder import ContextBuilder
from services.configuration_service import ConfigurationService
from services.context_field_cache import get_context_field_cache
from services.context_field_defaults import default_field_paths
from services.context_field_detector import ContextFieldDetector
from services.field_suggestion_service import FieldSuggestionService

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(get_current_user)])


@router.post(
    "/context-fields/invalidate-cache",
    status_code=status.HTTP_200_OK
)
def invalidate_context_fields_cache(
    request: Request,
    request_id: Annotated[str, Depends(get_request_id)],
    element_type: Optional[str] = None
) -> Dict[str, str]:
    """Invalide le cache des champs de contexte.
    
    Args:
        request: La requête HTTP.
        request_id: ID de la requête.
        element_type: Type d'élément spécifique (optionnel). Si None, invalide tout le cache.
        
    Returns:
        Message de confirmation.
    """
    try:
        cache = get_context_field_cache()
        cache.invalidate(element_type)
        
        message = f"Cache invalidé pour '{element_type}'" if element_type else "Cache complètement invalidé"
        return {"message": message}
    except Exception as e:
        logger.exception(f"Erreur lors de l'invalidation du cache (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de l'invalidation du cache",
            details={"error": str(e)},
            request_id=request_id
        )


@router.get(
    "/context-fields/default",
    response_model=DefaultFieldConfigResponse,
    status_code=status.HTTP_200_OK
)
def get_default_field_config(
    request: Request,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    request_id: Annotated[str, Depends(get_request_id)]
) -> DefaultFieldConfigResponse:
    """Récupère la configuration par défaut des champs depuis context_config.json.
    
    Retourne un dictionnaire avec :
    - "essential_fields": champs essentiels (courts, toujours sélectionnés) par type d'élément
    - "default_fields": tous les champs par défaut (priorités 1, 2, 3) par type d'élément
    
    Args:
        request: La requête HTTP.
        config_service: Service de configuration injecté.
        request_id: ID de la requête.
        
    Returns:
        Dictionnaire avec essential_fields et default_fields.
    """
    try:
        default_fields, essential_fields = default_field_paths(config_service.get_context_config())
        return DefaultFieldConfigResponse(
            essential_fields=essential_fields,
            default_fields=default_fields,
        )
    except Exception as e:
        logger.exception(f"Erreur lors de la récupération de la config par défaut (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la récupération de la configuration par défaut",
            details={"error": str(e)},
            request_id=request_id
        )


def _configured_field_paths(
    detector: ContextFieldDetector, config_service: ConfigurationService, element_type: str
) -> tuple[set[str], set[str]]:
    """Champs essentiels et champs cités par ``context_config.json`` ; vides si elle est illisible."""
    try:
        default_config = config_service.get_context_config()
        essential = set(detector.identify_essential_fields(element_type, default_config))
        by_priority = default_config.get(element_type, {})
        configured = {
            field["path"]
            for fields in (by_priority.values() if isinstance(by_priority, dict) else ())
            if isinstance(fields, list)
            for field in fields
            if field.get("path")
        }
    except Exception as exc:
        logger.warning("Configuration des champs illisible pour '%s' : %s", element_type, exc, exc_info=True)
        return set(), set()
    return essential, configured


def _unique_fields_by_item(detector: ContextFieldDetector, element_type: str) -> Dict[str, Any]:
    """Champs portés par une seule fiche ; vides si leur détection échoue."""
    try:
        sample = detector.get_sample_data(element_type)
        found = detector.detect_unique_fields_by_item(element_type, sample) if sample else {}
    except Exception as exc:
        logger.warning("Champs uniques non détectés pour '%s' : %s", element_type, exc, exc_info=True)
        return {}
    return found if isinstance(found, dict) else {}


@router.get(
    "/context-fields/{element_type}",
    response_model=ContextFieldsResponse,
    status_code=status.HTTP_200_OK
)
def get_context_fields(
    element_type: str,
    request: Request,
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    request_id: Annotated[str, Depends(get_request_id)]
) -> ContextFieldsResponse:
    """Récupère les champs disponibles pour un type d'élément.
    
    Args:
        element_type: Type d'élément ("character", "location", "item", "species", "community")
        request: La requête HTTP.
        context_builder: ContextBuilder injecté.
        request_id: ID de la requête.
        
    Returns:
        Champs disponibles avec leurs métadonnées.
    """
    try:
        cache = get_context_field_cache()
        detector = ContextFieldDetector(context_builder)
        fields = cache.get(element_type)
        if fields is None:
            fields = detector.detect_available_fields(element_type)
            cache.set(element_type, fields)

        # Relus à chaque appel : la configuration change sans que les champs du GDD bougent.
        essential_paths, config_paths = _configured_field_paths(detector, config_service, element_type)
        return ContextFieldsResponse(
            element_type=element_type,
            fields={
                path: FieldInfo(
                    path=field.path,
                    label=field.label,
                    type=field.type,
                    depth=field.depth,
                    frequency=field.frequency,
                    suggested=field.suggested,
                    category=field.category,
                    importance=detector.classify_field_importance(field.frequency),
                    is_metadata=field.is_metadata,
                    is_essential=field.is_essential or path in essential_paths,
                    is_unique=field.is_unique,
                    is_in_config=path in config_paths,
                    is_valid=True,
                )
                for path, field in fields.items()
            },
            total=len(fields),
            unique_fields_by_item=_unique_fields_by_item(detector, element_type),
        )
    except Exception as e:
        logger.exception(f"Erreur lors de la détection des champs pour '{element_type}' (request_id: {request_id})")
        raise InternalServerException(
            message=f"Erreur lors de la détection des champs pour '{element_type}'",
            details={"error": str(e), "element_type": element_type},
            request_id=request_id
        )


@router.post(
    "/context-fields/suggestions",
    response_model=ContextFieldSuggestionsResponse,
    status_code=status.HTTP_200_OK
)
def get_field_suggestions(
    request_data: ContextFieldSuggestionsRequest,
    request: Request,
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    request_id: Annotated[str, Depends(get_request_id)]
) -> ContextFieldSuggestionsResponse:
    """Retourne des suggestions de champs selon le contexte de génération.
    
    Args:
        request_data: Données de la requête (type d'élément et contexte).
        request: La requête HTTP.
        context_builder: ContextBuilder injecté.
        request_id: ID de la requête.
        
    Returns:
        Liste des champs suggérés.
    """
    try:
        # Détecter les champs disponibles
        detector = ContextFieldDetector(context_builder)
        available_fields_dict = detector.detect_available_fields(request_data.element_type)
        available_fields = list(available_fields_dict.keys())
        
        # Obtenir les suggestions
        suggestion_service = FieldSuggestionService()
        suggested_fields = suggestion_service.get_field_suggestions(
            element_type=request_data.element_type,
            context=request_data.context,
            available_fields=available_fields
        )
        
        return ContextFieldSuggestionsResponse(
            element_type=request_data.element_type,
            context=request_data.context,
            suggested_fields=suggested_fields
        )
    except Exception as e:
        logger.exception(f"Erreur lors de la récupération des suggestions (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la récupération des suggestions de champs",
            details={"error": str(e)},
            request_id=request_id
        )


@router.post(
    "/context-fields/preview",
    response_model=ContextPreviewResponse,
    status_code=status.HTTP_200_OK
)
async def preview_context(
    request_data: ContextPreviewRequest,
    request: Request,
    context_builder: Annotated[ContextBuilder, Depends(get_context_builder)],
    request_id: Annotated[str, Depends(get_request_id)]
) -> ContextPreviewResponse:
    """Prévisualise le contexte avec une configuration personnalisée.
    
    Args:
        request_data: Configuration personnalisée des champs.
        request: La requête HTTP.
        context_builder: ContextBuilder injecté.
        request_id: ID de la requête.
        
    Returns:
        Prévisualisation du contexte formaté.
    """
    def _run() -> ContextPreviewResponse:
        """Corps synchrone déporté sur un thread (ContextBuilder est bloquant)."""
        structured_context = context_builder.build_context_json(
            selected_elements=request_data.selected_elements,
            scene_instruction=request_data.scene_instruction or "",
            field_configs=request_data.field_configs,
            organization_mode=request_data.organization_mode or "default",
            max_tokens=request_data.max_tokens,
            include_dialogue_type=True,
        )
        # Sérialiser en texte pour compatibilité
        preview_text = context_builder.serialize_context_to_text(structured_context)

        # Compter les tokens
        tokens = context_builder.count_tokens(preview_text)

        # Convertir structured_context en dict pour la réponse
        structured_prompt_dict = None
        if structured_context:
            try:
                structured_prompt_dict = structured_context.model_dump()
            except Exception as e:
                logger.warning(f"Erreur lors de la conversion du structured_context en dict: {e}")

        return ContextPreviewResponse(
            preview=preview_text or "",
            tokens=tokens,
            structured_prompt=structured_prompt_dict
        )

    try:
        return await asyncio.to_thread(_run)
    except Exception as e:
        logger.exception(f"Erreur lors de la prévisualisation du contexte (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la prévisualisation du contexte",
            details={"error": str(e)},
            request_id=request_id
        )
