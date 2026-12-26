"""Helpers partagés entre les modules routers du graphe (Story 4.14)."""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import random
from typing import Any, Iterable, Mapping, Optional

from fastapi import status

from api.exceptions import APIException, ValidationException
from api.middleware.billable_user_context import get_billable_user_id
from core.context.context_builder import ContextBuilder
from factories.llm_factory import UnknownLLMModelError, create_llm_client_with_configured_fallback
from services.configuration_service import ConfigurationService
from services.cost_governance_service import CostGovernanceService
from services.document_id_validation import validate_document_id
from services.document_persistence_service import (
    DialogueAccessDeniedError,
    DocumentPersistenceService,
)
from services.llm_usage_service import LLMUsageService
from services.scene_dramatis import (
    SceneDramatis,
    enrich_context_selections_for_scene,
    resolve_scene_dramatis,
    place_scene_selections,
)

logger = logging.getLogger(__name__)


async def require_generation_rights(
    persistence_service: DocumentPersistenceService,
    current_user: Mapping[str, object],
    dialogue_id: Optional[str],
    request_id: Optional[str],
) -> None:
    """Refuse, avant tout appel facturé, de générer dans le dialogue d'un autre.

    Un graphe jamais enregistré n'a pas de propriétaire : sans identifiant, ou sous un nom
    encore inconnu, la génération reste permise.

    Raises:
        APIException: 403 ``dialogue_access_denied``.
    """
    if not dialogue_id:
        return

    def _check() -> None:
        document_id = validate_document_id(dialogue_id)
        if persistence_service.is_registered(document_id):
            persistence_service.require_edit(document_id, current_user)

    try:
        await asyncio.to_thread(_check)
    except (ValueError, DialogueAccessDeniedError) as exc:
        raise APIException(
            status_code=status.HTTP_403_FORBIDDEN,
            code="dialogue_access_denied",
            message="Génération refusée : ce dialogue ne vous est pas ouvert en écriture.",
            request_id=request_id,
        ) from exc


async def require_dialogue_edit(
    persistence_service: DocumentPersistenceService,
    current_user: Mapping[str, object],
    dialogue_id: str,
    request_id: Optional[str],
    *,
    message: str,
) -> None:
    """Refuse un appel facturé sur un dialogue que l'auteur ne peut pas écrire.

    Contrairement à :func:`require_generation_rights`, le dialogue doit être enregistré.

    Raises:
        APIException: 403 ``dialogue_access_denied``, avec ``message``.
    """
    try:
        document_id = validate_document_id(dialogue_id)
        await asyncio.to_thread(persistence_service.require_edit, document_id, current_user)
    except (ValueError, DialogueAccessDeniedError) as exc:
        raise APIException(
            status_code=status.HTTP_403_FORBIDDEN,
            code="dialogue_access_denied",
            message=message,
            request_id=request_id,
        ) from exc


def raise_if_over_budget(
    cost_service: CostGovernanceService,
    estimated_cost: float,
    request_id: Optional[str],
    **details: object,
) -> None:
    """Refuse, avant tout appel facturé, une demande qui dépasse le budget mensuel.

    Args:
        cost_service: Service de budget.
        estimated_cost: Coût estimé de toute la demande, en USD.
        request_id: Identifiant de la requête.
        **details: Précisions ajoutées à l'erreur (nombre d'appels, de parents…).

    Raises:
        APIException: 429 ``QUOTA_EXCEEDED``.
    """
    budget_check = cost_service.check_budget(
        user_id=get_billable_user_id(),
        estimated_cost=estimated_cost,
    )
    if budget_check["allowed"]:
        return
    raise APIException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        code="QUOTA_EXCEEDED",
        message=budget_check.get("warning") or "Monthly quota reached",
        details={
            "percentage": budget_check["percentage"],
            "estimated_cost": estimated_cost,
            **details,
        },
        request_id=request_id,
    )


