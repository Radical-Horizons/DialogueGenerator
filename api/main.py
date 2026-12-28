"""Point d'entrée principal de l'API REST FastAPI."""
import time

_API_MAIN_MODULE_T0 = time.perf_counter()

import os
import logging
import sys
from functools import partial
from typing import Annotated, Any
from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware as FastAPICORSMiddleware
from fastapi.responses import JSONResponse
from slowapi.errors import RateLimitExceeded
from api.middleware import (
    DatabaseReadinessMiddleware,
    LoggingMiddleware,
    RequestIDMiddleware,
)
from api.middleware.active_requests import ActiveRequestsMiddleware
from api.middleware.billable_user_context import BillableUserContextMiddleware
from api.middleware.cost_governance import CostGovernanceMiddleware, budget_check_error_response
from api.authz import deny_guest_by_default, require_admin_user
from api.exceptions import APIException, ValidationException
from core.errors import AuthorFacingError, INTERNAL_ERROR_MESSAGE
from api.config.cors_resolution import resolve_production_cors_origins
from api.middleware.rate_limiter import get_limiter, rate_limit_exception_handler
from api.app_version import APP_VERSION
from api.utils.timestamps import utc_now_iso
from constants import current_environment, is_production_environment
from services.dialogue_metadata_service import DialogueMetadataUnreadableError
from services.unity_persisted_document_io import DAMAGED_SCENE_MESSAGE
from services.repositories.cost_budget_repository import CostBudgetUnreadableError

# Charger le fichier .env en dev (éviter sous pytest pour des tests déterministes)
if "pytest" not in sys.modules:
    try:
        from dotenv import load_dotenv
        load_dotenv()
    except Exception as exc:
        logging.getLogger(__name__).warning(f"Impossible de charger .env: {exc}")

# Configuration du logging structuré
from api.utils.logging_config import setup_logging
setup_logging()

# Initialiser Sentry si configuré (doit être fait après le logging)
from api.utils.sentry_config import init_sentry
init_sentry()

# Après ``load_dotenv`` : ces modules lisent l'environnement dès leur import.
from api.startup import lifespan
from api.utils.health_check import perform_health_checks

logger = logging.getLogger(__name__)

#: Message d'un corps refusé par Pydantic ; les champs restent dans ``details``, pour les formulaires.
REFUSED_VALUE_MESSAGE = "Demande refusée : une valeur n'est pas acceptée."

# Créer le limiter global (peut être None si désactivé)
limiter = get_limiter()


_IS_PRODUCTION_ENV = is_production_environment()

# Création de l'application FastAPI
app = FastAPI(
    title="DialogueGenerator API",
    description="API REST pour la génération de dialogues IA pour jeux de rôle",
    version=APP_VERSION,
    docs_url=None if _IS_PRODUCTION_ENV else "/api/docs",
    redoc_url=None if _IS_PRODUCTION_ENV else "/api/redoc",
    openapi_url=None if _IS_PRODUCTION_ENV else "/api/openapi.json",
    dependencies=[Depends(deny_guest_by_default)],
    lifespan=partial(lifespan, import_started_at=_API_MAIN_MODULE_T0),
)
# Requête servie sans démarrage (tests) : rien n'a échoué, rien n'est chargé.
app.state.container = None
app.state.startup_failures = []
app.state.job_managers = []
app.state.active_requests = 0

# Attacher le limiter à l'app si activé (requis pour que slowapi fonctionne)
if limiter is not None:
    app.state.limiter = limiter

# Configuration CORS
cors_origins_env = os.getenv("CORS_ORIGINS", "").strip()
is_production_env = _IS_PRODUCTION_ENV

# En production : CORS_ORIGINS (CSV) prioritaire, sinon PUBLIC_ORIGIN (voir api.config.cors_resolution).
# Validé dans SecurityConfig.validate_config. allow_credentials=True interdit "*".
if is_production_env:
    cors_origins = resolve_production_cors_origins()
    cors_origin_regex = None
