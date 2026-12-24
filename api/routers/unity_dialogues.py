"""Router pour la bibliothèque de dialogues Unity JSON."""
import json
import logging
from pathlib import Path
from typing import Annotated, Any, Optional, TypeVar
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status

from api.routers.auth import get_current_user
from api.schemas.dialogue import (
    UnityDialogueListResponse,
    UnityDialogueMetadata,
    UnityDialogueReadResponse,
    UnityDialoguePreviewRequest,
    UnityDialoguePreviewResponse,
    UnitySchemaReferenceResponse,
    UnitySchemaSectionSummary,
)
from api.exceptions import NotFoundException, ValidationException, InternalServerException
from services.unity_dialogue_search_fields import (
    SEARCH_TEXT_MAX_CHARS as SEARCH_TEXT_MAX_CHARS,
    count_edges as _count_edges,
    count_nodes as _count_nodes,
    count_replies as _count_replies,
    count_scene_aggregates as _count_scene_aggregates,
    extract_excerpt as _extract_excerpt,
    extract_scene_cast as _extract_scene_cast,
    extract_scene_entry_id as _extract_scene_entry_id,
    extract_scene_place as _extract_scene_place,
    extract_speakers_and_text as _extract_speakers_and_text,
    extract_document_title as _extract_document_title,
    extract_explicit_title as _extract_explicit_title,
)
from services.configuration_service import ConfigurationService
from services.gdd_paths import resolve_gdd_categories_path
from services.gdd_speaker_entries import speaker_entry_ids
from services.document_persistence_service import (
    DialogueAccessDeniedError,
    DialogueNotFoundError,
    DocumentPersistenceService,
)
from services.dialogue_index_service import DialogueIndexService
from services.dialogue_metadata_service import DialogueMetadataService
from services.dialogue_sharing_service import DialogueSharingService
from services.repositories.sqlite import UserRepository
from api.utils.pagination import PaginationParams, paginate_list
from api.utils.unity_schema_validator import load_unity_schema, schema_exists
from api.dependencies import (
    get_config_service,
    get_dialogue_index_service,
    get_dialogue_metadata_service,
    get_dialogue_sharing_service,
    get_document_persistence_service,
    get_request_id,
    get_user_repository,
)

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(get_current_user)])

_T = TypeVar("_T")


def _encodable(value: _T, source: str) -> Optional[_T]:
    """Rend ``value``, ou ``None`` si un de ses textes ne peut pas partir en UTF-8.

    ``"\\ud83d"`` sans sa seconde moitié est du JSON valide, mais il ferait échouer la réponse
    entière, donc la liste de toutes les scènes.

    Args:
        value: Valeur lue dans un fichier JSON.
        source: Fichier nommé au journal.
    """
    try:
        json.dumps(value, ensure_ascii=False).encode("utf-8")
    except UnicodeEncodeError:
        logger.warning("Texte non encodable ignoré au listing (%s)", source)
        return None
    return value


def _capabilities_payload(capabilities: object) -> dict[str, bool]:
    """Convertit les capacités métier en payload Pydantic."""
    return {
        "can_read": bool(getattr(capabilities, "can_read")),
        "can_edit": bool(getattr(capabilities, "can_edit")),
        "can_delete": bool(getattr(capabilities, "can_delete")),
        "is_owner": bool(getattr(capabilities, "is_owner")),
    }


def _normalize_iso(value: str, *, assume_utc: bool = False) -> str:
    """Normalise un horodatage en ISO-8601 parsable par ``new Date`` côté JS.

    L'index SQLite stocke ``datetime('now')`` au format ``YYYY-MM-DD HH:MM:SS``
    (UTC, séparateur espace). On remplace l'espace par ``T`` et, quand
    ``assume_utc`` est vrai, on suffixe ``Z`` pour que JS ne l'interprète pas
    en heure locale (critique pour les filtres de période FR82).

    Args:
        value: Horodatage brut, potentiellement séparé par un espace.
        assume_utc: Si True, force un suffixe ``Z`` quand aucun fuseau n'est
            déjà présent (cas index SQLite).

    Returns:
        Horodatage ISO-8601 (séparateur ``T``, fuseau explicite si demandé).
    """
    normalized = value.replace(" ", "T", 1) if " " in value else value
    if assume_utc and not _has_explicit_timezone(normalized):
        return f"{normalized}Z"
    return normalized


