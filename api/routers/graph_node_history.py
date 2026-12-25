"""Router API — prompt d'un nœud, accept / reject (historique génération)."""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, status

from api.dependencies import (
    get_config_service,
    get_llm_usage_service,
    get_request_id,
)
from api.exceptions import (
    InternalServerException,
    NotFoundException,
    ValidationException,
)
from api.schemas.graph import (
    AcceptNodeRequest,
    NodePromptResponse,
    RejectNodeRequest,
)
from services.configuration_service import ConfigurationService
from services.dialogue_path_context import build_enriched_generation_prompt
from services.llm_usage_service import LLMUsageService
from services.unity_persisted_document_io import resolve_unity_dir

logger = logging.getLogger(__name__)

router = APIRouter()


def _validate_dialogue_exists(
    dialogue_id: str,
    config_service: ConfigurationService,
    request_id: Optional[str],
) -> None:
    """Vérifie que le dialogue existe (fichier Unity). Skip si dialogue_id == 'current'."""
    if dialogue_id == "current":
        return
    fname = dialogue_id
    if ".." in fname or "/" in fname or "\\" in fname:
        raise ValidationException(
            message="Nom de fichier invalide (caractères interdits)",
            details={"dialogue_id": dialogue_id},
            request_id=request_id,
        )
    unity_dir = resolve_unity_dir(config_service, request_id)
    if not fname.endswith(".json"):
        fname = fname + ".json"
    path = unity_dir / fname
    if not path.exists():
        raise NotFoundException(
            resource_type="Dialogue Unity",
            resource_id=fname,
            request_id=request_id,
        )


from services.dialogue_dramatic_progression import DEFAULT_NODE_SCENE_INSTRUCTIONS

_DEFAULT_INSTRUCTIONS = DEFAULT_NODE_SCENE_INSTRUCTIONS


def _load_unity_nodes_from_dialogue(
    config_service: ConfigurationService,
    dialogue_id: str,
) -> list:
    """Charge la liste des nœuds Unity d'un dialogue (fichier JSON)."""
    unity_path = config_service.get_unity_dialogues_path()
    if not unity_path:
        raise ValueError("Chemin Unity non configuré")
    fname = dialogue_id if dialogue_id.endswith(".json") else dialogue_id + ".json"
    path = Path(unity_path) / fname
    if not path.exists():
        raise FileNotFoundError(f"Dialogue {dialogue_id} introuvable")
    raw = path.read_text(encoding="utf-8")
    doc = json.loads(raw)
    if isinstance(doc, list):
        return doc
    return doc.get("nodes", [])


def _reconstruct_prompt_for_node(
    config_service: ConfigurationService,
    dialogue_id: str,
    node_id: str,
    request_id: Optional[str] = None,
) -> str:
    """Reconstruit le prompt utilisateur pour un nœud à partir du document (Story 1.14)."""
    nodes = _load_unity_nodes_from_dialogue(config_service, dialogue_id)
    node = next((n for n in nodes if n.get("id") == node_id), None)
    if not node:
        raise NotFoundException(
            resource_type="Node",
            resource_id=node_id,
            request_id=request_id,
        )
    parent_node: Optional[dict] = None
    choice_text: Optional[str] = None
    for n in nodes:
        choices = n.get("choices") or []
        for c in choices:
            if c.get("targetNode") == node_id:
                parent_node = n
                choice_text = c.get("text", "")
                break
        if parent_node is not None:
            break
    if not parent_node:
        return build_enriched_generation_prompt(
            nodes=nodes,
            parent_node_id=str(node.get("id", node_id)),
            parent_speaker=str(node.get("speaker") or "PNJ"),
            parent_line=str(node.get("line") or ""),
            user_instructions=_DEFAULT_INSTRUCTIONS,
        )

    parent_id = str(parent_node.get("id", ""))
    return build_enriched_generation_prompt(
        nodes=nodes,
        parent_node_id=parent_id,
        parent_speaker=str(parent_node.get("speaker") or "PNJ"),
        parent_line=str(parent_node.get("line") or ""),
        user_instructions=_DEFAULT_INSTRUCTIONS,
        choice_text=choice_text,
    )