elif cors_origins_env:
    cors_origins = [origin.strip() for origin in cors_origins_env.split(",") if origin.strip()]
    cors_origin_regex = None
else:
    # En développement, accepter localhost et toutes les origines ngrok via regex
    # ngrok utilise des domaines *.ngrok-free.app et *.ngrok.io
    cors_origins = [
        "http://localhost:3000",
        "http://localhost:4242",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:4242",
    ]
    # Regex pour accepter toutes les URLs ngrok
    cors_origin_regex = r"https://.*\.ngrok-free\.app|https://.*\.ngrok\.io"

# Configuration du middleware CORS
cors_middleware_kwargs: dict[str, Any] = {
    "allow_credentials": True,
    "allow_methods": ["*"],
    "allow_headers": ["*"],
}
if cors_origin_regex:
    cors_middleware_kwargs["allow_origin_regex"] = cors_origin_regex
else:
    cors_middleware_kwargs["allow_origins"] = cors_origins

app.add_middleware(
    FastAPICORSMiddleware,
    **cors_middleware_kwargs
)

# Middleware personnalisés
app.add_middleware(RequestIDMiddleware)
app.add_middleware(DatabaseReadinessMiddleware)
app.add_middleware(LoggingMiddleware)
app.add_middleware(CostGovernanceMiddleware)  # Cost governance (Story 0.7)
app.add_middleware(BillableUserContextMiddleware)
app.add_middleware(ActiveRequestsMiddleware)

# Aucune réponse de l'API n'est gardée en cache, sauf les URL versionnées (images GDD)
if not is_production_env:
    from starlette.middleware.base import BaseHTTPMiddleware
    
    class DevNoCacheMiddleware(BaseHTTPMiddleware):
        """Middleware qui désactive le cache en développement pour garantir le rafraîchissement."""
        async def dispatch(self, request: Request, call_next):
            response = await call_next(request)
            # URL versionnée à cache long privé (images GDD) : son contenu ne change pas.
            from api.middleware.http_cache import declares_immutable_cache

            if declares_immutable_cache(response):
                return response
            # Ajouter des headers anti-cache pour toutes les réponses en développement
            response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0"
            response.headers["Pragma"] = "no-cache"
            response.headers["Expires"] = "0"
            return response
    
    app.add_middleware(DevNoCacheMiddleware)
    logger.info("Middleware anti-cache activé en développement")
else:
    from api.middleware.http_cache import PrivateNoStoreMiddleware

    app.add_middleware(PrivateNoStoreMiddleware)

# Métriques Prometheus (optionnel)
from api.utils.metrics import setup_prometheus_metrics
prometheus_instrumentator = setup_prometheus_metrics(app)


# Handler pour les erreurs de validation FastAPI/Pydantic
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    """Gère les erreurs de validation FastAPI/Pydantic.
    
    Transforme le format natif FastAPI en format API standardisé.
    
    Args:
        request: La requête HTTP.
        exc: L'exception de validation.
        
    Returns:
        Réponse JSON avec format d'erreur standardisé.
    """
    request_id = getattr(request.state, "request_id", "unknown")
    
    # Transformer les erreurs Pydantic en format simple : {champ: message}
    errors = exc.errors()
    details = {}
    for err in errors:
        # err["loc"] est une liste comme ("body", "field_name") ou ("query", "param")
        # On prend le dernier élément comme nom de champ
        field_path = ".".join(str(loc) for loc in err["loc"] if loc != "body" and loc != "query")
        if not field_path:
            field_path = ".".join(str(loc) for loc in err["loc"])
        details[field_path] = err["msg"]
    
    # Logger les erreurs de validation
    error_details_full = []
    for err in errors:
        error_details_full.append({
            "loc": list(err.get("loc", [])),
            "msg": err.get("msg", ""),
            "type": err.get("type", ""),
            "ctx": err.get("ctx", {})
        })
    
    logger.error(
        f"Erreur de validation Pydantic (request_id: {request_id}): "
        f"errors={error_details_full}, "
        f"path={request.url.path}"
    )
    
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": REFUSED_VALUE_MESSAGE,
                "details": details,
                "request_id": request_id
            }
        }
    )


