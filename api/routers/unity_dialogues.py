"""Router pour la bibliothèque de dialogues Unity JSON."""
import json
import logging
from pathlib import Path
from typing import Annotated, Any, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status

from api.routers.auth import get_current_user
from api.schemas.dialogue import (
    UnityDialogueListResponse,
    UnityDialogueMetadata,
    UnityDialogueReadResponse,
    UnitySchemaReferenceResponse,
    UnitySchemaSectionSummary,
)
from api.exceptions import NotFoundException, ValidationException, InternalServerException
from core.errors import AuthorFacingError
from services.unity_dialogue_search_fields import extract_document_title
from services.configuration_service import ConfigurationService
from services.dialogue_access import DialogueAccessDeniedError
from services.document_persistence_service import DocumentPersistenceService
from services.scene_files import DialogueNotFoundError
from services.dialogue_index_service import DialogueIndexService
from services.dialogue_listing_service import DialogueListingService
from services.unity_persisted_document_io import resolve_unity_dir
from api.utils.pagination import PaginationParams, paginate_list
from services.unity_schema_validator import SCHEMA_SOURCE, load_unity_schema
from api.dependencies import (
    is_guest,
    get_config_service,
    get_dialogue_index_service,
    get_dialogue_listing_service,
    get_document_persistence_service,
    get_request_id,
)

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(get_current_user)])


def _capabilities_payload(capabilities: object) -> dict[str, bool]:
    """Convertit les capacités métier en payload Pydantic."""
    return {
        "can_read": bool(getattr(capabilities, "can_read")),
        "can_edit": bool(getattr(capabilities, "can_edit")),
        "can_delete": bool(getattr(capabilities, "can_delete")),
        "is_owner": bool(getattr(capabilities, "is_owner")),
    }


@router.get(
    "",
    response_model=UnityDialogueListResponse,
    status_code=status.HTTP_200_OK
)
def list_unity_dialogues(
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    listing_service: Annotated[DialogueListingService, Depends(get_dialogue_listing_service)],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
    page: Annotated[
        Optional[int],
        Query(ge=1, description="Numéro de page (1-indexé). Omettre = liste complète."),
    ] = None,
    page_size: Annotated[
        Optional[int],
        Query(
            ge=1,
            description=(
                "Taille de page (défaut 50). Plafonnée au maximum serveur "
                "(PAGINATION_MAX_PAGE_SIZE, 100 par défaut) au-delà."
            ),
        ),
    ] = None,
) -> UnityDialogueListResponse:
    """Liste les dialogues Unity JSON visibles par l'utilisateur (FR80/FR82).

    Triée par date de modification décroissante, une fois les droits appliqués. Sans ``page``,
    la réponse contient la liste complète.

    Raises:
        ValidationException: Si le chemin Unity n'est pas configuré.
        InternalServerException: Si la lecture du dossier échoue.
    """
    unity_dir = resolve_unity_dir(config_service, request_id)
    try:
        unity_dir.mkdir(parents=True, exist_ok=True)
        dialogues = listing_service.list_visible(
            unity_dir, current_user, with_costs=not is_guest(current_user)
        )
        pagination = PaginationParams(page=page, page_size=page_size)
        response = UnityDialogueListResponse(
            dialogues=[
                UnityDialogueMetadata.model_validate(dialogue, from_attributes=True)
                for dialogue in paginate_list(dialogues, pagination)
            ],
            total=len(dialogues),
            page=pagination.page,
            page_size=pagination.page_size if pagination.is_enabled else None,
            total_pages=pagination.page_count(len(dialogues)),
        )
    except Exception as e:
        logger.exception("Erreur lors du listing des dialogues Unity (request_id: %s)", request_id)
        raise InternalServerException(
            message="Erreur lors de la récupération de la liste des dialogues Unity",
            details={"error": str(e)},
            request_id=request_id,
        ) from e
    logger.info(
        "Liste Unity dialogues: %d visible(s), %d retourné(s) (page=%s, request_id: %s)",
        response.total,
        len(response.dialogues),
        page,
        request_id,
    )
    return response


