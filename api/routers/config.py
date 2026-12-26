"""Configuration : modèles LLM, prompt système et chemins des templates."""
import logging
from typing import Annotated, Any, Dict, Optional
from fastapi import APIRouter, Depends, Request, status

from api.authz import require_admin_user
from api.routers.auth import get_current_user
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from api.dependencies import (
    get_config_service,
    get_request_id,
    get_llm_catalog_service,
)
from api.exceptions import InternalServerException, ValidationException, NotFoundException
from api.schemas.config import TemplateFilePathsResponse
from services.configuration_service import ConfigurationService, CONFIG_DIR
from services.llm_catalog_service import LLMCatalogService, ModelPrice

logger = logging.getLogger(__name__)

router = APIRouter(dependencies=[Depends(get_current_user)])


class LLMConfigResponse(BaseModel):
    """Réponse contenant la configuration LLM.
    
    Attributes:
        config: Configuration LLM complète.
    """
    config: dict


class LLMModelResponse(BaseModel):
    """Réponse contenant un modèle LLM.
    
    Attributes:
        model_identifier: Identifiant du modèle.
        display_name: Nom d'affichage.
        client_type: Type de client (openai, dummy, etc.).
        max_tokens: Nombre maximum de tokens.
    """
    model_identifier: str
    display_name: str
    client_type: str
    max_tokens: int


class LLMModelsListResponse(BaseModel):
    """Réponse contenant la liste des modèles LLM disponibles.
    
    Attributes:
        models: Liste des modèles.
        total: Nombre total de modèles.
    """
    models: list[LLMModelResponse]
    total: int


class LLMModelUpsertRequest(BaseModel):
    """Création / mise à jour d'un modèle LLM (admin)."""

    api_identifier: str = Field(..., min_length=1, description="Slug API (ex. aion-labs/aion-2.0)")
    display_name: str = Field(..., min_length=1)
    client_type: str = Field(default="openrouter")
    max_tokens: int = Field(default=32000, ge=256, le=1000000)
    default_temperature: float = Field(default=0.7, ge=0.0, le=2.0)
    input_price_per_1M: Optional[float] = Field(default=None, ge=0.0)
    output_price_per_1M: Optional[float] = Field(default=None, ge=0.0)
    pricing_description: Optional[str] = None


class LLMModelPatchRequest(BaseModel):
    """Patch partiel d'un modèle LLM (admin)."""

    display_name: Optional[str] = Field(default=None, min_length=1)
    max_tokens: Optional[int] = Field(default=None, ge=256, le=1000000)
    default_temperature: Optional[float] = Field(default=None, ge=0.0, le=2.0)
    input_price_per_1M: Optional[float] = Field(default=None, ge=0.0)
    output_price_per_1M: Optional[float] = Field(default=None, ge=0.0)
    pricing_description: Optional[str] = None


@router.get(
    "/llm",
    response_model=LLMConfigResponse,
    status_code=status.HTTP_200_OK
)
def get_llm_config(
    request: Request,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    request_id: Annotated[str, Depends(get_request_id)]
) -> LLMConfigResponse:
    """Récupère la configuration LLM.
    
    Args:
        request: La requête HTTP.
        config_service: Service de configuration injecté.
        request_id: ID de la requête.
        
    Returns:
        Configuration LLM.
    """
    try:
        llm_config = config_service.get_llm_config()
        return LLMConfigResponse(config=llm_config)
    except Exception as e:
        logger.exception(f"Erreur lors de la récupération de la config LLM (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la récupération de la configuration LLM",
            details={"error": str(e)},
            request_id=request_id
        )