# Handler pour les erreurs de rate limiting (seulement si le limiter est activé)
if limiter is not None:
    @app.exception_handler(RateLimitExceeded)
    async def rate_limit_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
        """Gère les erreurs de rate limiting.
        
        Args:
            request: La requête HTTP.
            exc: L'exception RateLimitExceeded.
            
        Returns:
            Réponse JSON avec erreur 429.
        """
        return await rate_limit_exception_handler(request, exc)


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException) -> JSONResponse:
    """Uniformise les ``HTTPException`` génériques avec l'enveloppe ``error``.

    Un détail en dictionnaire porte son propre ``code`` et son ``message`` ; ses autres clés
    vont dans ``details``. En production, le texte d'une erreur 500 reste au journal.
    """
    request_id = getattr(request.state, "request_id", "unknown")
    detail: Any = exc.detail
    details_body: dict[str, Any] = {}
    detail_code: Any = None
    if isinstance(detail, dict):
        details_body = dict(detail)
        detail_code = details_body.pop("code", None)
        message = details_body.pop("message", None) or "La demande a été refusée par le serveur."
        request_id = details_body.pop("request_id", request_id)
    elif isinstance(detail, list):
        message = REFUSED_VALUE_MESSAGE
        details_body = {"detail": detail}
    else:
        message = str(detail) if detail is not None else "Erreur HTTP"
    if exc.status_code == status.HTTP_500_INTERNAL_SERVER_ERROR and is_production_environment():
        logger.error("Erreur HTTP 500 (request_id: %s): %s", request_id, detail)
        message, details_body = INTERNAL_ERROR_MESSAGE, {}
    code_map = {
        401: "AUTHENTICATION_ERROR",
        403: "AUTHORIZATION_ERROR",
        404: "NOT_FOUND",
        405: "METHOD_NOT_ALLOWED",
        409: "CONFLICT",
        422: "VALIDATION_ERROR",
        429: "QUOTA_EXCEEDED",
    }
    code = detail_code or code_map.get(exc.status_code, f"HTTP_{exc.status_code}")
    return JSONResponse(
        status_code=exc.status_code,
        content={
            "error": {
                "code": code,
                "message": message,
                "details": details_body,
                "request_id": request_id,
            }
        },
    )


# Handler global d'exceptions
# ``APIException`` aussi : sinon le handler de ``HTTPException``, dont elle hérite d'abord, la prend.
@app.exception_handler(APIException)
@app.exception_handler(AuthorFacingError)
async def api_exception_handler(request: Request, exc: AuthorFacingError) -> JSONResponse:
    """Rend une erreur dont le message s'adresse à l'auteur.

    En production, le message et les détails d'une erreur interne (souvent le texte d'une
    exception Python) restent au journal ; les autres codes portent un message destiné à l'interface.

    Args:
        request: La requête HTTP.
        exc: L'erreur.
        
    Returns:
        Réponse JSON avec format d'erreur standardisé.
    """
    request_id = getattr(request.state, "request_id", "unknown")
    message, details = exc.detail, exc.details
    if exc.code == "INTERNAL_ERROR" and is_production_environment():
        logger.error("Erreur interne (request_id: %s): %s %s", exc.request_id or request_id, message, details)
        message, details = INTERNAL_ERROR_MESSAGE, {}

    return JSONResponse(
        status_code=exc.status_code,
        content={
            "error": {
                "code": exc.code,
                "message": message,
                "details": details,
                "request_id": exc.request_id or request_id
            }
        }
    )


@app.exception_handler(CostBudgetUnreadableError)
async def unreadable_budget_handler(request: Request, exc: CostBudgetUnreadableError) -> JSONResponse:
    """Budget illisible sur une route payante hors du pré-filtre : même refus que le middleware."""
    return budget_check_error_response(exc, getattr(request.state, "request_id", "unknown"))