def resolve_and_enrich_graph_context(
    context_selections: dict,
    *,
    player_character_id: Optional[str] = None,
    npc_speaker_id: Optional[str] = None,
    context_builder: Optional[Any] = None,
) -> tuple[SceneDramatis, dict]:
    """Résout PJ/PNJ et enrichit le contexte GDD pour la génération graphe.

    Le lieu de la fiche est rangé en région + sous-lieu (:func:`~services.scene_dramatis.place_scene_selections`).

    La fiche figurante tirée au hasard dépend de la scène (sélection, PNJ, PJ) et non plus
    de l'appel : tous les nœuds d'un dialogue partagent le même contexte, donc le même
    début de prompt, que le cache du fournisseur relit au lieu de le refacturer. Les fiches gardées
    par l'auteur n'entrent pas dans ce tirage : les garder ne change pas le figurant.
    """
    character_catalog = None
    if context_builder is not None:
        character_catalog = context_builder.get_characters_names()
        context_selections = place_scene_selections(context_selections, context_builder)
    dramatis = resolve_scene_dramatis(
        player_character_id=player_character_id,
        npc_speaker_id=npc_speaker_id,
        context_selections=context_selections,
    )
    drawn_from = {key: value for key, value in context_selections.items() if key != "gdd_search"}
    scene_key = json.dumps(
        [drawn_from, dramatis.npc_speaker_id, dramatis.player_character_id],
        sort_keys=True,
        ensure_ascii=False,
        default=str,
    )
    enriched = enrich_context_selections_for_scene(
        context_selections,
        dramatis,
        character_catalog=character_catalog,
        random_excerpt_count=1,
        rng=random.Random(hashlib.sha256(scene_key.encode("utf-8")).hexdigest()),
    )
    enriched_dict = enriched.model_dump() if hasattr(enriched, "model_dump") else dict(enriched)
    return dramatis, enriched_dict


def fingerprint_for_selections_safe(
    context_builder: ContextBuilder,
    selections: dict,
) -> Optional[str]:
    """Empreinte des fiches GDD sélectionnées ; None si vide ou erreur.

    Prend la sélection brute du front : c'est elle que le nœud garde en snapshot et que le
    contrôle de péremption reprend, pas le contexte enrichi pour la génération.
    """
    if not selections:
        return None
    try:
        from services.gdd_context_fingerprint import compute_gdd_content_fingerprint

        return compute_gdd_content_fingerprint(context_builder, selections)
    except Exception as exc:
        logger.warning("Empreinte contexte GDD omise: %s", exc)
        return None


def create_llm_client_for_router(
    model_identifier: str,
    config_service: ConfigurationService,
    usage_service: LLMUsageService,
    request_id: Optional[str],
    endpoint: Optional[str] = None,
) -> Any:
    """Instancie le client LLM avec chaîne de fallback si configurée.

    Délègue à :func:`factories.llm_factory.create_llm_client_with_configured_fallback`.

    Args:
        model_identifier: Identifiant du modèle principal demandé.
        config_service: Service de configuration.
        usage_service: Service de suivi d'usage.
        request_id: ID de la requête pour le logging.
        endpoint: Libellé d'usage optionnel (ex. templates_ab_test).

    Returns:
        Client LLM prêt à l'emploi (avec ou sans fallback).

    Raises:
        ValidationException: Modèle retiré du catalogue (422 ``LLM_MODEL_UNKNOWN``).
    """
    try:
        return create_llm_client_with_configured_fallback(
            model_identifier,
            config_service,
            usage_service,
            request_id,
            endpoint=endpoint,
        )
    except UnknownLLMModelError as exc:
        raise ValidationException(
            message=str(exc),
            request_id=request_id,
            code="LLM_MODEL_UNKNOWN",
        ) from exc


def apply_max_completion_tokens(llm_client: Any, max_completion_tokens: Optional[int]) -> None:
    """Applique la longueur maximale des Réglages, comme ``UnityDialogueOrchestrator``.

    Absent = défaut du client (``llm_config.json``). Un client sans ``max_tokens`` l'ignore.

    Args:
        llm_client: Client issu de :func:`create_llm_client_for_router`.
        max_completion_tokens: Plafond de tokens de la réponse, ``None`` pour le défaut.
    """
    if max_completion_tokens is None or not hasattr(llm_client, "max_tokens"):
        return
    llm_client.max_tokens = max_completion_tokens


def apply_reasoning_effort(llm_client: Any, reasoning_effort: Optional[str]) -> None:
    """Applique le niveau de raisonnement demandé, comme ``UnityDialogueOrchestrator``.

    Absent = défaut du modèle. Un client sans raisonnement (Mistral, factice) l'ignore.

    Args:
        llm_client: Client issu de :func:`create_llm_client_for_router`.
        reasoning_effort: Niveau demandé par la session, ``None`` pour le défaut.
    """
    if reasoning_effort is None or not hasattr(llm_client, "reasoning_effort"):
        return
    llm_client.reasoning_effort = reasoning_effort


