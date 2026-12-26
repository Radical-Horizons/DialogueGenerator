"""Validation batch de dialogues Unity (Story 8.8 / FR87)."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Literal, Optional

from services.configuration_service import ConfigurationService
from services.graph_conversion_service import GraphConversionService
from services.graph_validation_service import GraphValidationService
from services.lore_contradiction_validator import (
    LoreGddFact,
    validate_explicit_lore_contradictions,
)
from services.unity_export_rendering import render_persisted_export
from services.unity_persisted_document_io import (
    read_document_blob,
    resolve_unity_dir,
    safe_document_id,
)

logger = logging.getLogger(__name__)

BatchItemStatus = Literal["valid", "invalid", "skipped", "cancelled", "denied"]
IssueSource = Literal["graph", "schema", "lore"]

BATCH_VALIDATE_JOB_MIN = 20


@dataclass
class BatchValidationIssue:
    """Erreur ou avertissement agrégé pour un dialogue."""

    type: str
    message: str
    severity: Literal["error", "warning"]
    source: IssueSource
    node_id: Optional[str] = None


@dataclass
class BatchValidationItem:
    """Résultat de validation pour un document."""

    document_id: str
    status: BatchItemStatus
    issues: list[BatchValidationIssue] = field(default_factory=list)
    validated_at: str = ""


@dataclass
class BatchValidationReport:
    """Rapport complet d'un lot de validation."""

    items: list[BatchValidationItem]
    cancelled: bool = False
    started_at: str = ""
    finished_at: str = ""


def _reported(
    payload: dict[str, Any], *, severity: Literal["error", "warning"], source: IssueSource, default_type: str
) -> BatchValidationIssue:
    """Constat rendu par un validateur, à la forme du rapport."""
    return BatchValidationIssue(
        type=str(payload.get("type") or default_type),
        message=str(payload.get("message") or ""),
        severity=severity,
        source=source,
        node_id=payload.get("node_id"),
    )


def _now_iso() -> str:
    """Horodatage UTC ISO-8601."""
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _persisted_lore_facts(document: dict[str, Any]) -> Optional[list[LoreGddFact]]:
    """Faits du GDD gardés avec la scène, ou ``None`` si elle ne porte aucun contexte."""
    nested = document.get("generation_context")
    holders = [document, nested] if isinstance(nested, dict) else [document]
    selections: dict[str, Any] = next(
        (h["context_selections"] for h in holders if isinstance(h.get("context_selections"), dict)), {}
    )
    raw_facts: list[Any] = next(
        (h["gdd_lore_facts"] for h in holders if isinstance(h.get("gdd_lore_facts"), list)), []
    )
    facts = [
        LoreGddFact(
            entity_name=str(entry.get("entity_name") or entry.get("entity")),
            category=str(entry.get("category") or "Personnages"),
            gdd_path=str(entry.get("gdd_path") or entry.get("path") or ""),
            vitality=entry["vitality"],
        )
        for entry in raw_facts
        if isinstance(entry, dict)
        and (entry.get("entity_name") or entry.get("entity"))
        and entry.get("vitality") in ("alive", "dead")
    ]
    return facts if facts or any(selections.values()) else None