@router.put(
    "/llm",
    response_model=LLMConfigResponse,
    status_code=status.HTTP_200_OK
)
def update_llm_config(
    config_data: dict,
    request: Request,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    request_id: Annotated[str, Depends(get_request_id)],
    _admin: Annotated[dict[str, object], Depends(require_admin_user)],
) -> LLMConfigResponse:
    """Met à jour la configuration LLM.
    
    Args:
        config_data: Nouvelles données de configuration.
        request: La requête HTTP.
        config_service: Service de configuration injecté.
        request_id: ID de la requête.
        
    Returns:
        Configuration LLM mise à jour.
    """
    try:
        current_config = config_service.get_llm_config()
        current_config.update(config_data)
        if not config_service.save_llm_config(current_config):
            raise InternalServerException(
                message="Échec de la sauvegarde de la configuration LLM",
                details={"error": "save_llm_config returned False"},
                request_id=request_id
            )
        llm_config = config_service.get_llm_config()
        return LLMConfigResponse(config=llm_config)
    except InternalServerException:
        raise
    except Exception as e:
        logger.exception(f"Erreur lors de la mise à jour de la config LLM (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la mise à jour de la configuration LLM",
            details={"error": str(e)},
            request_id=request_id
        )


@router.get(
    "/llm/models",
    response_model=LLMModelsListResponse,
    status_code=status.HTTP_200_OK
)
def list_llm_models(
    request: Request,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    request_id: Annotated[str, Depends(get_request_id)]
) -> LLMModelsListResponse:
    """Liste tous les modèles LLM disponibles.
    
    Args:
        request: La requête HTTP.
        config_service: Service de configuration injecté.
        request_id: ID de la requête.
        
    Returns:
        Liste des modèles LLM.
    """
    try:
        available_models = config_service.get_available_llm_models()
        
        model_responses = []
        for model in available_models:
            # S'assurer qu'on utilise api_identifier en priorité, puis model_identifier, mais jamais "unknown"
            api_id = model.get("api_identifier")
            model_id = model.get("model_identifier")
            # Si ni api_identifier ni model_identifier, utiliser le display_name comme fallback
            identifier = api_id or model_id
            if not identifier:
                logger.warning(f"Modèle sans identifiant trouvé: {model.get('display_name', 'Unknown')}. Utilisation du display_name comme identifiant.")
                identifier = model.get("display_name", "unknown").lower().replace(" ", "-").replace("(", "").replace(")", "")
            
            params = model.get("parameters") or {}
            max_tokens = model.get("max_tokens")
            if max_tokens is None:
                max_tokens = params.get("max_tokens")
            
            model_responses.append(
                LLMModelResponse(
                    model_identifier=identifier,
                    display_name=model.get("display_name", identifier),
                    client_type=model.get("client_type", "openai"),  # Par défaut openai pour les modèles de la config
                    max_tokens=_safe_max_tokens(max_tokens),
                )
            )
        
        return LLMModelsListResponse(
            models=model_responses,
            total=len(model_responses)
        )
    except Exception as e:
        logger.exception(f"Erreur lors de la récupération des modèles LLM (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la récupération des modèles LLM",
            details={"error": str(e)},
            request_id=request_id
        )


def _safe_max_tokens(raw: Any, default: int = 4096) -> int:
    """Convertit une valeur max_tokens en int, avec repli sûr."""
    if raw is None or raw == "":
        return default
    try:
        return int(raw)
    except (TypeError, ValueError):
        return default


def _model_to_response(model: Dict[str, Any]) -> LLMModelResponse:
    """Convertit une entrée llm_config en LLMModelResponse."""
    identifier = model.get("api_identifier") or model.get("model_identifier") or "unknown"
    params = model.get("parameters") or {}
    max_tokens = model.get("max_tokens")
    if max_tokens is None:
        max_tokens = params.get("max_tokens")
    return LLMModelResponse(
        model_identifier=str(identifier),
        display_name=str(model.get("display_name", identifier)),
        client_type=str(model.get("client_type", "openai")),
        max_tokens=_safe_max_tokens(max_tokens),
    )


def _price_from(
    body: LLMModelUpsertRequest | LLMModelPatchRequest, default_description: str
) -> ModelPrice | None:
    """Tarif demandé, ``None`` si la requête n'en porte pas (les deux prix vont ensemble)."""
    if body.input_price_per_1M is None or body.output_price_per_1M is None:
        return None
    return ModelPrice(
        input_per_1m=body.input_price_per_1M,
        output_per_1m=body.output_price_per_1M,
        description=body.pricing_description or default_description,
    )


