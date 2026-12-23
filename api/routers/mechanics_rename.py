"""Router — renommer un trait, une compétence ou un flag (story 20.19 lot B, R21).

``POST /api/v1/mechanics/rename/preview`` : cible canonique et occurrences par document, sans
rien écrire. ``POST /api/v1/mechanics/rename`` : écrit chaque document **modifiable** de l'aperçu,
à la révision lue par l'aperçu (``conflict`` sinon). Le document ouvert (``exclude_document_id``)
n'est jamais écrit ici : le front le renomme dans son store, en une étape d'undo. Aucun appel LLM.
Invité : 403. Cible hors catalogue, valeur vide ou déjà égale à la cible : 422.
"""

from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from typing import Annotated, List

from fastapi import APIRouter, Depends, status

from api.dependencies import (
    get_config_service,
    get_document_persistence_service,
    get_request_id,
    get_skill_catalog_service,
    get_trait_catalog_service,
    require_non_guest,
)
from api.exceptions import ValidationException
from api.routers.auth import get_current_user
from api.routers.mechanics_flags import get_flag_catalog_service
from api.schemas.mechanics_rename import (
    MechanicOccurrenceSchema,
    MechanicRenameApplyRequest,
    MechanicRenameApplyResponse,
    MechanicRenameDocumentPreview,
    MechanicRenameDocumentResult,
    MechanicRenamePreviewResponse,
    MechanicRenameRequest,
)
from services.configuration_service import ConfigurationService
from services.document_id_validation import validate_document_id
from services.document_persistence_service import DocumentPersistenceService
from services.flag_catalog_service import FlagCatalogService
from services.mechanics_rename import (
    CatalogName,
    MechanicKind,
    MechanicRenameSourceError,
    MechanicsRenameService,
    MechanicTargetNotInCatalogError,
    flag_catalog_names,
    skill_catalog_names,
    trait_catalog_names,
)
from services.skill_catalog_service import SkillCatalogService
from services.trait_catalog_service import TraitCatalogService

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/v1/mechanics/rename",
    tags=["Mechanics - Rename"],
    dependencies=[Depends(get_current_user)],
)


def _non_guest(current_user: Annotated[dict[str, object], Depends(get_current_user)]) -> dict[str, object]:
    """Refuse l'invité (403) : renommer écrit des documents."""
    return require_non_guest(current_user)


def _catalog(
    kind: MechanicKind,
    traits: TraitCatalogService,
    skills: SkillCatalogService,
    flags: FlagCatalogService,
) -> List[CatalogName]:
    """Noms du catalogue du type (lecture des CSV : à appeler hors de la boucle)."""
    if kind == "trait":
        return trait_catalog_names(traits.load_traits())
    if kind == "skill":
        return skill_catalog_names(skills.load_skill_entries())
    return flag_catalog_names(flags.load_definitions())


def _safe_id(document_id: str | None, request_id: str) -> str | None:
    """Identifiant validé (``None`` s'il est absent ou vide), sinon 422."""
    if document_id is None:
        return None
    try:
        return validate_document_id(document_id) or None
    except ValueError as exc:
        raise ValidationException(
            message="Identifiant de document invalide",
            details={"document_id": document_id},
            request_id=request_id,
        ) from exc


def _service(
    config_service: ConfigurationService,
    persistence_service: DocumentPersistenceService,
    request_id: str,
) -> MechanicsRenameService:
    """Service de renommage sur le dossier des dialogues Unity, sinon 422 (chemin absent)."""
    unity_path = config_service.get_unity_dialogues_path()
    if not unity_path:
        raise ValidationException(
            message="Le chemin Unity dialogues n'est pas configuré.",
            details={"field": "unity_dialogues_path"},
            request_id=request_id,
        )
    journal_path = config_service.get_unity_journal_path()
    return MechanicsRenameService(
        persistence_service,
        Path(unity_path),
        Path(journal_path) if isinstance(journal_path, (str, Path)) else None,
    )


