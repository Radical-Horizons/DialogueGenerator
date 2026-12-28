"""Router pour la bibliothèque de dialogues Unity JSON."""
import logging
from typing import Annotated, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status

from api.routers.auth import get_current_user
from api.schemas.dialogue import (
    SampleSceneListing,
    UnityDialogueListResponse,
    UnityDialogueMetadata,
    UnitySchemaReferenceResponse,
    UnitySchemaSectionSummary,
)
from api.exceptions import InternalServerException
from services.configuration_service import ConfigurationService
from services.document_persistence_service import DocumentPersistenceService
from services.dialogue_index_service import DialogueIndexService
from services.dialogue_listing_service import DialogueListingService
from services.sample_scene_summary import sample_scene_summary
from services.unity_persisted_document_io import resolve_unity_dir
from api.utils.pagination import PaginationParams, paginate_list
from services.unity_schema_validator import SCHEMA_SOURCE, load_unity_schema
from api.dependencies import (
    get_config_service,
    get_dialogue_index_service,
    get_dialogue_listing_service,
    get_document_persistence_service,
    get_request_id,
)

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(get_current_user)])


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
        ScenesFolderUnavailableError: Dossier des scènes inaccessible.
        InternalServerException: Si la lecture du dossier échoue.
    """
    unity_dir = resolve_unity_dir(config_service, request_id)
    try:
        unity_dir.mkdir(parents=True, exist_ok=True)
        dialogues = listing_service.list_visible(unity_dir, current_user)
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
            sample=SampleSceneListing.model_validate(sample_scene_summary(), from_attributes=True),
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