@router.post(
    "/llm/models",
    response_model=LLMModelResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_llm_model(
    body: LLMModelUpsertRequest,
    _admin: Annotated[dict[str, object], Depends(require_admin_user)],
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    catalog: Annotated[LLMCatalogService, Depends(get_llm_catalog_service)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> LLMModelResponse:
    """Ajoute (ou remplace) un modèle LLM dans le catalogue (admin)."""
    if body.client_type != "openrouter":
        raise ValidationException(
            message="L'admin ne peut créer que des modèles client_type=openrouter.",
            details={"client_type": body.client_type},
            request_id=request_id,
        )
    entry = {
        "api_identifier": body.api_identifier.strip(),
        "display_name": body.display_name.strip(),
        "client_type": body.client_type,
        "parameters": {
            "default_temperature": body.default_temperature,
            "max_tokens": body.max_tokens,
        },
    }
    try:
        # Refuser d'écraser un modèle openai/mistral existant
        existing_models = config_service.get_available_llm_models()
        conflict = next(
            (
                m
                for m in existing_models
                if (m.get("api_identifier") or m.get("model_identifier"))
                == body.api_identifier.strip()
                and m.get("client_type") != "openrouter"
            ),
            None,
        )
        if conflict is not None:
            raise ValidationException(
                message="Impossible d'écraser un modèle OpenAI/Mistral existant.",
                details={"api_identifier": body.api_identifier},
                request_id=request_id,
            )
        if (body.input_price_per_1M is None) != (body.output_price_per_1M is None):
            raise ValidationException(
                message="input_price_per_1M et output_price_per_1M doivent être fournis ensemble.",
                details={
                    "input_price_per_1M": body.input_price_per_1M,
                    "output_price_per_1M": body.output_price_per_1M,
                },
                request_id=request_id,
            )
        saved = catalog.save_model(entry, _price_from(body, body.display_name))
        return _model_to_response(saved)
    except ValidationException:
        raise
    except ValueError as exc:
        raise ValidationException(
            message=str(exc),
            details={"error": str(exc)},
            request_id=request_id,
        ) from exc
    except OSError as exc:
        raise InternalServerException(
            message="Échec de la sauvegarde du modèle LLM",
            details={"error": str(exc)},
            request_id=request_id,
        ) from exc


@router.patch(
    "/llm/models/{api_identifier:path}",
    response_model=LLMModelResponse,
    status_code=status.HTTP_200_OK,
)
def patch_llm_model(
    api_identifier: str,
    body: LLMModelPatchRequest,
    _admin: Annotated[dict[str, object], Depends(require_admin_user)],
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    catalog: Annotated[LLMCatalogService, Depends(get_llm_catalog_service)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> LLMModelResponse:
    """Met à jour partiellement un modèle LLM (admin)."""
    models = config_service.get_available_llm_models()
    existing = next(
        (
            m
            for m in models
            if (m.get("api_identifier") or m.get("model_identifier")) == api_identifier
        ),
        None,
    )
    if existing is None:
        raise NotFoundException(
            resource_type="Modèle LLM",
            resource_id=api_identifier,
            request_id=request_id,
        )
    params = dict(existing.get("parameters") or {}) if isinstance(existing.get("parameters"), dict) else {}
    if body.display_name is not None:
        stripped_name = body.display_name.strip()
        if not stripped_name:
            raise ValidationException(
                message="display_name ne peut pas être vide.",
                details={"display_name": body.display_name},
                request_id=request_id,
            )
        existing["display_name"] = stripped_name
    if body.max_tokens is not None:
        params["max_tokens"] = body.max_tokens
    if body.default_temperature is not None:
        params["default_temperature"] = body.default_temperature
    # Ne pas écraser client_type openai/mistral via patch admin
    existing["parameters"] = params
    existing["api_identifier"] = api_identifier
    if (body.input_price_per_1M is None) != (body.output_price_per_1M is None):
        raise ValidationException(
            message="input_price_per_1M et output_price_per_1M doivent être fournis ensemble.",
            details={
                "input_price_per_1M": body.input_price_per_1M,
                "output_price_per_1M": body.output_price_per_1M,
            },
            request_id=request_id,
        )
    try:
        price = _price_from(body, existing.get("display_name", api_identifier))
        saved = catalog.save_model(
            existing, price if existing.get("client_type") == "openrouter" else None
        )
        return _model_to_response(saved)
    except OSError as exc:
        raise InternalServerException(
            message="Échec de la mise à jour du modèle LLM",
            details={"error": str(exc)},
            request_id=request_id,
        ) from exc


@router.delete(
    "/llm/models/{api_identifier:path}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_llm_model(
    api_identifier: str,
    _admin: Annotated[dict[str, object], Depends(require_admin_user)],
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    catalog: Annotated[LLMCatalogService, Depends(get_llm_catalog_service)],
    request_id: Annotated[str, Depends(get_request_id)],
) -> None:
    """Supprime un modèle LLM du catalogue (admin)."""
    models = config_service.get_available_llm_models()
    existing = next(
        (
            m
            for m in models
            if (m.get("api_identifier") or m.get("model_identifier")) == api_identifier
        ),
        None,
    )
    if existing is None:
        raise NotFoundException(
            resource_type="Modèle LLM",
            resource_id=api_identifier,
            request_id=request_id,
        )
    if existing.get("client_type") != "openrouter":
        raise ValidationException(
            message="Seuls les modèles OpenRouter peuvent être supprimés via l'admin.",
            details={"api_identifier": api_identifier, "client_type": existing.get("client_type")},
            request_id=request_id,
        )
    try:
        removed = catalog.remove_model(api_identifier)
    except OSError as exc:
        raise InternalServerException(
            message="Échec de la suppression du modèle LLM",
            details={"error": str(exc)},
            request_id=request_id,
        ) from exc
    if not removed:
        raise NotFoundException(
            resource_type="Modèle LLM",
            resource_id=api_identifier,
            request_id=request_id,
        )


@router.get(
    "/default-system-prompt",
    status_code=status.HTTP_200_OK
)
def get_default_system_prompt(
    request: Request,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    request_id: Annotated[str, Depends(get_request_id)]
) -> JSONResponse:
    """Récupère le system prompt par défaut.
    
    Args:
        request: La requête HTTP.
        config_service: Service de configuration injecté.
        request_id: ID de la requête.
        
    Returns:
        Réponse JSON contenant le prompt par défaut.
    """
    try:
        prompt = config_service.get_default_system_prompt()
        return JSONResponse(content={"prompt": prompt})
    except Exception as e:
        logger.exception(f"Erreur lors de la récupération du system prompt par défaut (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la récupération du system prompt par défaut",
            details={"error": str(e)},
            request_id=request_id
        )


@router.get(
    "/template-file-paths",
    response_model=TemplateFilePathsResponse,
    status_code=status.HTTP_200_OK
)
def get_template_file_paths(
    request: Request,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    request_id: Annotated[str, Depends(get_request_id)]
) -> TemplateFilePathsResponse:
    """Récupère les chemins des fichiers de templates pour les ouvrir dans l'éditeur.
    
    Args:
        request: La requête HTTP.
        config_service: Service de configuration injecté.
        request_id: ID de la requête.
        
    Returns:
        Chemins des fichiers de templates.
    """
    try:
        # Chemin du system prompt par défaut
        default_meta = config_service.prompts_metadata.get("system_prompts", {}).get("default", {})
        system_prompt_file = default_meta.get("file", "system_prompts/default.txt")
        system_prompt_path = str(CONFIG_DIR / system_prompt_file)
        
        # Chemins des répertoires
        scene_instructions_dir = str(CONFIG_DIR / "scene_instructions")
        author_profiles_dir = str(CONFIG_DIR / "author_profiles")
        config_dir = str(CONFIG_DIR)
        
        return TemplateFilePathsResponse(
            system_prompt_path=system_prompt_path,
            scene_instructions_dir=scene_instructions_dir,
            author_profiles_dir=author_profiles_dir,
            config_dir=config_dir
        )
    except Exception as e:
        logger.exception(f"Erreur lors de la récupération des chemins de templates (request_id: {request_id})")
        raise InternalServerException(
            message="Erreur lors de la récupération des chemins de templates",
            details={"error": str(e)},
            request_id=request_id
        )
