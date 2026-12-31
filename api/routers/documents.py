"""Router pour les documents canoniques (GET/PUT par id avec revision).

Story 16.2 : endpoints GET/PUT /documents/{id} ; document = blob persisté ;
revision dans .meta ; pas de reconstruction à partir de nodes/edges.

Note production : le body des PUT (document, layout) n'est pas borné par défaut.
En déploiement, imposer une limite (ex. middleware ou reverse proxy) pour éviter
un DoS par envoi de très gros JSON (layout = objet libre, non validé en taille).
"""
from copy import deepcopy
from dataclasses import dataclass
import json
import logging
from pathlib import Path
from typing import Annotated, Any, NoReturn

from fastapi import APIRouter, Depends, Header, HTTPException, status
from fastapi.responses import JSONResponse

from api.dependencies import (
    get_choice_effect_validation_service,
    get_config_service,
    get_dialogue_flags_service,
    get_document_persistence_service,
    get_request_id,
    get_visibility_condition_validation_service,
)
from api.authz import require_non_guest_user
from api.routers.auth import get_current_user
from api.exceptions import APIException, NotFoundException, ValidationException, InternalServerException
from api.schemas.documents import (
    DocumentGetResponse,
    EDIT_JOURNAL_MAX_BYTES,
    EditJournalGetResponse,
    LayoutGetResponse,
    PatchSceneVersionRequest,
    PutDocumentRequest,
    PutDocumentResponse,
    PutEditJournalRequest,
    PutEditJournalResponse,
    PutLayoutRequest,
    PutLayoutResponse,
    CopySceneResponse,
    SceneVersionItem,
    SceneVersionListResponse,
    SceneVersionResponse,
    SceneVersionStamp,
)
from api.schemas.dialogue_access import DialogueCapabilitiesResponse
from api.utils.document_paths import (
    resolve_document_base,
    resolve_journal_dir,
    resolve_layout_base,
)
from core.errors import AuthorFacingError
from services.configuration_service import ConfigurationService
from services.unity_export_normalizer import normalize_unity_export_document
from services.unity_export_validation_service import validate_unity_export_document
from services.dialogue_flags_service import DialogueFlagsService
from services.choice_effect_validation import ChoiceEffectValidationService
from services.visibility_condition_validation import VisibilityConditionValidationService
from services.game_systems_social_diagnostics import validate_document_social_systems
from services.dialogue_access import SAMPLE_SCENE_READ_ONLY, DialogueAccessDeniedError
from services.document_persistence_service import DocumentPersistenceService
from services.flag_catalog_index import CatalogRefusalError
from services.flag_catalog_service import FlagCatalogUnreadableError
from services.sample_scene import is_sample_scene
from services.scene_files import (
    SCENE_KEY,
    DialogueNotFoundError,
    DialogueRevisionConflictError,
    LayoutNotSavedError,
    scene_exists,
)
from services.unity_document_format import to_canonical_document
from services.unity_export_rendering import export_refused_message
from services.unity_persisted_document_io import DAMAGED_SCENE_MESSAGE
from services.scene_version_service import (
    SceneVersion,
    SceneVersionNotFoundError,
    SceneVersionUnreadableError,
)

logger = logging.getLogger(__name__)

#: Corps que l'interface n'envoie jamais : un onglet ouvert sur une version ancienne, ou un bug.
INCOMPLETE_SCENE_MESSAGE = (
    "Enregistrement refusé : la scène envoyée est incomplète. Recharger la page."
)

router = APIRouter(dependencies=[Depends(get_current_user)])

def _capabilities_response(
    capabilities: Any,
) -> DialogueCapabilitiesResponse:
    """Sérialise les capacités calculées par le service métier."""
    return DialogueCapabilitiesResponse(
        can_read=capabilities.can_read,
        can_edit=capabilities.can_edit,
        can_delete=capabilities.can_delete,
        is_owner=capabilities.is_owner,
    )


def _with_scene(document: dict, scene: dict | None) -> dict:
    """Remet la fiche de scène dans le document renvoyé au client (contrat HTTP)."""
    return document if scene is None else {**document, SCENE_KEY: scene}


