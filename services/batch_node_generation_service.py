"""Génération batch depuis plusieurs nœuds parents (Story 8.9 / FR88)."""

from __future__ import annotations

import asyncio
import inspect
import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Dict, List, Literal, Optional, Union

from core.llm.llm_client import ILLMClient
from services.gdd_context_fingerprint import NotedGddContext
from services.generation_stream import describe_generation_error
from services.graph_choice_slots import NothingToGenerateError, count_open_slots
from services.graph_node_orchestrator import GenerationResult, GraphNodeOrchestrator
from services.prompt_settings import PromptSettings
from services.unity_node_validation_service import ChoicesMode

logger = logging.getLogger(__name__)

BatchParentStatus = Literal["ok", "error", "skipped", "cancelled"]

BATCH_GENERATE_JOB_MIN = 10
BATCH_GENERATE_HARD_MAX = 100


def _now_iso() -> str:
    """Horodatage UTC ISO-8601."""
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _count_free_choices(parent_node_content: Dict[str, Any]) -> int:
    """Nombre de choix ayant quelque chose à écrire — base du compteur j/k."""
    choices = parent_node_content.get("choices") or []
    return sum(1 for c in choices if isinstance(c, dict) and count_open_slots(c))


@dataclass
class BatchParentInput:
    """Spécification d'un parent à traiter."""

    parent_node_id: str
    parent_node_content: Dict[str, Any]
    context_selections: Dict[str, Any]
    user_instructions: str = ""
    npc_speaker_id: Optional[str] = None
    player_character_id: Optional[str] = None


EnrichContextFn = Callable[[BatchParentInput, Dict[str, Any]], Dict[str, Any]]
CancelCallback = Callable[[], bool]
ProgressCallback = Callable[[int, int, str], None]


@dataclass
class BatchParentResult:
    """Résultat de génération pour un nœud parent."""

    parent_node_id: str
    status: BatchParentStatus
    nodes: List[Dict[str, Any]] = field(default_factory=list)
    suggested_connections: List[Dict[str, Any]] = field(default_factory=list)
    error: Optional[str] = None
    warning: Optional[str] = None
    generated_choices_count: Optional[int] = None
    connected_choices_count: Optional[int] = None
    failed_choices_count: Optional[int] = None
    total_choices_count: Optional[int] = None
    context_gdd_content_fingerprint: Optional[str] = None
    context_gdd_selections: Optional[Dict[str, Any]] = None


# Peut être une coroutine : elle est alors attendue avant le parent suivant.
ItemCallback = Callable[[BatchParentResult], Union[None, Awaitable[None]]]


@dataclass
class BatchNodeGenerationReport:
    """Rapport complet d'un lot de génération multi-parents."""

    items: List[BatchParentResult]
    cancelled: bool = False
    started_at: str = ""
    finished_at: str = ""

    @property
    def ok_count(self) -> int:
        """Nombre de parents traités avec succès."""
        return sum(1 for item in self.items if item.status == "ok")

    @property
    def error_count(self) -> int:
        """Nombre de parents en erreur."""
        return sum(1 for item in self.items if item.status == "error")

    @property
    def skipped_count(self) -> int:
        """Nombre de parents ignorés / annulés."""
        return sum(
            1 for item in self.items if item.status in ("skipped", "cancelled")
        )

    @property
    def total_nodes_generated(self) -> int:
        """Somme des nœuds générés sur les parents OK."""
        return sum(len(item.nodes) for item in self.items if item.status == "ok")


def _result_from_generation(
    parent_node_id: str,
    result: GenerationResult,
    *,
    noted: Optional[NotedGddContext] = None,
) -> BatchParentResult:
    """Mappe un ``GenerationResult`` vers un item de rapport."""
    connections: List[Dict[str, Any]] = []
    for conn in result.suggested_connections:
        if isinstance(conn, dict):
            connections.append(dict(conn))
        else:
            connections.append(
                {
                    "from": getattr(conn, "from_node", None)
                    or getattr(conn, "from", None),
                    "to": getattr(conn, "to_node", None) or getattr(conn, "to", None),
                    "via_choice_index": getattr(conn, "via_choice_index", None),
                    "connection_type": getattr(conn, "connection_type", "choice"),
                }
            )
    return BatchParentResult(
        parent_node_id=parent_node_id,
        status="ok",
        nodes=list(result.nodes or []),
        suggested_connections=connections,
        generated_choices_count=result.generated_choices_count,
        connected_choices_count=result.connected_choices_count,
        failed_choices_count=result.failed_choices_count,
        total_choices_count=result.total_choices_count,
        warning=" ".join(result.warnings) or None,
        context_gdd_content_fingerprint=noted.fingerprint if noted else None,
        context_gdd_selections=noted.selections if noted else None,
    )


def _is_skip_error(exc: ValueError) -> bool:
    """Vrai si le parent n'avait rien à écrire : il est passé, pas en échec."""
    return isinstance(exc, NothingToGenerateError)