def _count_nodes_and_edges(document: Any) -> tuple[int, int]:
    """Compte nœuds + liens en un seul appel (écran 2e, tests dédiés).

    Délègue à ``services.unity_dialogue_search_fields`` : ``count_nodes``
    gère les deux formes de document (tableau nu / ``{nodes}``),
    ``count_edges`` attend une liste de nœuds déjà normalisée.
    """
    nodes = (
        document
        if isinstance(document, list)
        else document.get("nodes")
        if isinstance(document, dict)
        else None
    )
    return _count_nodes(document), _count_edges(nodes if isinstance(nodes, list) else [])


def _has_explicit_timezone(value: str) -> bool:
    """Indique si un ISO porte déjà un fuseau (``Z`` ou offset ``±HH:MM``)."""
    if value.endswith(("Z", "z")):
        return True
    # Offset en fin de chaîne (ex. +02:00).
    if len(value) >= 6 and value[-6] in "+-":
        return True
    return False


def _file_creation_time(stat_result: object) -> str:
    """Retourne une date de création fichier ISO UTC, repli quand non indexé.

    Utilise ``st_birthtime`` quand la plateforme l'expose (macOS, certains
    Linux/Windows) ; sinon retombe sur le plus ancien de ``st_ctime`` /
    ``st_mtime`` — ``st_ctime`` n'étant pas la date de création sous Linux.
    Toujours sérialisé en UTC avec offset pour un parsing JS cohérent.

    Args:
        stat_result: Résultat de ``Path.stat()``.

    Returns:
        Date de création approximative au format ISO-8601 UTC.
    """
    from services.document_persistence_service import file_creation_time_iso

    return file_creation_time_iso(stat_result)


def _nodes_of(json_data: Any) -> list:
    """Extrait la liste de nœuds, quelle que soit la forme du JSON Unity.

    Deux formes circulent : la génération renvoie un **tableau nu** de nœuds
    (``render_unity_nodes``), les fichiers persistés un document
    ``{"schemaVersion": ..., "nodes": [...]}``.

    Args:
        json_data: Contenu JSON déjà parsé.

    Returns:
        Liste de nœuds, vide si la forme est inattendue.
    """
    if isinstance(json_data, list):
        return json_data
    if isinstance(json_data, dict):
        nodes = json_data.get("nodes")
        if isinstance(nodes, list):
            return nodes
    return []


def _count_nodes_and_edges(json_data: Any) -> tuple[int, int]:
    """Compte les nœuds et les liens sortants d'un dialogue Unity.

    Un lien = un choix pointant vers un nœud (``targetNode``), une branche de test
    (``test*Node``) ou un enchaînement direct (``nextNode``). Les cibles ``END``
    comptent : c'est une arête réelle du graphe, elle mène au nœud de fin.

    Args:
        json_data: Contenu JSON parsé (tableau de nœuds ou document complet).

    Returns:
        Couple (nombre de nœuds, nombre de liens).
    """
    json_data = _nodes_of(json_data)

    edge_fields = (
        "targetNode",
        "nextNode",
        "testSuccessNode",
        "testFailureNode",
        "testCriticalSuccessNode",
        "testCriticalFailureNode",
    )

    node_count = 0
    edge_count = 0
    for node in json_data:
        if not isinstance(node, dict):
            continue
        node_count += 1
        if node.get("nextNode"):
            edge_count += 1
        for choice in node.get("choices") or []:
            if not isinstance(choice, dict):
                continue
            edge_count += sum(1 for field in edge_fields if choice.get(field))

    return node_count, edge_count