def _raise_access_denied(document_id: str) -> NoReturn:
    """Traduit un refus métier en réponse HTTP 403 stable."""
    detail = {"code": "dialogue_access_denied", "document_id": document_id}
    if is_sample_scene(document_id):
        detail["message"] = SAMPLE_SCENE_READ_ONLY
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)


@dataclass(frozen=True)
class _CatalogIssue:
    """Un champ de la scène que les catalogues refusent."""

    field: str
    code: str
    message: str
    path: str


def _check_against_catalogs(
    document: dict[str, Any],
    flags: DialogueFlagsService,
    conditions: VisibilityConditionValidationService,
    effects: ChoiceEffectValidationService,
) -> tuple[list[_CatalogIssue], list[str]]:
    """Confronte flags, conditions et effets de la scène aux catalogues.

    Un refus, comme un catalogue illisible, est rendu, pas levé : une liaison vide ou un flag retiré du catalogue ne doit pas
    faire perdre l'enregistrement au fil de la saisie, et la donnée de l'auteur reste telle quelle.

    Returns:
        Champs refusés, un au plus par sorte, et alertes de seuil des flags.
    """
    try:
        return _catalog_refusals(document, flags, conditions, effects)
    except FlagCatalogUnreadableError as exc:
        return [
            _CatalogIssue("dialogueFlags", "flag_catalog_unreadable", str(exc), "dialogueFlags")
        ], []


def _catalog_refusals(
    document: dict[str, Any],
    flags: DialogueFlagsService,
    conditions: VisibilityConditionValidationService,
    effects: ChoiceEffectValidationService,
) -> tuple[list[_CatalogIssue], list[str]]:
    """Refus de chaque catalogue.

    Raises:
        FlagCatalogUnreadableError: Rien n'a pu être vérifié.
    """
    issues: list[_CatalogIssue] = []
    warnings: list[str] = []
    if "dialogueFlags" in document:
        try:
            document["dialogueFlags"], warnings = flags.normalize_and_warnings(
                document["dialogueFlags"]
            )
        except FlagCatalogUnreadableError:
            raise
        except ValueError as exc:
            issues.append(
                _CatalogIssue("dialogueFlags", "invalid_dialogue_flag", str(exc), "dialogueFlags")
            )
    for field, code, validate in (
        ("visibilityConditions", "invalid_visibility_condition", conditions.validate_document),
        ("choiceEffects", "invalid_choice_effect", effects.validate_document),
    ):
        try:
            validate(document)
        except CatalogRefusalError as exc:
            issues.append(_CatalogIssue(field, code, str(exc), exc.path))
    return issues, warnings