class BatchNodeGenerationService:
    """Orchestre la génération ``generate_all_choices`` sur N parents séquentiels."""

    def __init__(
        self,
        orchestrator: Optional[GraphNodeOrchestrator] = None,
    ) -> None:
        """Initialise le service avec un orchestrateur de nœuds."""
        self._orchestrator = orchestrator or GraphNodeOrchestrator()

    async def generate_batch(
        self,
        parents: List[BatchParentInput],
        *,
        llm_client: ILLMClient,
        dialogue_nodes: Optional[List[Dict[str, Any]]] = None,
        system_prompt_override: Optional[str] = None,
        max_choices: Optional[int] = None,
        choices_mode: Optional[ChoicesMode] = None,
        enrich_context: Optional[EnrichContextFn] = None,
        note_context: Optional[
            Callable[[Dict[str, Any]], Optional[NotedGddContext]]
        ] = None,
        should_cancel: Optional[CancelCallback] = None,
        on_progress: Optional[ProgressCallback] = None,
        on_item: Optional[ItemCallback] = None,
        label_offset: int = 0,
        label_total: Optional[int] = None,
        narrative_tags: Optional[List[str]] = None,
        author_profile: Optional[str] = None,
        max_context_tokens: Optional[int] = None,
        game_rules: Optional[str] = None,
        prompt_settings: Optional[PromptSettings] = None,
    ) -> BatchNodeGenerationReport:
        """Génère séquentiellement pour chaque parent (échec partiel toléré).

        Args:
            parents: Liste des parents (≥ 1 ; le seuil job est géré par le router).
            llm_client: Client LLM déjà configuré.
            dialogue_nodes: Snapshot graphe pour le chemin ancêtre.
            system_prompt_override: Surcharge optionnelle du system prompt.
            max_choices: Plafond de choix enfants.
            choices_mode: ``free`` ou ``capped``.
            enrich_context: Enrichissement scène (dramatis) par parent.
            note_context: Fiches GDD à noter sur les nœuds et leur empreinte, tirées de la
                sélection brute.
            should_cancel: Callback d'annulation entre parents.
            on_progress: ``(current, total, detail)`` après chaque parent.
            on_item: Point de reprise, appelé avec le résultat de chaque parent
                traité — c'est ce qui rend un lot interrompu reprenable. Une coroutine
                est attendue avant de passer au parent suivant.
            label_offset: Parents déjà acquis lors d'une reprise : décale le
                « Nœud n/N » affiché pour suivre le lot complet.
            label_total: Taille du lot complet affichée (défaut : ``len(parents)``).
            narrative_tags: Tons de la scène, communs à tous les parents.
            author_profile: Directives d'auteur de la scène, communes à tous les parents.
            max_context_tokens: Budget de contexte de la fiche de scène (absent = AUTO).
            game_rules: Règles du jeu des Réglages, communes à tous les parents.
            prompt_settings: Champs, organisation, vocabulaire et guides des Réglages.

        Returns:
            Rapport agrégé (items par parent + compteurs).
        """
        started = _now_iso()
        items: List[BatchParentResult] = []
        total = len(parents)
        shown_total = label_total if label_total is not None else total
        cancelled = False

        for index, parent in enumerate(parents):
            if should_cancel and should_cancel():
                cancelled = True
                for remaining in parents[index:]:
                    items.append(
                        BatchParentResult(
                            parent_node_id=remaining.parent_node_id,
                            status="cancelled",
                            warning="Annulé avant traitement",
                        )
                    )
                break

            free_choices = _count_free_choices(parent.parent_node_content)
            shown = f"Réplique {index + 1 + label_offset}/{shown_total}"
            detail = f"{shown} — 0/{free_choices}" if free_choices > 0 else shown
            if on_progress:
                on_progress(index, total, detail)

            def _choice_progress(completed: int, choice_total: int) -> None:
                if on_progress:
                    on_progress(
                        index,
                        total,
                        f"{shown} — {completed}/{choice_total}",
                    )

            try:
                raw_ctx = dict(parent.context_selections or {})
                enriched = (
                    enrich_context(parent, raw_ctx) if enrich_context else raw_ctx
                )
                result = await self._orchestrator.generate(
                    llm_client=llm_client,
                    parent_node_id=parent.parent_node_id,
                    parent_node_content=parent.parent_node_content,
                    user_instructions=parent.user_instructions or None,
                    context_selections=enriched,
                    system_prompt_override=system_prompt_override,
                    max_choices=max_choices,
                    generate_all_choices=True,
                    dialogue_nodes=dialogue_nodes,
                    player_character_id=parent.player_character_id,
                    choices_mode=choices_mode,
                    progress_callback=_choice_progress if on_progress else None,
                    narrative_tags=narrative_tags,
                    author_profile=author_profile,
                    max_context_tokens=max_context_tokens,
                    game_rules=game_rules,
                    prompt_settings=prompt_settings,
                )
                noted = (
                    await asyncio.to_thread(note_context, raw_ctx) if note_context else None
                )
                items.append(
                    _result_from_generation(parent.parent_node_id, result, noted=noted)
                )
            except ValueError as exc:
                message = describe_generation_error(exc)[0]
                if _is_skip_error(exc):
                    items.append(
                        BatchParentResult(
                            parent_node_id=parent.parent_node_id,
                            status="skipped",
                            warning=message,
                        )
                    )
                else:
                    logger.warning(
                        "Échec génération batch parent %s: %s",
                        parent.parent_node_id,
                        exc,
                    )
                    items.append(
                        BatchParentResult(
                            parent_node_id=parent.parent_node_id,
                            status="error",
                            error=message,
                        )
                    )
            except Exception as exc:  # noqa: BLE001 — isole l'échec d'un parent
                logger.exception(
                    "Erreur inattendue génération batch parent %s",
                    parent.parent_node_id,
                )
                items.append(
                    BatchParentResult(
                        parent_node_id=parent.parent_node_id,
                        status="error",
                        error=describe_generation_error(exc)[0],
                    )
                )

            if on_item:
                outcome = on_item(items[-1])
                if inspect.isawaitable(outcome):
                    await outcome
            if on_progress:
                on_progress(index + 1, total, f"{shown} terminée")

        return BatchNodeGenerationReport(
            items=items,
            cancelled=cancelled,
            started_at=started,
            finished_at=_now_iso(),
        )