@router.get(
    "/prompt",
    response_model=NodePromptResponse,
    status_code=status.HTTP_200_OK,
)
async def get_node_prompt(
    dialogue_id: str,
    node_id: str,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    usage_service: Annotated[LLMUsageService, Depends(get_llm_usage_service)],
    request_id: Annotated[str, Depends(get_request_id)] = None,
    call_id: Optional[str] = None,
) -> NodePromptResponse:
    """Retourne le prompt exact ou reconstruit pour un nœud (Story 1.14).

    ``call_id`` désigne l'appel d'une option précise : plusieurs options peuvent être rangées sous
    le même nœud (ouverture), ou sous un autre que celui qui les affiche (variante). Un appel
    d'un autre dialogue compte comme absent.
    """
    try:
        _validate_dialogue_exists(dialogue_id, config_service, request_id)
    except (NotFoundException, ValidationException):
        raise
    try:
        if call_id:
            record = usage_service.repository.get_by_call_id(call_id)
            owner = (record.dialogue_id or "") if record else ""
            if owner.removesuffix(".json") != dialogue_id.removesuffix(".json"):
                record = None
        else:
            record = usage_service.repository.get_by_dialogue_and_node(dialogue_id, node_id)
    except Exception as e:
        logger.debug(
            "get_node_prompt: impossible de charger le record (dialogue_id=%s, node_id=%s): %s",
            dialogue_id,
            node_id,
            e,
        )
        record = None

    stored_prompt = getattr(record, "prompt", None) if record else None
    if stored_prompt and isinstance(stored_prompt, str) and stored_prompt.strip():
        return NodePromptResponse(
            raw_prompt=stored_prompt.strip(),
            prompt_tokens=record.prompt_tokens if record else None,
            completion_tokens=record.completion_tokens if record else None,
            timestamp=record.timestamp if record else None,
            is_historical=True,
            message="Prompt historique - contexte GDD depuis modifié",
        )

    try:
        raw_prompt = _reconstruct_prompt_for_node(
            config_service, dialogue_id, node_id, request_id=request_id
        )
    except NotFoundException:
        raise
    except FileNotFoundError as e:
        raise NotFoundException(
            resource_type="Dialogue Unity",
            resource_id=dialogue_id,
            request_id=request_id,
        ) from e
    except (ValueError, json.JSONDecodeError) as e:
        logger.warning("Erreur chargement document pour prompt (request_id: %s): %s", request_id, e)
        raise ValidationException(
            message="Document invalide ou introuvable pour la reconstruction du prompt",
            details={"error": str(e)},
            request_id=request_id,
        ) from e
    except Exception as e:
        logger.exception("Erreur GET prompt (request_id: %s)", request_id)
        raise InternalServerException(
            message="Erreur lors de la récupération du prompt",
            details={"error": str(e)},
            request_id=request_id,
        ) from e

    return NodePromptResponse(
        raw_prompt=raw_prompt,
        prompt_tokens=record.prompt_tokens if record else None,
        completion_tokens=record.completion_tokens if record else None,
        timestamp=record.timestamp if record else None,
        is_historical=False,
        message="Prompt reconstruit (contexte actuel)",
    )


@router.post(
    "/nodes/{node_id}/accept",
    status_code=status.HTTP_200_OK,
)
async def accept_node(
    node_id: str,
    request_data: AcceptNodeRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    request_id: Annotated[str, Depends(get_request_id)] = None,
):
    """Accepte un nœud généré (validation dialogue existant ; persistance côté client)."""
    try:
        _validate_dialogue_exists(
            request_data.dialogue_id, config_service, request_id
        )
        logger.info(
            "Nœud accepté: %s, dialogue: %s (request_id: %s)",
            node_id,
            request_data.dialogue_id,
            request_id,
        )
        return {"success": True, "node_id": node_id, "status": "accepted"}
    except (NotFoundException, ValidationException):
        raise
    except Exception as e:
        logger.exception("Erreur lors de l'acceptation du nœud (request_id: %s)", request_id)
        raise InternalServerException(
            message="Erreur lors de l'acceptation du nœud",
            details={"error": str(e)},
            request_id=request_id,
        )


@router.post(
    "/nodes/{node_id}/reject",
    status_code=status.HTTP_200_OK,
)
async def reject_node(
    node_id: str,
    request_data: RejectNodeRequest,
    config_service: Annotated[ConfigurationService, Depends(get_config_service)],
    request_id: Annotated[str, Depends(get_request_id)] = None,
):
    """Rejette un nœud généré (validation dialogue existant ; persistance côté client)."""
    try:
        _validate_dialogue_exists(
            request_data.dialogue_id, config_service, request_id
        )
        logger.info(
            "Nœud rejeté: %s, dialogue: %s (request_id: %s)",
            node_id,
            request_data.dialogue_id,
            request_id,
        )
        return {"success": True, "node_id": node_id, "status": "rejected"}
    except (NotFoundException, ValidationException):
        raise
    except Exception as e:
        logger.exception("Erreur lors du rejet du nœud (request_id: %s)", request_id)
        raise InternalServerException(
            message="Erreur lors du rejet du nœud",
            details={"error": str(e)},
            request_id=request_id,
        )