@app.exception_handler(DialogueMetadataUnreadableError)
async def unreadable_scene_handler(
    request: Request, exc: DialogueMetadataUnreadableError
) -> JSONResponse:
    """Scène présente au fichier abîmé : l'auteur ne doit pas la croire effacée.

    Sans ``details`` : l'interface recopie sous le message ce qu'elle y trouve.
    """
    logger.warning("Scène illisible : %s (%s)", exc, exc.__cause__)
    return await api_exception_handler(
        request,
        ValidationException(message=DAMAGED_SCENE_MESSAGE),
    )


@app.exception_handler(Exception)
async def general_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Gère les exceptions non gérées.
    
    Args:
        request: La requête HTTP.
        exc: L'exception.
        
    Returns:
        Réponse JSON avec erreur générique (détails non exposés en production).
    """
    request_id = getattr(request.state, "request_id", "unknown")
    logger.exception(f"Exception non gérée (request_id: {request_id}): {exc}")
    
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "error": {
                "code": "INTERNAL_ERROR",
                "message": INTERNAL_ERROR_MESSAGE,
                "details": (
                    {} if is_production_environment() else {"type": type(exc).__name__, "message": str(exc)}
                ),
                "request_id": request_id
            }
        }
    )


def _health_response(request: Request, *, detailed: bool) -> JSONResponse:
    """État de santé de l'API : 503 si ``unhealthy``, 200 sinon, ``degraded`` compris."""
    state = request.app.state
    result = perform_health_checks(
        detailed=detailed,
        unreadable_gdd_files=(
            state.container.unreadable_gdd_files() if state.container is not None else ()
        ),
        startup_failures=state.startup_failures,
    )
    # Lu par le déploiement, qui redémarre une fois le compte à zéro.
    result["active_operations"] = state.active_requests + sum(
        manager.live_task_count() for manager in state.job_managers
    )
    if not detailed:
        result.pop("checks")
    return JSONResponse(
        status_code=(
            status.HTTP_503_SERVICE_UNAVAILABLE
            if result["status"] == "unhealthy"
            else status.HTTP_200_OK
        ),
        content={**result, "timestamp": utc_now_iso(), "service": "DialogueGenerator API"},
    )


@app.get("/health", tags=["Health"])
@app.get("/api/v1/healthcheck", tags=["Health"])  # Alias pour compatibilité avec monitoring
async def health_check(request: Request) -> JSONResponse:
    """Santé de l'API, route publique : l'état, sa raison en clair et ce qui est en cours.

    Les vérifications elles-mêmes (chemins du serveur, environnement, textes d'erreur) ne sont
    données que par ``/health/detailed``.
    """
    return _health_response(request, detailed=False)


@app.get("/health/detailed", tags=["Health"])
async def health_check_detailed(
    request: Request,
    _admin: Annotated[dict[str, object], Depends(require_admin_user)],
) -> JSONResponse:
    """Santé de l'API vérification par vérification, pour l'administrateur."""
    return _health_response(request, detailed=True)


# Inclusion des routers
from api.routers import (
    admin,
    ai_conversations,
    audit_logs,
    auth,
    config,
    context_build,
    context_entities,
    context_fields,
    context_locations,
    context_rules,
    context_select,
    context_staleness,
    context_suggestions,
    costs,
    collections,
    dialogue_batch_validation,
    dialogue_exports,
    dialogue_shares,
    dialogues,
    documents,
    exports,
    graph_cost,
    graph_expansion,
    graph_flow,
    graph_generation,
    graph_generation_stream,
    graph_node_history,
    graph_quality,
    graph_rewrite,
    graph_scene_review,
    graph_validation,
    llm_usage,
    logs,
    mechanics_flags,
    mechanics_rename,
    mechanics_systems,
    scene_lots,
    templates,
    author_profiles,
    unity_dialogues,
    user_settings,
    users,
)
from api.routers.auth import get_current_user

