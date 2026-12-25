"""Suivi d'usage et scènes réels pour les tests d'API, dans un dossier temporaire."""
from __future__ import annotations

from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List

from fastapi.testclient import TestClient

from models.llm_usage import LLMUsageRecord
from services.document_persistence_service import DocumentPersistenceService
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_service import LLMUsageService
from services.repositories.llm_usage_repository import FileLLMUsageRepository
from services.repositories.sqlite.connection import DatabaseConnection
from services.repositories.sqlite.dialogues_index_repository import DialoguesIndexRepository

USAGE = "/api/v1/llm-usage"
NOON = datetime(2026, 12, 10, 12, 0, tzinfo=UTC)
PERIOD = {"start_date": "2026-12-01", "end_date": "2026-12-20"}


def usage_user(user_id: str) -> Dict[str, object]:
    """Compte écrivain de l'équipe."""
    return {"id": user_id, "username": user_id, "role": "writer", "is_active": True}


class Usage:
    """Suivi d'usage et scènes réels, dans un dossier temporaire."""

    def __init__(self, client: TestClient, tmp_path: Path, database: DatabaseConnection) -> None:
        self.client = client
        self.storage = tmp_path / "usage"
        self.repository = FileLLMUsageRepository(storage_dir=str(self.storage))
        self.service = LLMUsageService(self.repository, LLMPricingService())
        self.scenes = tmp_path / "Dialogue"
        self.scenes.mkdir()
        self.journals = tmp_path / "Journal"
        self.persistence = DocumentPersistenceService(DialoguesIndexRepository(database))
        self.reader = usage_user("auteur-a")
        self._count = 0

    def call(self, duration_ms: int = 1000, *, minutes: float = 0, **extra: Any) -> LLMUsageRecord:
        """Inscrit un appel réussi, ``minutes`` après midi."""
        self._count += 1
        values: Dict[str, Any] = {
            "request_id": f"r{self._count}",
            "call_id": f"c{self._count}",
            "timestamp": NOON + timedelta(minutes=minutes),
            "model_name": "modele-a",
            "prompt_tokens": 90,
            "completion_tokens": 10,
            "total_tokens": 100,
            "estimated_cost": 0.01,
            "duration_ms": duration_ms,
            "success": True,
            "endpoint": "unknown",
            "action": "continuation",
            "billable_user_id": "auteur-a",
        }
        record = LLMUsageRecord(**{**values, **extra})
        self.repository.save(record)
        return record

    def scene(self, scene_id: str, title: str, *nodes: Dict[str, Any], owner: str = "auteur-a") -> None:
        """Écrit une scène par la vraie autorité de persistance."""
        self.persistence.write_document(
            self.scenes,
            scene_id,
            {"schemaVersion": "1.2.0", "title": title, "nodes": list(nodes)},
            1,
            usage_user(owner),
        )

    def journal(self, scene_id: str, node_id: str, *options: Dict[str, Any], shown: int = 0) -> None:
        """Écrit les options d'une réplique au journal d'édition, comme `setReplyState` du front."""
        source = {"kind": "continuation", "parentNodeId": "p", "choiceKey": "choice_0", "outcome": None, "speaker": "PNJ"}
        entry = {"variants": {"source": source, "options": list(options), "shown": shown}}
        self.persistence.write_edit_journal(
            self.scenes, self.journals, scene_id, {"entries": {node_id: entry}}, 1, self.reader
        )

    def history(self, **params: Any) -> Dict[str, Any]:
        """Page de l'historique."""
        response = self.client.get(f"{USAGE}/history", params={**PERIOD, **params})
        assert response.status_code == 200, response.text
        return response.json()

    def statistics(self, **params: Any) -> Dict[str, Any]:
        """Chiffres de la période."""
        response = self.client.get(f"{USAGE}/statistics", params={**PERIOD, **params})
        assert response.status_code == 200, response.text
        return response.json()

    def export(self, **params: Any) -> bytes:
        """Fichier CSV, à l'octet."""
        response = self.client.get(f"{USAGE}/export", params={**PERIOD, **params})
        assert response.status_code == 200, response.text
        return response.content

    def replies(self) -> List[Any]:
        """Réplique de chaque appel, du plus ancien au plus récent."""
        return [r["reply"] for r in self.history(sort="date_asc")["records"]]


def node(node_id: str, **extra: Any) -> Dict[str, Any]:
    """Réplique d'une scène."""
    return {"id": node_id, "speaker": "PNJ", "line": "Bonjour.", **extra}


def option(record: LLMUsageRecord, line: str) -> Dict[str, Any]:
    """Option d'une réplique (`ReplyOption` du front)."""
    return {
        "title": "Accueil",
        "line": line,
        "choices": [],
        "instructions": "Suite",
        "costUsd": 0.01,
        "durationMs": 1000,
        "callId": record.call_id,
        "model": "modele-a",
        "received": {"line": line, "choices": {}},
    }