class BatchValidationService:
    """Orchestre graphe + schéma Unity + lore pour un ou plusieurs dialogues."""

    def __init__(
        self,
        *,
        config_service: ConfigurationService,
        graph_validation_service: Optional[GraphValidationService] = None,
    ) -> None:
        """Injecte la config et le validateur de graphe."""
        self._config = config_service
        self._graph_validator = graph_validation_service or GraphValidationService()

    def validate_one(
        self,
        document_id: str,
        *,
        access_allowed: bool,
    ) -> BatchValidationItem:
        """Valide un dialogue accessible ou renvoie denied/skipped."""
        validated_at = _now_iso()

        def not_validated(
            status: BatchItemStatus, issue_type: str, message: str
        ) -> BatchValidationItem:
            issue = BatchValidationIssue(
                type=issue_type, message=message, severity="error", source="graph"
            )
            return BatchValidationItem(
                document_id=document_id, status=status, issues=[issue], validated_at=validated_at
            )

        try:
            document_id = safe_document_id(document_id)
        except ValueError:
            return not_validated("skipped", "invalid_document_id", "Identifiant de dialogue invalide")
        if not access_allowed:
            return not_validated("denied", "access_denied", "Dialogue inaccessible")
        try:
            document = read_document_blob(resolve_unity_dir(self._config), document_id)
        except FileNotFoundError:
            return not_validated("skipped", "not_found", "Dialogue introuvable sur le disque")
        except Exception as exc:  # noqa: BLE001 — isolé par item
            logger.warning("Lecture batch-validate échouée pour %s: %s", document_id, exc)
            return not_validated("skipped", "read_error", f"Lecture impossible: {exc}")

        issues = [
            *self._graph_issues(document_id, document),
            *self._schema_issues(document_id),
            *self._lore_issues(document_id, document),
        ]
        has_errors = any(issue.severity == "error" for issue in issues)
        return BatchValidationItem(
            document_id=document_id,
            status="invalid" if has_errors else "valid",
            issues=issues,
            validated_at=validated_at,
        )

    def _graph_issues(
        self, document_id: str, document: dict[str, Any]
    ) -> list[BatchValidationIssue]:
        """Constats du validateur de graphe ; une panne en est un."""
        try:
            nodes, edges = GraphConversionService.unity_json_to_graph(
                json.dumps(document.get("nodes"), ensure_ascii=False)
            )
            result = self._graph_validator.validate_graph(nodes, edges)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Validation graphe batch échouée pour %s: %s", document_id, exc)
            return [
                BatchValidationIssue(
                    type="graph_validation_failed",
                    message=f"Échec validation graphe: {exc}",
                    severity="error",
                    source="graph",
                )
            ]
        return [
            _reported(found.to_dict(), severity="error", source="graph", default_type="graph_error")
            for found in result.errors
        ] + [
            _reported(found.to_dict(), severity="warning", source="graph", default_type="graph_warning")
            for found in result.warnings
        ]

    def _schema_issues(self, document_id: str) -> list[BatchValidationIssue]:
        """Constats de l'export Unity ; une panne en est un."""
        try:
            result = render_persisted_export(self._config, document_id).validation
        except FileNotFoundError:
            return [
                BatchValidationIssue(
                    type="schema_not_found",
                    message="Document absent pour validation schéma",
                    severity="error",
                    source="schema",
                )
            ]
        except Exception as exc:  # noqa: BLE001
            logger.warning("Validation schéma batch échouée pour %s: %s", document_id, exc)
            return [
                BatchValidationIssue(
                    type="schema_validation_failed",
                    message=f"Échec validation schéma: {exc}",
                    severity="error",
                    source="schema",
                )
            ]
        by_severity: dict[Literal["error", "warning"], list[dict[str, Any]]] = {
            "error": result.errors_structured,
            "warning": result.warnings,
        }
        return [
            BatchValidationIssue(
                type=f"schema_{severity}",
                message=issue["message"],
                severity=severity,
                source="schema",
                node_id=issue.get("node_id"),
            )
            for severity, found in by_severity.items()
            for issue in found
        ]

    def _lore_issues(
        self, document_id: str, document: dict[str, Any]
    ) -> list[BatchValidationIssue]:
        """Contradictions avec les faits que porte la scène ; une panne n'est qu'un avertissement."""
        facts = _persisted_lore_facts(document)
        if facts is None:
            return [
                BatchValidationIssue(
                    type="lore_not_applicable",
                    message="lore non applicable",
                    severity="warning",
                    source="lore",
                )
            ]
        try:
            nodes, edges = GraphConversionService.unity_json_to_graph(
                json.dumps(document.get("nodes"), ensure_ascii=False)
            )
            _valid, errors, warnings, *_rest = validate_explicit_lore_contradictions(
                nodes, edges, facts
            )
        except Exception as exc:  # noqa: BLE001
            logger.warning("Validation lore batch échouée pour %s: %s", document_id, exc)
            return [
                BatchValidationIssue(
                    type="lore_validation_failed",
                    message=f"Échec validation lore: {exc}",
                    severity="warning",
                    source="lore",
                )
            ]
        return [
            _reported(
                found, severity="error", source="lore", default_type="lore_contradiction_explicit"
            )
            for found in errors
        ] + [
            _reported(found, severity="warning", source="lore", default_type="lore_warning")
            for found in warnings
        ]

    def validate_batch(
        self,
        document_ids: list[str],
        *,
        can_access: Callable[[str], bool],
        should_cancel: Optional[Callable[[], bool]] = None,
        on_progress: Optional[Callable[[int, int, BatchValidationItem], None]] = None,
        on_item: Optional[Callable[[BatchValidationItem], None]] = None,
    ) -> BatchValidationReport:
        """Valide une liste de dialogues séquentiellement.

        ``on_item`` reçoit chaque résultat dès qu'il est connu (point de reprise).
        """
        started_at = _now_iso()
        items: list[BatchValidationItem] = []
        cancelled = False
        total = len(document_ids)

        for index, document_id in enumerate(document_ids):
            if should_cancel and should_cancel():
                cancelled = True
                for remaining in document_ids[index:]:
                    items.append(
                        BatchValidationItem(
                            document_id=remaining,
                            status="cancelled",
                            validated_at=_now_iso(),
                        )
                    )
                break

            try:
                allowed = can_access(document_id)
            except Exception:  # noqa: BLE001
                allowed = False
            item = self.validate_one(document_id, access_allowed=allowed)
            items.append(item)
            if on_item:
                on_item(item)
            if on_progress:
                on_progress(index + 1, total, item)

        return BatchValidationReport(
            items=items,
            cancelled=cancelled,
            started_at=started_at,
            finished_at=_now_iso(),
        )