app.include_router(auth.router, prefix="/api/v1/auth", tags=["Authentication"])
app.include_router(users.router, prefix="/api/v1", tags=["Users"])
app.include_router(user_settings.router, prefix="/api/v1", tags=["User Settings"])
app.include_router(audit_logs.router, prefix="/api/v1", tags=["Audit Logs"])
app.include_router(admin.router, prefix="/api/v1", tags=["Admin"])
app.include_router(dialogues.router, prefix="/api/v1/dialogues", tags=["Dialogues"])
app.include_router(dialogue_exports.router, prefix="/api/v1/dialogues", tags=["Dialogues"])
app.include_router(dialogue_batch_validation.router, prefix="/api/v1/dialogues", tags=["Dialogues"])
app.include_router(collections.router, prefix="/api/v1/collections", tags=["Collections"])
app.include_router(
    ai_conversations.router,
    prefix="/api/v1/ai-conversations",
    tags=["AI Conversations"],
)
app.include_router(dialogue_shares.router, prefix="/api/v1/dialogues", tags=["Dialogue Shares"])
app.include_router(unity_dialogues.router, prefix="/api/v1/unity-dialogues", tags=["Unity Dialogues"])
app.include_router(documents.router, prefix="/api/v1/documents", tags=["Documents"])
app.include_router(config.router, prefix="/api/v1/config", tags=["Configuration"])
app.include_router(context_fields.router, prefix="/api/v1/config", tags=["Configuration"])
app.include_router(llm_usage.router, prefix="/api/v1/llm-usage", tags=["LLM Usage"])
app.include_router(exports.router, prefix="/api/v1/exports", tags=["Exports"])
app.include_router(costs.router, prefix="/api/v1/costs", tags=["Cost Governance"])
app.include_router(logs.router)

# Routers pour vocabulaire et guides narratifs
from api.routers import vocabulary, narrative_guides
app.include_router(vocabulary.router)
app.include_router(narrative_guides.router)

# Router pour les mechanics (flags in-game)
app.include_router(mechanics_flags.router)
app.include_router(mechanics_systems.router)
app.include_router(mechanics_rename.router)

from api.routers import scene_backups

app.include_router(scene_backups.router)

# Routers éditeur de graphe (Story 4.14 — split api/routers/graph.py)
_GRAPH_ROUTER_MODULES = (
    graph_generation,
    graph_expansion,
    graph_cost,
    graph_validation,
    graph_quality,
    graph_flow,
    graph_node_history,
    graph_rewrite,
    graph_scene_review,
    scene_lots,
)
for _graph_mod in _GRAPH_ROUTER_MODULES:
    app.include_router(
        _graph_mod.router,
        prefix="/api/v1/unity-dialogues/graph",
        tags=["Graph Editor"],
        dependencies=[Depends(get_current_user)],
    )

# Génération diffusée du graphe (story 20.11) : hors de la boucle ci-dessus, car le flux SSE
# s'authentifie par ``sse_token`` (EventSource n'envoie pas de Bearer) ; POST et annulation
# portent eux-mêmes ``get_current_user``.
app.include_router(
    graph_generation_stream.router,
    prefix="/api/v1/unity-dialogues/graph",
    tags=["Graph Editor"],
)

# Routers contexte GDD (split api/routers/context.py).
# ``context_locations`` en tête : il porte à la fois les chemins statiques
# ``/locations/regions``, ``/locations/scene/...`` et le paramétré ``/locations/{name}``,
# dont l'ordre relatif conditionne la résolution FastAPI.
_CONTEXT_ROUTER_MODULES = (
    context_locations,
    context_entities,
    context_build,
    context_suggestions,
    context_rules,
    context_staleness,
    context_select,
)
for _context_mod in _CONTEXT_ROUTER_MODULES:
    app.include_router(
        _context_mod.router,
        prefix="/api/v1/context",
        tags=["Context"],
    )

# Router pour les règles de validation (Story 4.10) — persistance disque : même auth que le graphe
from api.routers import validation_rules
app.include_router(
    validation_rules.router,
    prefix="/api/v1",
    tags=["Validation Rules"],
    dependencies=[Depends(get_current_user)],
)


