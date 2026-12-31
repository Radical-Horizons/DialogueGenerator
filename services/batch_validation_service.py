"""Validation batch de dialogues Unity (Story 8.8 / FR87)."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Literal, Optional

from services.configuration_service import ConfigurationService
from services.document_id_validation import validate_document_id
from services.graph_conversion_service import GraphConversionService
from services.graph_validation_service import GraphValidationService
from services.unity_export_rendering import render_persisted_export
from services.unity_persisted_document_io import (
    DAMAGED_SCENE_MESSAGE,
    UNREADABLE_SCENE_MESSAGE,
    ScenesFolderUnavailableError,
    read_document_blob,
    resolve_unity_dir,
)

logger = logging.getLogger(__name__)

BatchItemStatus = Literal["valid", "invalid", "skipped", "cancelled", "denied"]
IssueSource = Literal["graph", "schema"]

BATCH_VALIDATE_JOB_MIN = 20

#: Constats du graphe que l'export fait lui-même : une scène a le même verdict seule et dans un lot.
_JUDGED_BY_EXPORT = frozenset({"broken_reference", "missing_dialogue_text", "missing_start"})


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


class BatchValidationService:
    """Orchestre graphe + schéma Unity pour un ou plusieurs dialogues."""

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
        """Valide un dialogue accessible ou renvoie denied/skipped.

        Raises:
            ScenesFolderUnavailableError: Panne du serveur, pas un défaut de cette scène.
        """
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
            resolved_id = validate_document_id(document_id)
        except ValueError:
            return not_validated("skipped", "invalid_document_id", "Nom de scène invalide.")
        if not access_allowed:
            return not_validated("denied", "access_denied", "Droits insuffisants sur cette scène.")
        try:
            document = read_document_blob(resolve_unity_dir(self._config), resolved_id)
        except ScenesFolderUnavailableError:
            raise
        except FileNotFoundError:
            return not_validated("skipped", "not_found", "Scène introuvable : elle a été supprimée ou renommée.")
        except Exception as exc:  # noqa: BLE001 — isolé par item
            logger.warning("Lecture batch-validate échouée pour %s: %s", document_id, exc)
            message = DAMAGED_SCENE_MESSAGE if isinstance(exc, ValueError) else UNREADABLE_SCENE_MESSAGE
            return not_validated("skipped", "read_error", message)

        issues = [
            *self._graph_issues(resolved_id, document),
            *self._schema_issues(resolved_id),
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
                    message="Les liens de cette scène n'ont pas pu être vérifiés. Réessayer.",
                    severity="error",
                    source="graph",
                )
            ]
        return [
            _reported(found.to_dict(), severity="error", source="graph", default_type="graph_error")
            for found in result.errors
            if found.type not in _JUDGED_BY_EXPORT
        ] + [
            _reported(found.to_dict(), severity="warning", source="graph", default_type="graph_warning")
            for found in result.warnings
        ]

    def _schema_issues(self, document_id: str) -> list[BatchValidationIssue]:
        """Constats de l'export Unity ; une panne en est un."""
        try:
            result = render_persisted_export(self._config, document_id).validation
        except ScenesFolderUnavailableError:
            raise
        except FileNotFoundError:
            return [
                BatchValidationIssue(
                    type="schema_not_found",
                    message="Scène introuvable : elle a été supprimée ou renommée.",
                    severity="error",
                    source="schema",
                )
            ]
        except Exception as exc:  # noqa: BLE001
            logger.warning("Validation schéma batch échouée pour %s: %s", document_id, exc)
            return [
                BatchValidationIssue(
                    type="schema_validation_failed",
                    message="L'export de cette scène n'a pas pu être vérifié. Réessayer.",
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