def nodes_of_unity_json(json_content: str) -> list[dict[str, Any]]:
    """Nœuds d'une réponse Unity JSON (liste, ``{"nodes": [...]}`` ou nœud seul) ; ``[]`` si illisible."""
    try:
        parsed = json.loads(json_content)
    except (TypeError, ValueError):
        logger.warning("Réponse Unity JSON illisible : aucun nœud à annoter")
        return []
    if isinstance(parsed, dict):
        parsed = parsed.get("nodes", [parsed])
    if not isinstance(parsed, list):
        return []
    return [node for node in parsed if isinstance(node, dict)]


def annotate_opening_nodes(
    usage_service: LLMUsageService,
    persistence_service: DocumentPersistenceService,
    current_user: Mapping[str, object],
    provenance: Mapping[str, str],
    json_content: str,
    dialogue_id: str,
) -> list[str]:
    """Annote le record d'usage du nœud créé par la page Générer (réplique d'ouverture).

    Même règle que :func:`annotate_generated_nodes` (droit d'édition exigé) ; bloquante,
    à appeler via ``asyncio.to_thread``.

    Args:
        usage_service: Suivi d'usage.
        persistence_service: Autorité d'accès aux dialogues.
        current_user: Auteur de la génération.
        provenance: Table ``node_id → call_id`` de la génération.
        json_content: ``json_content`` de la réponse ``GenerateUnityDialogueResponse``.
        dialogue_id: Dialogue auquel rattacher le record.

    Returns:
        Les ``call_id`` annotés.
    """
    return annotate_generated_nodes(
        usage_service,
        persistence_service,
        current_user,
        provenance,
        nodes_of_unity_json(json_content),
        dialogue_id,
        compute_relevance=True,
    )


def annotate_generated_nodes(
    usage_service: LLMUsageService,
    persistence_service: DocumentPersistenceService,
    current_user: Mapping[str, object],
    provenance: Mapping[str, str],
    nodes: Iterable[Any],
    dialogue_id: str,
    *,
    template_id: Optional[str] = None,
    template_name: Optional[str] = None,
    compute_relevance: bool = False,
) -> list[str]:
    """Annote le record LLM de chaque nœud renvoyé avec le dialogue et le nœud final.

    ``provenance`` vient de :func:`services.llm_call_provenance.collect_node_provenance` :
    chaque nœud est annoté sur l'appel qui l'a produit, jamais sur un autre appel de la
    même requête. Un nœud sans appel connu (client sans suivi d'usage) est ignoré.

    L'annotation n'a lieu que si l'utilisateur peut **éditer** le dialogue visé : le record
    annoté devient la génération qu'une conversation IA rejoue (instructions comprises),
    un tiers ne doit pas pouvoir en planter une dans le dialogue d'un autre. Refus ou
    identifiant invalide : rien n'est annoté (warning), la génération reste servie.

    Fonction bloquante (fichiers d'usage, SQLite) : l'appeler via ``asyncio.to_thread``.

    Args:
        usage_service: Service de suivi d'usage.
        persistence_service: Autorité d'accès aux dialogues.
        current_user: Utilisateur qui a demandé la génération.
        provenance: Table ``node_id généré → call_id``.
        nodes: Nœuds renvoyés au client (dicts Unity ou objets avec ``id``).
        dialogue_id: Dialogue auquel rattacher les records, tel que reçu par la route.
        template_id: Template appliqué, optionnel.
        template_name: Nom snapshoté du template, optionnel.
        compute_relevance: Calcule aussi la pertinence de contexte des appels annotés.

    Returns:
        Les ``call_id`` annotés, dans l'ordre des nœuds.
    """
    try:
        try:
            document_id = validate_document_id(dialogue_id)
            persistence_service.require_edit(document_id, current_user)
        except (ValueError, DialogueAccessDeniedError) as exc:
            logger.warning(
                "Annotation des nœuds générés ignorée pour le dialogue %r : %s",
                dialogue_id,
                exc,
            )
            return []

        annotations: list[tuple[str, str]] = []
        for node in nodes:
            raw_id = node.get("id") if isinstance(node, Mapping) else getattr(node, "id", None)
            if not raw_id:
                continue
            generated_id = str(raw_id)
            call_id = provenance.get(generated_id)
            if not call_id:
                continue
            annotations.append((call_id, generated_id))

        annotated = usage_service.annotate_calls(
            annotations,
            dialogue_id,
            template_id=template_id,
            template_name=template_name,
        )
        if compute_relevance and annotated:
            usage_service.compute_and_persist_context_relevance_many(annotated)
        return annotated
    except Exception:
        logger.exception(
            "Annotation des nœuds générés en échec pour le dialogue %r (génération servie)",
            dialogue_id,
        )
        return []