# Router pour les templates custom de génération (Story 6.1.1)
app.include_router(templates.router, prefix="/api/v1/templates", tags=["Templates"])
app.include_router(
    author_profiles.router,
    prefix="/api/v1/author-profiles",
    tags=["Author profiles"],
)

from api.routers import gdd_notion_sync

app.include_router(gdd_notion_sync.router)

from api.routers import gdd_fiches

app.include_router(gdd_fiches.router)

from api.routers import gdd_images

app.include_router(gdd_images.router)

from api.routers import help as help_guides

app.include_router(help_guides.router)

# Servir le frontend statique si le dossier dist existe (APRÈS les routes API)
# Fonctionne en production ET en development si le frontend est buildé
try:
    from fastapi.staticfiles import StaticFiles
    from pathlib import Path
    
    # Chemin vers le dossier dist du frontend
    frontend_dist = Path(__file__).parent.parent / "frontend" / "dist"
    
    if frontend_dist.exists():
        app.mount("/", StaticFiles(directory=str(frontend_dist), html=True), name="static")
        logger.info(f"Frontend statique monté depuis: {frontend_dist} (mode: {current_environment()})")
    else:
        logger.warning(f"Dossier frontend/dist introuvable: {frontend_dist}")
        logger.info("Le frontend ne sera pas servi. Builder le frontend avec 'npm run deploy:build' pour l'activer.")
except ImportError:
    logger.warning("StaticFiles non disponible, le frontend ne sera pas servi")
except Exception as e:
    logger.error(f"Erreur lors du montage du frontend statique: {e}")


if __name__ == "__main__":
    import uvicorn
    from pathlib import Path
    
    # ⚠️ AVERTISSEMENT : Pour le développement, utiliser 'npm run dev' à la racine du projet
    # Ce script lance uniquement le backend. Pour lancer backend + frontend ensemble, utiliser 'npm run dev'
    # L'ouverture automatique du navigateur est désactivée
    # Le script dev.js gère l'ouverture du navigateur pour le frontend
    
    # Désactiver le reload automatique si RELOAD=false dans l'environnement
    # Par défaut, reload=True en développement pour recharger automatiquement
    enable_reload = os.getenv("RELOAD", "true").lower() not in ("false", "0", "no", "off")
    
    # Configuration du reload pour éviter les redémarrages trop fréquents
    reload_config: dict[str, Any] = {}
    if enable_reload:
        # Limiter la surveillance aux dossiers pertinents (évite les redémarrages
        # lors de modifications dans frontend/, tests/, docs/, etc.)
        project_root = Path(__file__).parent.parent
        reload_dirs = [
            # Inclure la racine pour capter les modules "top-level" (ex: prompt_engine.py)
            # tout en excluant explicitement les dossiers bruyants ci-dessous.
            str(project_root),
            str(project_root / "api"),
            str(project_root / "services"),
            str(project_root / "core"),
            str(project_root / "domain"),
        ]
        # Vérifier que les dossiers existent
        reload_dirs = [d for d in reload_dirs if Path(d).exists()]
        
        reload_config = {
            "reload": True,
            "reload_dirs": reload_dirs,
            # Garder un reload rapide mais éviter les redémarrages liés aux assets non-Python.
            # Uvicorn (watchfiles) gère les patterns glob ici.
            "reload_includes": ["*.py"],
            "reload_excludes": [
                "frontend/*",
                "node_modules/*",
                "tests/*",
                "docs/*",
                "Assets/*",
                "data/*",
                "*.log",
                "*.txt",
                "*.json",
                "*.yarn",
            ],
            "reload_delay": 1.0,  # Délai de 1 seconde pour éviter les redémarrages trop fréquents
        }
    else:
        reload_config = {"reload": False}
    
    uvicorn.run(
        "api.main:app",
        host="0.0.0.0",
        port=int(os.getenv("API_PORT", "4242")),
        log_level="info",
        **reload_config
    )