@router.get(
    "",
    response_model=UnityDialogueListResponse,
    status_code=status.HTTP_200_OK
)
async def list_unity_dialogues(
    request: Request,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    sharing_service: Annotated[
        DialogueSharingService,
        Depends(get_dialogue_sharing_service),
    ],
    user_repository: Annotated[UserRepository, Depends(get_user_repository)],
    metadata_service: Annotated[
        DialogueMetadataService,
        Depends(get_dialogue_metadata_service),
    ],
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

    Le tri par défaut est la date de modification décroissante et le filtrage
    RBAC (``can_list``) est appliqué avant toute pagination. La pagination est
    optionnelle et rétrocompatible : sans ``page``, la réponse contient la
    liste complète (comportement historique). Chaque item est enrichi du
    nombre de nœuds, de la date de création et du propriétaire (filtre auteur).

    Args:
        request: La requête HTTP.
        config_service: Service de configuration injecté.
        persistence_service: Service RBAC/index des documents.
        sharing_service: Service de partages (comptage co-éditeurs).
        current_user: Utilisateur courant (RBAC).
        request_id: ID de la requête.
        page: Numéro de page 1-indexé ; ``None`` désactive la pagination.
        page_size: Taille de page ; défaut 50 quand la pagination est active.

    Returns:
        Liste (paginée si ``page`` fourni) des métadonnées des dialogues Unity.

    Raises:
        ValidationException: Si le chemin Unity n'est pas configuré.
        InternalServerException: Si la lecture du dossier échoue.
    """
    try:
        unity_path = config_service.get_unity_dialogues_path()
        if not unity_path:
            raise ValidationException(
                message="Le chemin Unity dialogues n'est pas configuré. Configurez-le dans les paramètres.",
                details={"field": "unity_dialogues_path"},
                request_id=request_id
            )
        
        unity_dir = Path(unity_path)
        
        # Créer le dossier s'il n'existe pas
        unity_dir.mkdir(parents=True, exist_ok=True)
        
        # Lister uniquement les vrais dialogues Unity et ignorer les sidecars techniques.
        json_files = [
            path for path in unity_dir.glob("*.json")
            if not path.name.endswith(".layout.json")
            and not path.name.endswith(".json.json")
        ]
        share_counts = sharing_service.count_shares_by_document_ids(
            [path.stem for path in json_files]
        )
        # Cache username pour éviter N lectures users sur le même owner_id.
        owner_username_cache: dict[str, Optional[str]] = {}
        gdd_root = resolve_gdd_categories_path()
        metadata_list = []
        visible_document_ids: list[str] = []
        
        for json_file in json_files:
            try:
                document_id = json_file.stem
                if not persistence_service.can_list(
                    document_id,
                    current_user,
                    json_file,
                ):
                    continue
                visible_document_ids.append(document_id)
                stat = json_file.stat()

                # Parser une seule fois pour titre + nombre de nœuds/liens. Un
                # fichier illisible (JSON, encodage, forme inattendue) ne doit pas
                # faire échouer tout le listing : ce qui n'a pu être lu reste None.
                title = None
                node_count = None
                edge_count = None
                reply_count = None
                speakers = None
                search_text = None
                excerpt = None
                aggregates = None
                try:
                    with open(json_file, 'r', encoding='utf-8') as f:
                        json_data = json.load(f)
                    node_count = _count_nodes(json_data)
                    nodes_for_title = (
                        json_data
                        if isinstance(json_data, list)
                        else json_data.get("nodes")
                        if isinstance(json_data, dict)
                        else None
                    )
                    if isinstance(nodes_for_title, list):
                        title = _encodable(_extract_explicit_title(json_data), json_file.name)
                        speakers, search_text = (
                            _encodable(value, json_file.name)
                            for value in _extract_speakers_and_text(nodes_for_title)
                        )
                        edge_count = _count_edges(nodes_for_title)
                        reply_count = _count_replies(nodes_for_title)
                        excerpt = _encodable(_extract_excerpt(nodes_for_title), json_file.name)
                        aggregates = _count_scene_aggregates(nodes_for_title)
                except (ValueError, OSError, TypeError, AttributeError) as parse_error:
                    logger.warning(
                        "JSON Unity illisible lors du listing (%s): %s",
                        json_file.name,
                        parse_error,
                    )

                # Index : created_at + owner_id en une lecture. Erreur index →
                # repli fichier pour la date, owner None (filtre auteur exclus).
                indexed_created_at = None
                owner_id = None
                owner_username = None
                try:
                    index_fields = persistence_service.get_listing_index_fields(
                        document_id
                    )
                    indexed_created_at = index_fields.created_at
                    owner_id = index_fields.owner_id
                except Exception as index_error:  # noqa: BLE001 - repli résilient
                    logger.warning(
                        "Index listing indisponible pour %s: %s",
                        document_id,
                        index_error,
                    )
                recorded_created_at = (
                    None
                    if indexed_created_at
                    else persistence_service.read_recorded_created_at(
                        json_file.parent, document_id
                    )
                )
                if indexed_created_at:
                    created_at = _normalize_iso(indexed_created_at, assume_utc=True)
                elif recorded_created_at:
                    created_at = _normalize_iso(recorded_created_at, assume_utc=True)
                else:
                    created_at = _file_creation_time(stat)
                if owner_id:
                    if owner_id not in owner_username_cache:
                        try:
                            record = user_repository.find_by_id(owner_id)
                            owner_username_cache[owner_id] = (
                                record["username"] if record else None
                            )
                        except Exception as user_error:  # noqa: BLE001
                            logger.warning(
                                "Username owner indisponible pour %s: %s",
                                owner_id,
                                user_error,
                            )
                            owner_username_cache[owner_id] = None
                    owner_username = owner_username_cache[owner_id]

                scene_sheet = persistence_service.read_scene_sheet(
                    unity_dir, document_id
                )
                sheet_name = f"{document_id}.scene.json"
                place_name, place_tint, place_entry_id = (
                    _encodable(value, sheet_name)
                    for value in _extract_scene_place(scene_sheet)
                )
                cast = _encodable(_extract_scene_cast(scene_sheet), sheet_name)
                speaker_entries = (
                    None
                    if speakers is None
                    else speaker_entry_ids(
                        gdd_root,
                        [
                            *speakers,
                            *(m["name"] for m in cast or [] if not m["entry_id"]),
                        ],
                    )
                )
                metadata = UnityDialogueMetadata(
                    filename=json_file.name,
                    file_path=str(json_file.absolute()),
                    size_bytes=stat.st_size,
                    modified_time=datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
                    created_at=created_at,
                    node_count=node_count,
                    edge_count=edge_count,
                    reply_count=reply_count,
                    title=title,
                    speakers=speakers,
                    search_text=search_text,
                    excerpt=excerpt,
                    pending_count=aggregates.pending_count if aggregates else None,
                    open_slot_count=aggregates.open_slot_count if aggregates else None,
                    empty_choice_count=(
                        aggregates.empty_choice_count if aggregates else None
                    ),
                    cast=cast,
                    speaker_entries=speaker_entries,
                    place_name=place_name,
                    place_tint=place_tint,
                    place_entry_id=place_entry_id,
                    scene_entry_id=_encodable(_extract_scene_entry_id(scene_sheet), sheet_name),
                    owner_id=owner_id,
                    owner_username=owner_username,
                    share_count=share_counts.get(document_id, 0),
                    capabilities=_capabilities_payload(
                        persistence_service.capabilities(
                            document_id,
                            current_user,
                            json_file,
                        )
                    ),
                )
                metadata_list.append(metadata)
            except (OSError, IOError) as e:
                logger.warning(f"Erreur lors de la lecture des métadonnées de {json_file}: {e}")
                continue

        listing_metadata = metadata_service.get_listing_metadata(visible_document_ids)
        enriched_list: list[UnityDialogueMetadata] = []
        for item in metadata_list:
            document_id = Path(item.filename).stem
            extra = listing_metadata.get(document_id)
            if extra is None:
                enriched_list.append(item)
                continue
            enriched_list.append(
                item.model_copy(
                    update={
                        "total_cost_eur": extra.total_cost_eur,
                        "last_modified_by": extra.last_modified_by,
                        "last_modified_by_username": extra.last_modified_by_username,
                    }
                )
            )
        metadata_list = enriched_list
        
        # Trier par date de modification décroissante, avec le filename comme
        # clé de départage : sans elle, deux dialogues de même `modified_time`
        # auraient un ordre non déterministe et des frontières de pages
        # instables d'une requête à l'autre.
        metadata_list.sort(key=lambda x: (x.modified_time, x.filename), reverse=True)

        total = len(metadata_list)

        # Pagination optionnelle APRÈS filtrage RBAC + tri, pour que la page N
        # reflète l'ordre global. Sans `page`, comportement historique conservé.
        pagination = PaginationParams(page=page, page_size=page_size)
        page_items = paginate_list(metadata_list, pagination)
        if pagination.is_enabled:
            # Toujours au moins une page en mode paginé, y compris sur un
            # ensemble vide (page 1/1 vide plutôt que 0 page incohérente).
            total_pages = max(1, (total + pagination.page_size - 1) // pagination.page_size)
            response_page: Optional[int] = pagination.page
            response_page_size: Optional[int] = pagination.page_size
            response_total_pages: Optional[int] = total_pages
        else:
            response_page = None
            response_page_size = None
            response_total_pages = None

        logger.info(
            "Liste Unity dialogues: %d visible(s), %d retourné(s) (page=%s, request_id: %s)",
            total,
            len(page_items),
            page,
            request_id,
        )

        return UnityDialogueListResponse(
            dialogues=page_items,
            total=total,
            page=response_page,
            page_size=response_page_size,
            total_pages=response_total_pages,
        )
        
    except ValidationException:
        raise
    except Exception as e:
        logger.exception(f"Erreur lors du listing des dialogues Unity (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la récupération de la liste des dialogues Unity",
            details={"error": str(e)},
            request_id=request_id
        )


@router.get("/search")
async def search_unity_dialogues(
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
    unity_path = config_service.get_unity_dialogues_path()
    if not unity_path:
        raise ValidationException(
            message="Le chemin Unity dialogues n'est pas configuré.",
            details={"field": "unity_dialogues_path"},
            request_id=request_id,
        )
    unity_dir = Path(unity_path)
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
        can_list=persistence_service.can_list,
    )
    return {
        "query": result.query,
        "elapsed_ms": result.elapsed_ms,
        "document_ids": [hit.document_id for hit in visible],
        "total": len(visible),
    }


_SCHEMA_SOURCE = "docs/resources/dialogue-format.schema.json"


@router.get(
    "/schema",
    response_model=UnitySchemaReferenceResponse,
    status_code=status.HTTP_200_OK,
)
async def get_unity_schema_reference(
    request_id: Annotated[str, Depends(get_request_id)],
) -> UnitySchemaReferenceResponse:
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
    version = str(schema.get("version")) if isinstance(schema, dict) and schema.get("version") else None
    logger.debug("Schéma Unity référence: available=%s version=%s (request_id=%s)", schema_exists(), version, request_id)
    return UnitySchemaReferenceResponse(
        available=schema_exists(),
        version=version,
        source_path=_SCHEMA_SOURCE,
        required_root_fields=["schemaVersion", "nodes"],
        sections=sections,
    )


@router.get(
    "/{filename}",
    response_model=UnityDialogueReadResponse,
    status_code=status.HTTP_200_OK
)
async def read_unity_dialogue(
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
            json_data = persisted.document
            title = _extract_document_title(json_data)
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
            resource_type="Dialogue Unity",
            resource_id=filename,
            request_id=request_id,
        )
    except (ValidationException, NotFoundException):
        raise
    except Exception as e:
        logger.exception(f"Erreur lors de la lecture du dialogue Unity {filename} (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la lecture du dialogue Unity",
            details={"error": str(e)},
            request_id=request_id
        )


@router.delete(
    "/{filename}",
    status_code=status.HTTP_204_NO_CONTENT
)
async def delete_unity_dialogue(
    filename: str,
    request: Request,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    persistence_service: Annotated[
        DocumentPersistenceService,
        Depends(get_document_persistence_service),
    ],
    current_user: Annotated[dict[str, object], Depends(get_current_user)],
    request_id: Annotated[str, Depends(get_request_id)]
) -> None:
    """Supprime un fichier de dialogue Unity JSON.
    
    Args:
        filename: Nom du fichier (avec ou sans extension .json).
        request: La requête HTTP.
        config_service: Service de configuration injecté.
        request_id: ID de la requête.
        
    Raises:
        ValidationException: Si le chemin Unity n'est pas configuré ou si le nom de fichier est invalide.
        NotFoundException: Si le fichier n'existe pas.
        InternalServerException: Si la suppression échoue.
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
        
        document_key = filename[:-5] if filename.endswith(".json") else filename
        layouts_path = config_service.get_unity_layouts_path()
        layout_dir = (
            Path(layouts_path)
            if isinstance(layouts_path, (str, Path)) and str(layouts_path)
            else None
        )
        journal_path = config_service.get_unity_journal_path()
        persistence_service.delete_document(
            unity_dir,
            layout_dir,
            document_key,
            current_user,
            journal_base_dir=(
                Path(journal_path)
                if isinstance(journal_path, (str, Path)) and str(journal_path)
                else None
            ),
        )
        logger.info(
            "Dialogue Unity supprimé: %s (request_id: %s)",
            filename,
            request_id,
        )
    except DialogueAccessDeniedError:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "dialogue_access_denied", "filename": filename},
        )
    except DialogueNotFoundError:
        raise NotFoundException(
            resource_type="Dialogue Unity",
            resource_id=filename,
            request_id=request_id,
        )
    except (ValidationException, NotFoundException):
        raise
    except Exception as e:
        logger.exception(f"Erreur lors de la suppression du dialogue Unity {filename} (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la suppression du dialogue Unity",
            details={"error": str(e)},
            request_id=request_id
        )


