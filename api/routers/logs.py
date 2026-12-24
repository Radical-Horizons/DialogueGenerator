"""Router pour la consultation et gestion des logs."""
import json
import logging
from datetime import date
from typing import Annotated, Any, Callable, Final, Optional

from fastapi import APIRouter, Depends, Query, Request

from api.routers.auth import get_current_user
from pydantic import AfterValidator, BaseModel

from api.authz import require_admin_user
from api.dependencies import get_request_id
from api.middleware.rate_limiter import get_limiter
from api.services.log_service import LogService

logger = logging.getLogger(__name__)

#: Un invité, donc n'importe quel visiteur, peut écrire ici : chaque entrée est coupée à ces
#: tailles (jamais refusée, une erreur tronquée vaut mieux que rien) et leur débit est plafonné.
FRONTEND_MESSAGE_MAX_CHARS: Final = 4_000
FRONTEND_NAME_MAX_CHARS: Final = 100
FRONTEND_PAYLOAD_MAX_CHARS: Final = 8_000
FRONTEND_LOG_RATE: Final = "120/minute"

_FRONTEND_LEVELS: Final = frozenset({"DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"})

router = APIRouter(
    prefix="/api/v1/logs",
    tags=["Logs"],
    dependencies=[Depends(get_current_user)],
)


# Schémas de requête/réponse
class LogEntry(BaseModel):
    """Modèle pour une entrée de log."""
    timestamp: str
    level: str
    logger: str
    message: str
    module: Optional[str] = None
    function: Optional[str] = None
    line: Optional[int] = None
    request_id: Optional[str] = None
    user_id: Optional[str] = None
    endpoint: Optional[str] = None
    method: Optional[str] = None
    status_code: Optional[int] = None
    duration_ms: Optional[int] = None
    environment: Optional[str] = None
    exception: Optional[str] = None
    exception_type: Optional[str] = None


class LogSearchResponse(BaseModel):
    """Réponse pour la recherche de logs."""
    logs: list[LogEntry]
    total: int
    limit: int
    offset: int


class LogStatisticsResponse(BaseModel):
    """Réponse pour les statistiques de logs."""
    total_logs: int
    date_range: dict
    by_level: dict
    by_day: dict
    by_logger: dict


class LogFileInfo(BaseModel):
    """Informations sur un fichier de log."""
    filename: str
    date: str
    size_bytes: int
    entry_count: int


def _known_level(level: str) -> str:
    """Ramène un niveau inconnu à ``INFO``."""
    return level.upper() if level.upper() in _FRONTEND_LEVELS else "INFO"


def _within_budget(payload: dict[str, Any]) -> dict[str, Any]:
    """Garde les entrées dans l'ordre jusqu'à ``FRONTEND_PAYLOAD_MAX_CHARS`` ; la dernière est coupée."""
    kept: dict[str, Any] = {}
    remaining = FRONTEND_PAYLOAD_MAX_CHARS
    for key, value in payload.items():
        text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
        room = remaining - len(key)
        if room <= 0:
            break
        kept[key] = value if len(text) <= room else text[:room]
        remaining = room - len(text)
    return kept


class FrontendLogRequest(BaseModel):
    """Requête pour recevoir un log frontend ; ``timestamp`` est accepté, mais l'heure du serveur fait foi."""
    level: Annotated[str, AfterValidator(_known_level)]
    message: Annotated[str, AfterValidator(lambda text: text[:FRONTEND_MESSAGE_MAX_CHARS])]
    timestamp: Optional[str] = None
    logger: Annotated[str, AfterValidator(lambda name: name[:FRONTEND_NAME_MAX_CHARS])] = "frontend"
    error: Optional[Annotated[dict[str, Any], AfterValidator(_within_budget)]] = None
    context: Optional[Annotated[dict[str, Any], AfterValidator(_within_budget)]] = None


# Dépendances
def get_log_service() -> LogService:
    """Retourne une instance du service de logs.
    
    Returns:
        Instance de LogService.
    """
    return LogService()


def limit_frontend_logs(func: Callable[..., Any]) -> Callable[..., Any]:
    """Applique ``FRONTEND_LOG_RATE`` par adresse, si le limiteur est activé."""
    limiter = get_limiter()
    return func if limiter is None else limiter.limit(FRONTEND_LOG_RATE)(func)