@router.get(
    "/{document_id}",
    response_model=DocumentGetResponse,
    status_code=status.HTTP_200_OK,
)
def get_document(
    document_id: str,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> DocumentGetResponse:
    """Retourne le document persisté avec schemaVersion et revision (pas de reconstruction)."""
    try:
        base_dir, doc_id = resolve_document_base(document_id, config_service, request_id)
        base_dir.mkdir(parents=True, exist_ok=True)

        persisted = persistence_service.read_document(base_dir, doc_id, current_user)
        document = persisted.document
        revision = persisted.revision

        logger.info(f"GET document {doc_id} revision={revision} (request_id: {request_id})")
        return DocumentGetResponse(
            document=_with_scene(document, persisted.scene),
            schemaVersion=document["schemaVersion"],
            revision=revision,
            capabilities=_capabilities_response(persisted.capabilities),
            saveId=persisted.save_id,
            recoveredRevision=persisted.recovered_revision,
            recoveredFromRevision=persisted.recovered_from_revision,
        )
    except DialogueAccessDeniedError:
        _raise_access_denied(document_id)
    except (FileNotFoundError, DialogueNotFoundError):
        raise NotFoundException(
            resource_type="Scène",
            resource_id=document_id,
            request_id=request_id,
        )
    except AuthorFacingError:
        raise
    except ValueError as e:
        logger.warning("Scène %s illisible (request_id: %s) : %s", document_id, request_id, e)
        raise ValidationException(message=DAMAGED_SCENE_MESSAGE, request_id=request_id) from e
    except Exception as e:
        logger.exception(f"Erreur GET document {document_id} (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la lecture de la scène",
            details={"error": str(e)},
            request_id=request_id,
        )


@router.get(
    "/{document_id}/layout",
    response_model=LayoutGetResponse,
    status_code=status.HTTP_200_OK,
)
def get_layout(
    document_id: str,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> LayoutGetResponse:
    """Retourne le layout persisté (sidecar) avec revision.

    404, la même pour les trois : scène absente, scène sans layout, scène fermée à l'invité.
    Seule la scène sans layout, cas ordinaire, ne laisse pas d'avertissement au journal.
    Les layouts sont lus depuis Assets/Layouts (séparé de Assets/Dialogue).
    """
    try:
        doc_base_dir, doc_id = resolve_document_base(document_id, config_service, request_id)
        layout_base_dir, _ = resolve_layout_base(document_id, config_service, request_id)
        persisted = persistence_service.read_layout(
            doc_base_dir,
            layout_base_dir,
            doc_id,
            current_user,
        )
        layout = persisted.layout
        revision = persisted.revision

        logger.info(f"GET layout {doc_id} revision={revision} (request_id: {request_id})")
        return LayoutGetResponse(layout=layout, revision=revision)
    except DialogueAccessDeniedError:
        _raise_access_denied(document_id)
    except (FileNotFoundError, DialogueNotFoundError) as e:
        raise NotFoundException(
            resource_type="Disposition de la scène",
            resource_id=document_id,
            request_id=request_id,
            expected=isinstance(e, LayoutNotSavedError),
        )
    except AuthorFacingError:
        raise
    except Exception as e:
        logger.exception(f"Erreur GET layout {document_id} (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la lecture de la disposition",
            details={"error": str(e)},
            request_id=request_id,
        )


@router.put(
    "/{document_id}/layout",
    status_code=status.HTTP_200_OK,
    response_model=PutLayoutResponse,
    responses={
        409: {
            "description": "Conflit de révision (revision obsolète). Corps : layout actuel + revision.",
            "model": LayoutGetResponse,
        },
    },
)
def put_layout(
    document_id: str,
    body: PutLayoutRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> PutLayoutResponse | JSONResponse:
    """Persiste le layout ; revision optimiste ; 409 si conflit (AC1).
    Les layouts sont écrits dans Assets/Layouts (séparé de Assets/Dialogue).

    En production, imposer une limite de taille sur le body (reverse proxy ou
    middleware) pour éviter un DoS par envoi d'un très gros JSON (layout non borné).
    """
    try:
        doc_base_dir, doc_id = resolve_document_base(document_id, config_service, request_id)
        if not scene_exists(doc_base_dir, doc_id):
            raise NotFoundException(
                resource_type="Scène",
                resource_id=document_id,
                request_id=request_id,
            )
        layout_base_dir, _ = resolve_layout_base(document_id, config_service, request_id)
        new_revision = persistence_service.write_layout(
            doc_base_dir,
            layout_base_dir,
            doc_id,
            body.layout,
            body.revision,
            current_user,
        )

        logger.info(
            f"PUT layout {doc_id} revision={new_revision} (request_id: {request_id})"
        )
        return PutLayoutResponse(revision=new_revision)
    except DialogueRevisionConflictError as exc:
        payload = LayoutGetResponse(layout=exc.payload, revision=exc.revision)
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content=payload.model_dump(),
        )
    except DialogueAccessDeniedError:
        _raise_access_denied(document_id)
    except DialogueNotFoundError:
        raise NotFoundException(
            resource_type="Scène",
            resource_id=document_id,
            request_id=request_id,
        )
    except AuthorFacingError:
        raise
    except Exception as e:
        logger.exception(
            f"Erreur PUT layout {document_id} (request_id: {request_id})"
        )
        raise InternalServerException(
            message="Erreur lors de l'enregistrement de la disposition",
            details={"error": str(e)},
            request_id=request_id,
        )


def _version_item(version: SceneVersion) -> SceneVersionItem:
    """Ligne de la liste des versions (contrat HTTP)."""
    return SceneVersionItem(
        id=version.id,
        at=version.at,
        by=version.by,
        origin=version.origin,
        name=version.name,
        replyCount=version.reply_count,
    )


@router.get(
    "/{document_id}/versions",
    response_model=SceneVersionListResponse,
    status_code=status.HTTP_200_OK,
)
def list_scene_versions(
    document_id: str,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> SceneVersionListResponse:
    """Liste les versions de la scène, de la plus récente à la plus ancienne (lecteurs compris)."""
    base_dir, doc_id = resolve_document_base(document_id, config_service, request_id)
    try:
        current, versions = persistence_service.history.list_versions(base_dir, doc_id, current_user)
    except DialogueAccessDeniedError:
        _raise_access_denied(document_id)
    except DialogueNotFoundError:
        raise NotFoundException(
            resource_type="Scène", resource_id=document_id, request_id=request_id
        )
    return SceneVersionListResponse(
        current=SceneVersionStamp(at=current.at, by=current.by) if current else None,
        versions=[_version_item(version) for version in versions],
    )


@router.get(
    "/{document_id}/versions/{version_id}",
    response_model=SceneVersionResponse,
    status_code=status.HTTP_200_OK,
    responses={422: {"description": "Fichier de version absent ou abîmé (`SCENE_VERSION_UNREADABLE`)."}},
)
def get_scene_version(
    document_id: str,
    version_id: str,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> SceneVersionResponse:
    """Lit une version entière : document, fiche de scène et positions."""
    base_dir, doc_id = resolve_document_base(document_id, config_service, request_id)
    try:
        version, state = persistence_service.history.read_version(
            base_dir, doc_id, version_id, current_user
        )
    except DialogueAccessDeniedError:
        _raise_access_denied(document_id)
    except DialogueNotFoundError:
        raise NotFoundException(
            resource_type="Scène", resource_id=document_id, request_id=request_id
        )
    except SceneVersionNotFoundError:
        raise NotFoundException(
            resource_type="Version", resource_id=version_id, request_id=request_id
        )
    except SceneVersionUnreadableError:
        raise APIException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            code="SCENE_VERSION_UNREADABLE",
            message="Le fichier de cette version est abîmé ou absent.",
            details={"version_id": version_id},
            request_id=request_id,
        )
    return SceneVersionResponse(
        version=_version_item(version),
        document=state.document,
        scene=state.scene,
        layout=state.layout,
    )


@router.patch(
    "/{document_id}/versions/{version_id}",
    response_model=SceneVersionItem,
    status_code=status.HTTP_200_OK,
)
def name_scene_version(
    document_id: str,
    version_id: str,
    body: PatchSceneVersionRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> SceneVersionItem:
    """Nomme une version (écrivain seulement) ; une version nommée n'est jamais élaguée."""
    base_dir, doc_id = resolve_document_base(document_id, config_service, request_id)
    try:
        version = persistence_service.history.name_version(
            base_dir, doc_id, version_id, body.name, current_user
        )
    except DialogueAccessDeniedError:
        _raise_access_denied(document_id)
    except DialogueNotFoundError:
        raise NotFoundException(
            resource_type="Scène", resource_id=document_id, request_id=request_id
        )
    except SceneVersionNotFoundError:
        raise NotFoundException(
            resource_type="Version", resource_id=version_id, request_id=request_id
        )
    return _version_item(version)


@router.get(
    "/{document_id}/journal",
    response_model=EditJournalGetResponse,
    status_code=status.HTTP_200_OK,
)
def get_edit_journal(
    document_id: str,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> EditJournalGetResponse:
    """Retourne le journal d'édition (A12) ; absent = ``{entries: {}}`` à la révision 1.

    404 seulement si le document n'existe pas. Jamais lu par l'export Unity.
    """
    try:
        doc_base_dir, doc_id = resolve_document_base(document_id, config_service, request_id)
        journal_base_dir = resolve_journal_dir(config_service, request_id)
        persisted = persistence_service.journal.read(
            doc_base_dir,
            journal_base_dir,
            doc_id,
            current_user,
        )
        return EditJournalGetResponse(
            journal=persisted.journal,
            revision=persisted.revision,
            recoveredRevision=persisted.recovered_revision,
        )
    except DialogueAccessDeniedError:
        _raise_access_denied(document_id)
    except (FileNotFoundError, DialogueNotFoundError):
        raise NotFoundException(
            resource_type="Scène",
            resource_id=document_id,
            request_id=request_id,
        )
    except AuthorFacingError:
        raise
    except Exception as e:
        logger.exception(
            "Erreur GET journal %s (request_id: %s)", document_id, request_id
        )
        raise InternalServerException(
            message="Erreur lors de la lecture du journal d'édition",
            details={"error": str(e)},
            request_id=request_id,
        )


@router.put(
    "/{document_id}/journal",
    status_code=status.HTTP_200_OK,
    response_model=PutEditJournalResponse,
    responses={
        409: {
            "description": "Révision du journal périmée. Corps : journal actuel + revision.",
            "model": EditJournalGetResponse,
        },
        413: {"description": "Journal sérialisé au-delà de 2 Mo."},
    },
)
def put_edit_journal(
    document_id: str,
    body: PutEditJournalRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> PutEditJournalResponse | JSONResponse:
    """Écrit le journal d'édition à sa révision propre ; 409 si elle est périmée.

    La révision et la date de modification du document ne bougent pas.
    """
    journal = body.journal.model_dump()
    encoded_size = len(json.dumps(journal, ensure_ascii=False).encode("utf-8"))
    if encoded_size > EDIT_JOURNAL_MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail={
                "code": "edit_journal_too_large",
                "document_id": document_id,
                "max_bytes": EDIT_JOURNAL_MAX_BYTES,
            },
        )
    try:
        doc_base_dir, doc_id = resolve_document_base(document_id, config_service, request_id)
        journal_base_dir = resolve_journal_dir(config_service, request_id)
        new_revision = persistence_service.journal.write(
            doc_base_dir,
            journal_base_dir,
            doc_id,
            journal,
            body.revision,
            current_user,
        )
        logger.info(
            "PUT journal %s revision=%s (request_id: %s)", doc_id, new_revision, request_id
        )
        return PutEditJournalResponse(revision=new_revision)
    except DialogueRevisionConflictError as exc:
        payload = EditJournalGetResponse(
            journal=exc.payload,
            revision=exc.revision,
            recoveredRevision=exc.recovered_revision,
        )
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content=payload.model_dump(),
        )
    except DialogueAccessDeniedError:
        _raise_access_denied(document_id)
    except DialogueNotFoundError:
        raise NotFoundException(
            resource_type="Scène",
            resource_id=document_id,
            request_id=request_id,
        )
    except AuthorFacingError:
        raise
    except Exception as e:
        logger.exception(
            "Erreur PUT journal %s (request_id: %s)", document_id, request_id
        )
        raise InternalServerException(
            message="Erreur lors de l'écriture du journal d'édition",
            details={"error": str(e)},
            request_id=request_id,
        )


@router.put(
    "/{document_id}",
    status_code=status.HTTP_200_OK,
    response_model=PutDocumentResponse,
    responses={
        409: {
            "description": "Conflit de révision (révision obsolète ou création avec revision != 1).",
            "model": DocumentGetResponse,
        },
    },
)
def put_document(
    document_id: str,
    body: PutDocumentRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    dialogue_flags_service: Annotated[DialogueFlagsService, Depends(get_dialogue_flags_service)],
    visibility_condition_validation_service: Annotated[
        VisibilityConditionValidationService,
        Depends(get_visibility_condition_validation_service),
    ],
    choice_effect_validation_service: Annotated[
        ChoiceEffectValidationService,
        Depends(get_choice_effect_validation_service),
    ],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
    x_validation_mode: Annotated[str | None, Header(alias="X-Validation-Mode")] = None,
) -> PutDocumentResponse | JSONResponse:
    """Valide et persiste le document ; revision optimiste ; 409 si conflit ; draft vs export (AC4)."""
    try:
        base_dir, doc_id = resolve_document_base(document_id, config_service, request_id)
        base_dir.mkdir(parents=True, exist_ok=True)

        document = body.document
        if "nodes" in document and "edges" in document and "schemaVersion" not in document:
            raise APIException(
                status_code=status.HTTP_400_BAD_REQUEST,
                code="GRAPH_PAYLOAD_NOT_ACCEPTED",
                message=INCOMPLETE_SCENE_MESSAGE,
                details={"code": "graph_payload_not_accepted"},
                request_id=request_id,
            )
        # Un client ancien ne fait pas redescendre la scène à la version de son époque.
        doc = to_canonical_document(deepcopy(document))

        # La fiche de scène sort du corps avant la validation d'export, qui la retirerait.
        has_scene = SCENE_KEY in doc
        scene = doc.pop(SCENE_KEY, None)
        if scene is not None and not isinstance(scene, dict):
            raise APIException(
                status_code=status.HTTP_400_BAD_REQUEST,
                code="INVALID_SCENE_SHEET",
                message=INCOMPLETE_SCENE_MESSAGE,
                details={"field": SCENE_KEY},
                request_id=request_id,
            )

        validation_mode = (x_validation_mode or body.validationMode).strip().lower()
        exporting = validation_mode == "export"
        catalog_issues, flag_warnings = _check_against_catalogs(
            doc,
            dialogue_flags_service,
            visibility_condition_validation_service,
            choice_effect_validation_service,
        )
        if exporting and catalog_issues:
            refused = catalog_issues[0]
            raise ValidationException(
                message=refused.message,
                details={"field": refused.field},
                request_id=request_id,
            )

        # Validation export unifiée (normalise choiceId, flags, targetNode, puis schéma + GDD),
        # sur une copie : elle retire aussi ce qui ne part pas dans le jeu.
        export_copy = deepcopy(doc)
        export_validation = validate_unity_export_document(export_copy)
        validation_report = [
            {"code": error["code"], "message": error["message"], "path": error.get("path", "")}
            for error in export_validation.errors_structured
        ]
        validation_report.extend(
            {"code": issue.code, "message": issue.message, "path": issue.path}
            for issue in catalog_issues
        )
        validation_report.extend(validate_document_social_systems(export_copy))
        if exporting and not export_validation.is_valid:
            return JSONResponse(
                status_code=status.HTTP_400_BAD_REQUEST,
                content={
                    "validationReport": validation_report,
                    "message": export_refused_message(export_validation.error_count),
                },
            )

        # Mises au format dans le fichier, sans rien retirer ni réécrire de la saisie de l'auteur.
        normalize_unity_export_document(doc, in_place=True, keep_author_input=True)

        # Persistance : fichier puis index, avec compensation en cas d'échec SQLite.
        new_revision = persistence_service.write_document(
            base_dir,
            doc_id,
            {**doc, SCENE_KEY: scene} if has_scene else doc,
            body.revision,
            current_user,
            create_only=body.createOnly,
            must_exist=body.mustExist,
            version_origin=body.versionOrigin,
            save_id=body.saveId,
            after_save_id=body.afterSaveId,
            recovered_from_revision=body.recoveredFromRevision,
        )

        logger.info(f"PUT document {doc_id} revision={new_revision} mode={'export' if exporting else 'draft'} (request_id: {request_id})")
        return PutDocumentResponse(
            revision=new_revision,
            validationReport=validation_report,
            flagThresholdWarnings=flag_warnings,
        )
    except DialogueRevisionConflictError as exc:
        payload = DocumentGetResponse(
            document=_with_scene(exc.payload, exc.scene),
            schemaVersion=str(exc.payload["schemaVersion"]),
            revision=exc.revision,
            capabilities=_capabilities_response(
                persistence_service.access.capabilities(
                    doc_id,
                    current_user,
                    base_dir / f"{doc_id}.json",
                )
            ),
            saveId=exc.save_id,
            recoveredRevision=exc.recovered_revision,
            recoveredFromRevision=exc.recovered_from_revision,
        )
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content=payload.model_dump(),
        )
    except DialogueAccessDeniedError:
        _raise_access_denied(document_id)
    except DialogueNotFoundError:
        raise NotFoundException(
            resource_type="Scène",
            resource_id=document_id,
            request_id=request_id,
        )
    except AuthorFacingError:
        raise
    except Exception as e:
        logger.exception(f"Erreur PUT document {document_id} (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de l'enregistrement de la scène",
            details={"error": str(e)},
            request_id=request_id,
        )


@router.delete(
    "/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_document(
    document_id: str,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> None:
    """Supprime le document, ses sidecars et son index après autorisation.

    Raises:
        APIException: 403 ``DIALOGUE_DELETE_DENIED`` pour un compte ni propriétaire ni administrateur, qui écrit pourtant la scène.
    """
    try:
        base_dir, resolved_id = resolve_document_base(document_id, config_service, request_id)
        configured_layout_path = config_service.get_unity_layouts_path()
        layout_base_dir = (
            Path(configured_layout_path)
            if configured_layout_path
            else None
        )
        configured_journal_path = config_service.get_unity_journal_path()
        persistence_service.delete_document(
            base_dir,
            layout_base_dir,
            resolved_id,
            current_user,
            journal_base_dir=(
                Path(configured_journal_path)
                if isinstance(configured_journal_path, (str, Path))
                and str(configured_journal_path)
                else None
            ),
        )
        logger.info(
            "DELETE document %s (request_id: %s)",
            resolved_id,
            request_id,
        )
    except DialogueAccessDeniedError as e:
        raise APIException(
            status_code=status.HTTP_403_FORBIDDEN,
            code="DIALOGUE_DELETE_DENIED",
            message=(
                SAMPLE_SCENE_READ_ONLY
                if is_sample_scene(document_id)
                else "Seul le propriétaire de la scène ou un administrateur peut la supprimer."
            ),
            request_id=request_id,
        ) from e
    except DialogueNotFoundError:
        raise NotFoundException(
            resource_type="Scène",
            resource_id=document_id,
            request_id=request_id,
        )
    except AuthorFacingError:
        raise
    except Exception as e:
        logger.exception(f"Erreur DELETE document {document_id} (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la suppression de la scène",
            details={"error": str(e)},
            request_id=request_id,
        )


@router.post(
    "/{document_id}/copy",
    response_model=CopySceneResponse,
    status_code=status.HTTP_201_CREATED,
    responses={422: {"description": "Un fichier de la scène est abîmé : rien n'est copié."}},
)
def copy_document(
    document_id: str,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(require_non_guest_user)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> CopySceneResponse:
    """Copie une scène que l'auteur peut écrire, ou la scène d'exemple ; la copie lui appartient.

    Dialogue, fiche de scène et positions sont repris ; ni versions, ni coûts.
    """
    base_dir, doc_id = resolve_document_base(document_id, config_service, request_id)
    layout_base_dir, _ = resolve_layout_base(document_id, config_service, request_id)
    try:
        copied = persistence_service.copies.copy(base_dir, layout_base_dir, doc_id, current_user)
    except DialogueAccessDeniedError:
        _raise_access_denied(document_id)
    except DialogueNotFoundError as exc:
        raise NotFoundException(
            resource_type="Scène", resource_id=document_id, request_id=request_id
        ) from exc
    except ValueError as exc:
        logger.warning("Scène %s non copiée, fichier abîmé (request_id: %s) : %s", doc_id, request_id, exc)
        raise ValidationException(message=DAMAGED_SCENE_MESSAGE, request_id=request_id) from exc
    logger.info("Scène %s copiée vers %s (request_id: %s)", doc_id, copied.document_id, request_id)
    return CopySceneResponse(documentId=copied.document_id, title=copied.title)