def _target(
    body: MechanicRenameRequest,
    catalog: List[CatalogName],
    request_id: str,
) -> str:
    """Cible canonique, ou 422 avec la raison (et la suggestion du catalogue)."""
    try:
        return MechanicsRenameService.validate(body.source, body.to, catalog)
    except MechanicTargetNotInCatalogError as exc:
        raise ValidationException(
            message=f"« {exc.target} » n'est pas au catalogue : renommage refusé.",
            details={"to": exc.target, "suggestion": exc.suggestion},
            request_id=request_id,
            code="MECHANIC_TARGET_NOT_IN_CATALOG",
        ) from exc
    except MechanicRenameSourceError as exc:
        raise ValidationException(
            message=str(exc),
            details={"from": body.source},
            request_id=request_id,
            code="MECHANIC_RENAME_SOURCE_INVALID",
        ) from exc


@router.post(
    "/preview",
    response_model=MechanicRenamePreviewResponse,
    status_code=status.HTTP_200_OK,
)
async def preview_mechanic_rename(
    body: MechanicRenameRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[DocumentPersistenceService, Depends(get_document_persistence_service)],
    traits: Annotated[TraitCatalogService, Depends(get_trait_catalog_service)],
    skills: Annotated[SkillCatalogService, Depends(get_skill_catalog_service)],
    flags: Annotated[FlagCatalogService, Depends(get_flag_catalog_service)],
    current_user: Annotated[dict[str, object], Depends(_non_guest)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> MechanicRenamePreviewResponse:
    """Occurrences de la mécanique dans les documents listables de la portée ; aucune écriture."""
    catalog = await asyncio.to_thread(_catalog, body.kind, traits, skills, flags)
    target = _target(body, catalog, request_id)
    service = _service(config_service, persistence_service, request_id)
    documents = await asyncio.to_thread(
        service.preview,
        body.kind,
        body.source,
        target,
        body.scope,
        _safe_id(body.document_id, request_id),
        _safe_id(body.exclude_document_id, request_id),
        current_user,
    )
    previews = [
        MechanicRenameDocumentPreview(
            document_id=document.document_id,
            title=document.title,
            count=len(document.occurrences),
            revision=document.revision,
            writable=document.writable,
            occurrences=[MechanicOccurrenceSchema(**item.to_dict()) for item in document.occurrences],
        )
        for document in documents
    ]
    return MechanicRenamePreviewResponse(
        kind=body.kind,
        source=body.source,
        target=target,
        documents=previews,
        total=sum(preview.count for preview in previews),
    )


@router.post(
    "",
    response_model=MechanicRenameApplyResponse,
    status_code=status.HTTP_200_OK,
)
async def apply_mechanic_rename(
    body: MechanicRenameApplyRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[DocumentPersistenceService, Depends(get_document_persistence_service)],
    traits: Annotated[TraitCatalogService, Depends(get_trait_catalog_service)],
    skills: Annotated[SkillCatalogService, Depends(get_skill_catalog_service)],
    flags: Annotated[FlagCatalogService, Depends(get_flag_catalog_service)],
    current_user: Annotated[dict[str, object], Depends(_non_guest)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> MechanicRenameApplyResponse:
    """Écrit le renommage dans chaque document modifiable de l'aperçu, à sa révision."""
    catalog = await asyncio.to_thread(_catalog, body.kind, traits, skills, flags)
    target = _target(body, catalog, request_id)
    service = _service(config_service, persistence_service, request_id)
    revisions: dict[str, int] = {}
    for document_id, revision in body.revisions.items():
        safe = _safe_id(document_id, request_id)
        if safe:
            revisions[safe] = revision
    rows = await asyncio.to_thread(
        service.apply,
        body.kind,
        body.source,
        target,
        revisions,
        _safe_id(body.exclude_document_id, request_id),
        current_user,
    )
    results = [
        MechanicRenameDocumentResult(
            document_id=document_id,
            title=title,
            status=status_name,
            count=count,
            revision=revision,
        )
        for document_id, title, status_name, count, revision in rows
    ]
    renamed = [result for result in results if result.status == "renamed"]
    logger.info(
        "Renommage %s « %s » → « %s » : %d document(s) (request_id: %s)",
        body.kind,
        body.source,
        target,
        len(renamed),
        request_id,
    )
    return MechanicRenameApplyResponse(
        kind=body.kind,
        source=body.source,
        target=target,
        results=results,
        renamed_count=sum(result.count for result in renamed),
        renamed_documents=len(renamed),
    )