# Endpoints
@router.get("", response_model=LogSearchResponse, dependencies=[Depends(require_admin_user)])
async def search_logs(
    request: Request,
    log_service: LogService = Depends(get_log_service),
    request_id: str = Depends(get_request_id),
    start_date: Optional[date] = Query(
        default=None,
        description="Date de début (incluse). Par défaut: 30 jours avant aujourd'hui."
    ),
    end_date: Optional[date] = Query(
        default=None,
        description="Date de fin (incluse). Par défaut: aujourd'hui."
    ),
    level: Optional[str] = Query(
        default=None,
        description="Niveau de log (DEBUG, INFO, WARNING, ERROR, CRITICAL)."
    ),
    logger_name: Optional[str] = Query(
        default=None,
        description="Nom du logger (ex: 'api.middleware')."
    ),
    request_id_filter: Optional[str] = Query(
        default=None,
        alias="request_id",
        description="ID de requête pour filtrer."
    ),
    endpoint: Optional[str] = Query(
        default=None,
        description="Endpoint API pour filtrer."
    ),
    limit: int = Query(
        default=100,
        ge=1,
        le=1000,
        description="Nombre maximum de résultats (1-1000)."
    ),
    offset: int = Query(
        default=0,
        ge=0,
        description="Nombre de résultats à ignorer (pagination)."
    )
) -> LogSearchResponse:
    """Recherche des logs selon des critères.
    
    Args:
        request: La requête HTTP.
        log_service: Service de logs (injection de dépendance).
        request_id: ID de la requête actuelle.
        start_date: Date de début.
        end_date: Date de fin.
        level: Niveau de log.
        logger_name: Nom du logger.
        request_id_filter: ID de requête pour filtrer.
        endpoint: Endpoint API.
        limit: Nombre maximum de résultats.
        offset: Offset pour pagination.
        
    Returns:
        Réponse avec logs filtrés et paginés.
    """
    try:
        logs, total = log_service.search_logs(
            start_date=start_date,
            end_date=end_date,
            level=level,
            logger_name=logger_name,
            request_id=request_id_filter,
            endpoint=endpoint,
            limit=limit,
            offset=offset
        )
        
        # Convertir les logs en modèles Pydantic
        log_entries = [LogEntry(**log) for log in logs]
        
        return LogSearchResponse(
            logs=log_entries,
            total=total,
            limit=limit,
            offset=offset
        )
    except Exception as e:
        logger.exception(f"Erreur lors de la recherche de logs (request_id: {request_id}): {e}")
        raise


@router.get("/stats", response_model=LogStatisticsResponse, dependencies=[Depends(require_admin_user)])
async def get_log_statistics(
    request: Request,
    log_service: LogService = Depends(get_log_service),
    request_id: str = Depends(get_request_id),
    start_date: Optional[date] = Query(
        default=None,
        description="Date de début (incluse). Par défaut: 30 jours avant aujourd'hui."
    ),
    end_date: Optional[date] = Query(
        default=None,
        description="Date de fin (incluse). Par défaut: aujourd'hui."
    )
) -> LogStatisticsResponse:
    """Récupère des statistiques sur les logs.
    
    Args:
        request: La requête HTTP.
        log_service: Service de logs (injection de dépendance).
        request_id: ID de la requête actuelle.
        start_date: Date de début.
        end_date: Date de fin.
        
    Returns:
        Statistiques sur les logs.
    """
    try:
        stats = log_service.get_statistics(
            start_date=start_date,
            end_date=end_date
        )
        return LogStatisticsResponse(**stats)
    except Exception as e:
        logger.exception(f"Erreur lors de la récupération des statistiques (request_id: {request_id}): {e}")
        raise


@router.get("/files", response_model=list[LogFileInfo], dependencies=[Depends(require_admin_user)])
async def list_log_files(
    request: Request,
    log_service: LogService = Depends(get_log_service),
    request_id: str = Depends(get_request_id)
) -> list[LogFileInfo]:
    """Liste les fichiers de logs disponibles.
    
    Args:
        request: La requête HTTP.
        log_service: Service de logs (injection de dépendance).
        request_id: ID de la requête actuelle.
        
    Returns:
        Liste des fichiers de logs avec leurs informations.
    """
    try:
        files = log_service.list_log_files()
        return [LogFileInfo(**file_info) for file_info in files]
    except Exception as e:
        logger.exception(f"Erreur lors de la liste des fichiers (request_id: {request_id}): {e}")
        raise


@router.post("/frontend")
@limit_frontend_logs
async def receive_frontend_log(
    request: Request,
    log_data: FrontendLogRequest,
    request_id: str = Depends(get_request_id)
) -> dict[str, str]:
    """Reçoit un log depuis le frontend et l'enregistre.
    
    Args:
        request: La requête HTTP (lue par le limiteur).
        log_data: Données du log frontend.
        request_id: ID de la requête actuelle.
        
    Returns:
        Confirmation de réception.
    """
    # Le nom vient du navigateur : préfixé, il ne se fait pas passer pour un logger du serveur.
    name = log_data.logger if log_data.logger.startswith("frontend") else f"frontend.{log_data.logger}"
    fields: dict[str, Any] = {"logger": name}
    if log_data.error:
        error_name = str(log_data.error.get("name") or "Error")[:FRONTEND_NAME_MAX_CHARS]
        fields["exception_type"] = error_name
        fields["exception"] = "\n".join(
            str(part) for part in (log_data.error.get("message"), log_data.error.get("stack")) if part
        )
    if log_data.context:
        fields["context"] = log_data.context

    logging.getLogger("frontend").log(
        logging.getLevelNamesMapping()[log_data.level],
        log_data.message,
        extra={"request_id": request_id, "extra_fields": fields},
    )
    return {
        "status": "ok",
        "message": "Log frontend enregistré",
        "request_id": request_id
    }
