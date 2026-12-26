"""Service de journalisation métier des exports Unity (Story 5.6 / FR54).

Persiste les tentatives d'export réelles (succès et échec) dans
``data/logs/exports/YYYY-MM-DD.json`` — distinct des logs observabilité FastAPI.
"""
from __future__ import annotations

import json
import logging
import threading
import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Callable, Dict, List, Literal, Optional

from constants import resolve_logs_dir
from services.atomic_io import write_text_atomic
from services.llm_usage_service import LLMUsageService

logger = logging.getLogger(__name__)

# Commun aux instances : deux exports simultanés relisent puis réécrivent le même fichier du jour.
_WRITE_LOCK = threading.Lock()

ExportStatus = Literal["success", "failure"]


@dataclass
class ExportLogListResult:
    """Résultat agrégé de consultation des logs export."""

    entries: List[Dict[str, Any]]
    total_count: int
    success_count: int
    failure_count: int


def _default_logs_dir() -> Path:
    """Répertoire dédié aux logs export métier, sous le dossier de logs commun."""
    return resolve_logs_dir() / "exports"


def _read_daily_entries(log_file: Path) -> List[Dict[str, Any]]:
    """Lit un fichier journalier ; retourne liste vide si absent ou corrompu."""
    if not log_file.is_file():
        return []
    try:
        raw = log_file.read_text(encoding="utf-8").strip()
        if not raw:
            return []
        data = json.loads(raw)
        if not isinstance(data, list):
            logger.warning("Format invalide dans %s — ignoré", log_file)
            return []
        return [e for e in data if isinstance(e, dict)]
    except (json.JSONDecodeError, OSError) as exc:
        logger.warning("Lecture logs export ignorée pour %s: %s", log_file, exc)
        return []


def build_export_log_metadata(
    *,
    dialogue_id: str,
    file_size_bytes: Optional[int],
    errors: List[str],
    warnings_gdd: List[Dict[str, Any]],
    llm_usage_service: Optional[LLMUsageService] = None,
) -> Dict[str, Any]:
    """Construit une entrée du journal : un export sans erreur est parti, les autres non.

    Args:
        dialogue_id: Identifiant dialogue (stem sans ``.json``).
        file_size_bytes: Taille du fichier livré, ou ``None`` si refusé.
        errors: Ce qui a empêché l'export ; vide s'il est parti.
        warnings_gdd: Avertissements validateur export non bloquants.
        llm_usage_service: Service coûts LLM pour snapshot ``cost_eur``.

    Returns:
        Dictionnaire prêt à persister.
    """
    cost_eur: Optional[float] = None
    if llm_usage_service is not None:
        costs = llm_usage_service.get_dialogue_costs(dialogue_id)
        if costs.get("node_count", 0) > 0 or costs.get("total_cost_eur", 0.0) > 0:
            cost_eur = float(costs["total_cost_eur"])

    return {
        "id": str(uuid.uuid4()),
        "timestamp": datetime.now().astimezone().isoformat(),
        "dialogue_id": dialogue_id,
        "filename": f"{dialogue_id}.json",
        "export_status": "failure" if errors else "success",
        "validation_status": "invalid" if errors else "valid",
        "cost_eur": cost_eur,
        "file_size_bytes": file_size_bytes,
        "errors": errors,
        "warnings_gdd": warnings_gdd,
        "source": "batch",
    }


class ExportLogService:
    """Persiste et consulte les logs métier d'export Unity."""

    def __init__(self, logs_dir: Optional[Path] = None) -> None:
        """Initialise le service avec répertoire logs optionnel (tests).

        Args:
            logs_dir: Chemin ``data/logs/exports`` ou override test.
        """
        self._logs_dir = logs_dir or _default_logs_dir()

    @property
    def logs_dir(self) -> Path:
        """Répertoire des fichiers journaliers export."""
        return self._logs_dir

    def log_export(self, entry: Dict[str, Any]) -> None:
        """Append une entrée au fichier journalier du jour.

        Args:
            entry: Payload métadonnées (voir ``build_export_log_metadata``).
        """
        day_key = date.today().isoformat()
        log_file = self._logs_dir / f"{day_key}.json"
        with _WRITE_LOCK:
            entries = _read_daily_entries(log_file)
            entries.append(entry)
            # Un lot écrit une entrée par document : pas d'attente du disque à chacune.
            write_text_atomic(
                log_file, json.dumps(entries, ensure_ascii=False, indent=2), fsync=False
            )
        logger.info(
            "Export log %s dialogue=%s file=%s",
            entry.get("export_status"),
            entry.get("dialogue_id"),
            entry.get("filename"),
        )

    def rename_dialogue(self, dialogue_id: str, new_name: str) -> int:
        """Range les exports d'une scène sous un autre nom ; rend le nombre d'entrées renommées."""
        renamed = 0
        with _WRITE_LOCK:
            for log_file in sorted(self._logs_dir.glob("*.json")):
                entries = _read_daily_entries(log_file)
                targets = [e for e in entries if e.get("dialogue_id") == dialogue_id]
                if not targets:
                    continue
                for entry in targets:
                    entry["dialogue_id"] = new_name
                write_text_atomic(log_file, json.dumps(entries, ensure_ascii=False, indent=2))
                renamed += len(targets)
        return renamed

    def list_exports(
        self,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        status: Optional[ExportStatus] = None,
        is_shown: Optional[Callable[[str], bool]] = None,
    ) -> ExportLogListResult:
        """Liste les entrées export sur une plage de dates, tri récent → ancien.

        Args:
            start_date: Date début inclusive (défaut : 30 jours).
            end_date: Date fin inclusive (défaut : aujourd'hui).
            status: Filtre ``success`` ou ``failure`` (omit = tous).
            is_shown: Dit si le lecteur voit les exports d'une scène ; interrogé une fois par scène
                (omis = toutes).

        Returns:
            Entrées filtrées et compteurs agrégés.
        """
        if end_date is None:
            end_date = date.today()
        if start_date is None:
            start_date = end_date - timedelta(days=30)

        if start_date > end_date:
            start_date, end_date = end_date, start_date

        collected: List[Dict[str, Any]] = []
        current = start_date
        while current <= end_date:
            log_file = self._logs_dir / f"{current.isoformat()}.json"
            collected.extend(_read_daily_entries(log_file))
            current += timedelta(days=1)

        if status is not None:
            collected = [e for e in collected if e.get("export_status") == status]

        if is_shown is not None:
            shown = {name for name in {str(e.get("dialogue_id")) for e in collected} if is_shown(name)}
            collected = [e for e in collected if str(e.get("dialogue_id")) in shown]

        collected.sort(key=lambda e: str(e.get("timestamp", "")), reverse=True)

        success_count = sum(1 for e in collected if e.get("export_status") == "success")
        failure_count = sum(1 for e in collected if e.get("export_status") == "failure")

        return ExportLogListResult(
            entries=collected,
            total_count=len(collected),
            success_count=success_count,
            failure_count=failure_count,
        )