@router.get("/search")
def search_unity_dialogues(
    q: Annotated[str, Query(min_length=1, max_length=200)],
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    index_service: Annotated[DialogueIndexService, Depends(get_dialogue_index_service)],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> dict[str, object]:
    """Recherche FTS5 des dialogues visibles (Story 8.6 / FR85)."""
    unity_dir = resolve_unity_dir(config_service, request_id)
    try:
        result = index_service.search(q)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc
    visible = index_service.filter_accessible_hits(
        result.hits,
        current_user=current_user,
        unity_dir=unity_dir,
        can_list=persistence_service.access.can_list,
    )
    return {
        "query": result.query,
        "elapsed_ms": result.elapsed_ms,
        "document_ids": [hit.document_id for hit in visible],
        "total": len(visible),
    }


@router.get(
    "/schema",
    response_model=UnitySchemaReferenceResponse,
    status_code=status.HTTP_200_OK,
)
def get_unity_schema_reference() -> UnitySchemaReferenceResponse:
    """Retourne les métadonnées du schéma Unity de référence (Story 5.3 / FR51)."""
    schema = load_unity_schema()
    sections = [
        UnitySchemaSectionSummary(
            name="nodes",
            description="Liste des nœuds dialogue (id stable, line, speaker, choices…)",
            required_fields=["id"],
        ),
        UnitySchemaSectionSummary(
            name="choices",
            description="Choix joueur par nœud — choiceId, text, targetNode obligatoires (v1.1+)",
            required_fields=["choiceId", "text", "targetNode"],
        ),
        UnitySchemaSectionSummary(
            name="visibilityConditions",
            description="Conditions structurées d'affichage nœud/choix (Story 9.2)",
            required_fields=["combinator", "items"],
        ),
        UnitySchemaSectionSummary(
            name="dialogueFlags",
            description="Liaisons flags GDD — interdit RepPalier* (runtime FR94)",
            required_fields=["flagId", "type", "initialValue"],
        ),
    ]
    return UnitySchemaReferenceResponse(
        version=schema["version"],
        source_path=SCHEMA_SOURCE,
        required_root_fields=schema["required"],
        sections=sections,
    )


@router.get(
    "/{filename}",
    response_model=UnityDialogueReadResponse,
    status_code=status.HTTP_200_OK
)
def read_unity_dialogue(
    filename: str,
    request: Request,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)]
) -> UnityDialogueReadResponse:
    """Lit un fichier de dialogue Unity JSON.
    
    Args:
        filename: Nom du fichier (avec ou sans extension .json).
        request: La requête HTTP.
        config_service: Service de configuration injecté.
        request_id: ID de la requête.
        
    Returns:
        Contenu JSON du dialogue (string) + métadonnées.
        
    Raises:
        ValidationException: Si le chemin Unity n'est pas configuré ou si le nom de fichier est invalide.
        NotFoundException: Si le fichier n'existe pas.
        InternalServerException: Si la lecture échoue.
    """
    try:
        # Sécurité: s'assurer que le filename ne contient pas de chemin (path traversal)
        if ".." in filename or "/" in filename or "\\" in filename:
            raise ValidationException(
                message="Nom de fichier invalide (caractères interdits)",
                details={"filename": filename},
                request_id=request_id
            )
        
        unity_path = config_service.get_unity_dialogues_path()
        if not unity_path:
            raise ValidationException(
                message="Le chemin Unity dialogues n'est pas configuré. Configurez-le dans les paramètres.",
                details={"field": "unity_dialogues_path"},
                request_id=request_id
            )
        
        unity_dir = Path(unity_path)
        
        # Ajouter .json si pas présent
        if not filename.endswith('.json'):
            filename = filename + '.json'
        
        file_path = unity_dir / filename
        document_id = filename[:-5]
        
        # Lire le fichier
        try:
            persisted = persistence_service.read_document(
                unity_dir,
                document_id,
                current_user,
            )
            json_data: Any = persisted.document
            title = extract_document_title(json_data)
            json_content = json.dumps(json_data, ensure_ascii=False, indent=2)
            
            # Valider que c'est du JSON valide ; accepter liste ou document canonique (schemaVersion + nodes)
            try:
                if isinstance(json_data, dict) and "nodes" in json_data:
                    # Format document (Story 16.2) : renvoyer la liste des nœuds pour compatibilité loadGraph
                    json_data = json_data["nodes"]
                    json_content = json.dumps(json_data, ensure_ascii=False, indent=2)
                if not isinstance(json_data, list):
                    raise ValidationException(
                        message="Le fichier JSON Unity doit être un tableau de nœuds ou un document (schemaVersion, nodes)",
                        details={"filename": filename},
                        request_id=request_id
                    )
            except json.JSONDecodeError as e:
                raise ValidationException(
                    message=f"Le fichier JSON n'est pas valide: {str(e)}",
                    details={"filename": filename, "json_error": str(e)},
                    request_id=request_id
                )
            
            stat = file_path.stat()
            
            logger.info(f"Dialogue Unity lu: {filename} (request_id: {request_id})")
            
            return UnityDialogueReadResponse(
                filename=filename,
                json_content=json_content,
                title=title,
                size_bytes=stat.st_size,
                modified_time=datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
                capabilities=_capabilities_payload(persisted.capabilities),
            )
            
        except (DialogueAccessDeniedError, DialogueNotFoundError):
            raise
        except json.JSONDecodeError as e:
            raise ValidationException(
                message=f"Le fichier JSON n'est pas valide: {str(e)}",
                details={"filename": filename, "json_error": str(e)},
                request_id=request_id,
            ) from e
        except (IOError, OSError) as e:
            raise InternalServerException(
                message=f"Erreur lors de la lecture du fichier '{filename}'",
                details={"filename": filename, "error": str(e)},
                request_id=request_id
            )
        
    except DialogueAccessDeniedError:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "dialogue_access_denied", "filename": filename},
        )
    except DialogueNotFoundError:
        raise NotFoundException(
            resource_type="Scène",
            resource_id=filename,
            request_id=request_id,
        )
    except AuthorFacingError:
        raise
    except Exception as e:
        logger.exception(f"Erreur lors de la lecture du dialogue Unity {filename} (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la lecture du dialogue Unity",
            details={"error": str(e)},
            request_id=request_id
        )