@router.post(
    "/preview",
    response_model=UnityDialoguePreviewResponse,
    status_code=status.HTTP_200_OK
)
async def preview_unity_dialogue_for_context(
    request_data: UnityDialoguePreviewRequest,
    request: Request,
    request_id: Annotated[str, Depends(get_request_id)]
) -> UnityDialoguePreviewResponse:
    """Génère un résumé texte injectable LLM à partir d'un dialogue Unity JSON (pour continuité).
    
    Args:
        request_data: Contenu JSON du dialogue Unity.
        request: La requête HTTP.
        request_id: ID de la requête.
        
    Returns:
        Résumé texte formaté pour injection dans un prompt LLM.
        
    Raises:
        ValidationException: Si le JSON est invalide.
    """
    try:
        # Parser le JSON
        try:
            json_data = json.loads(request_data.json_content)
            if not isinstance(json_data, list):
                raise ValidationException(
                    message="Le JSON Unity doit être un tableau de nœuds",
                    details={"json_content": "Doit être un tableau []"},
                    request_id=request_id
                )
        except json.JSONDecodeError as e:
            raise ValidationException(
                message="Le JSON fourni n'est pas valide",
                details={"json_content": f"Erreur JSON: {str(e)}"},
                request_id=request_id
            )
        
        # Construire un résumé texte formaté
        preview_lines = []
        preview_lines.append("=== Dialogue précédent (contexte) ===\n")
        
        for node in json_data:
            if not isinstance(node, dict):
                continue
            
            node_id = node.get("id", "UNKNOWN")
            speaker = node.get("speaker", "")
            line = node.get("line", "")
            choices = node.get("choices", [])
            next_node = node.get("nextNode")
            
            # En-tête du nœud
            preview_lines.append(f"[{node_id}]")
            if speaker:
                preview_lines.append(f"Speaker: {speaker}")
            if line:
                preview_lines.append(f"Dialogue: {line}")
            
            # Choix si présents
            if choices:
                preview_lines.append("Choix:")
                for i, choice in enumerate(choices, 1):
                    choice_text = choice.get("text", "")
                    target = choice.get("targetNode", "")
                    if choice_text:
                        preview_lines.append(f"  {i}. {choice_text} → {target}")
            elif next_node:
                preview_lines.append(f"Suivant: → {next_node}")
            
            preview_lines.append("")  # Ligne vide entre nœuds
        
        preview_text = "\n".join(preview_lines)
        
        logger.debug(f"Preview généré pour dialogue Unity ({len(json_data)} nœud(s)) (request_id: {request_id})")
        
        return UnityDialoguePreviewResponse(
            preview_text=preview_text,
            node_count=len(json_data)
        )
        
    except ValidationException:
        raise
    except Exception as e:
        logger.exception(f"Erreur lors de la génération du preview Unity (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la génération du preview du dialogue Unity",
            details={"error": str(e)},
            request_id=request_id
        )




