"""Router API : règles de validation anti-context-dropping (Story 4.10).

Routes :
  GET  /api/v1/validation/rules/context-dropping  → règles persistées (ou défauts)
  PUT  /api/v1/validation/rules/context-dropping  → sauvegarder nouvelles règles
"""
from __future__ import annotations

import logging
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status

from api.authz import require_admin_user
from api.dependencies import get_cd_rules_service
from models.validation_rules import ContextDroppingRulesSchema
from services.context_dropping_rules_service import ContextDroppingRulesService

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/validation/rules",
    tags=["validation-rules"],
)


@router.get(
    "/context-dropping",
    response_model=ContextDroppingRulesSchema,
    status_code=status.HTTP_200_OK,
    summary="Obtenir les règles de détection anti-context-dropping",
)
def get_context_dropping_rules(
    cd_rules_service: Annotated[ContextDroppingRulesService, Depends(get_cd_rules_service)],
) -> ContextDroppingRulesSchema:
    """Retourne les règles persistées, ou les défauts documentés si le fichier est absent.

    Ne retourne jamais 500 opaque : JSON invalide → 422 avec message explicite.
    """
    try:
        return cd_rules_service.get_rules()
    except ValueError as exc:
        logger.warning("Fichier de règles corrompu : %s", exc)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Règles illisibles sur le serveur. Prévenir l'administrateur.",
        ) from exc


@router.put(
    "/context-dropping",
    response_model=ContextDroppingRulesSchema,
    status_code=status.HTTP_200_OK,
    summary="Sauvegarder les règles de détection anti-context-dropping (administrateur)",
    dependencies=[Depends(require_admin_user)],
)
def put_context_dropping_rules(
    body: ContextDroppingRulesSchema,
    cd_rules_service: Annotated[ContextDroppingRulesService, Depends(get_cd_rules_service)],
) -> ContextDroppingRulesSchema:
    """Remplace les règles persistées par les nouvelles valeurs.

    Erreur de schéma → 422 automatique (Pydantic).
    Erreur d'écriture → 422 avec message explicite.
    """
    try:
        return cd_rules_service.save_rules(body)
    except (ValueError, OSError) as exc:
        logger.error("Impossible de sauvegarder les règles : %s", exc)
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Règles non enregistrées. Réessayer.",
        ) from exc
