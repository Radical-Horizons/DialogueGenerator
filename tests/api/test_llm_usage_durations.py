"""Chiffres et historique d'usage : filtres, tri, état de chaque réplique (story 13.1, matrice)."""
from __future__ import annotations

import json
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any, Dict, Iterator, List
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import (
    get_config_service,
    get_document_persistence_service,
    get_llm_usage_service,
)
from api.main import app
from api.routers.auth import get_current_user
from models.llm_usage import REWRITE_SPAN_ENDPOINT, SELECT_CONTEXT_ENDPOINT, LLMUsageRecord
from services.configuration_service import ConfigurationService
from services.document_persistence_service import DialogueAccessDeniedError, DocumentPersistenceService
from services.llm_pricing_service import LLMPricingService
from services.llm_usage_service import LLMUsageService
from services.repositories.llm_usage_repository import FileLLMUsageRepository, LLMUsageCostLine
from services.repositories.sqlite.connection import DatabaseConnection
from services.repositories.sqlite.dialogues_index_repository import DialoguesIndexRepository

USAGE = "/api/v1/llm-usage"
NOON = datetime(2026, 12, 10, 12, 0, tzinfo=UTC)
PERIOD = {"start_date": "2026-12-01", "end_date": "2026-12-20"}


def _user(user_id: str) -> Dict[str, object]:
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
        self.reader = _user("auteur-a")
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
            _user(owner),
        )

    def journal(self, scene_id: str, node_id: str, *options: Dict[str, Any], shown: int = 0) -> None:
        """Écrit les options d'une réplique au journal d'édition, comme `setReplyState` du front."""
        source = {"kind": "continuation", "parentNodeId": "p", "choiceKey": "choice_0", "outcome": None, "speaker": "PNJ"}
        entry = {"variants": {"source": source, "options": list(options), "shown": shown}}
        self.persistence.write_edit_journal(
            self.scenes, self.journals, scene_id, {"entries": {node_id: entry}}, 1, self.reader
        )

    def history(self, **params: Any) -> Dict[str, Any]:
        response = self.client.get(f"{USAGE}/history", params={**PERIOD, **params})
        assert response.status_code == 200, response.text
        return response.json()

    def statistics(self, **params: Any) -> Dict[str, Any]:
        response = self.client.get(f"{USAGE}/statistics", params={**PERIOD, **params})
        assert response.status_code == 200, response.text
        return response.json()

    def replies(self) -> List[Any]:
        """Réplique de chaque appel, du plus ancien au plus récent."""
        return [r["reply"] for r in self.history(sort="date_asc")["records"]]


@pytest.fixture
def usage(client: TestClient, tmp_path: Path, isolated_app_database: DatabaseConnection) -> Iterator[Usage]:
    """Deux comptes, aucun appel ni scène."""
    for user_id in ("auteur-a", "auteur-b"):
        isolated_app_database.execute(
            """
            INSERT INTO users(id, username, role, is_active, created_at, updated_at)
            VALUES (?, ?, 'writer', 1, datetime('now'), datetime('now'))
            """,
            (user_id, user_id),
        )
    state = Usage(client, tmp_path, isolated_app_database)
    config = MagicMock(spec=ConfigurationService)
    config.get_unity_dialogues_path.return_value = state.scenes
    config.get_unity_journal_path.return_value = state.journals
    app.dependency_overrides[get_llm_usage_service] = lambda: state.service
    app.dependency_overrides[get_document_persistence_service] = lambda: state.persistence
    app.dependency_overrides[get_config_service] = lambda: config
    app.dependency_overrides[get_current_user] = lambda: state.reader
    try:
        yield state
    finally:
        for dependency in (
            get_llm_usage_service,
            get_document_persistence_service,
            get_config_service,
            get_current_user,
        ):
            app.dependency_overrides.pop(dependency, None)


def _node(node_id: str, **extra: Any) -> Dict[str, Any]:
    return {"id": node_id, "speaker": "PNJ", "line": "Bonjour.", **extra}


def _option(record: LLMUsageRecord, line: str) -> Dict[str, Any]:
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


@pytest.mark.p1
def test_chiffres_et_groupes(usage: Usage) -> None:
    """Mêmes appels dans les chiffres, les groupes et l'historique."""
    for index in range(1, 21):
        usage.call(index * 100, minutes=index)
    usage.call(5000, minutes=30, action="variant", model_name="modele-b")
    usage.call(60_000, minutes=31, success=False, error_message="délai dépassé")
    usage.call(70_000, minutes=32, success=False, interrupted=True)
    for turn in range(3):
        usage.call(
            1000,
            minutes=40 + turn,
            request_id="recherche",
            endpoint=SELECT_CONTEXT_ENDPOINT,
            action="context_search",
        )

    stats = usage.statistics()
    assert stats["calls_count"] == 24 == usage.history()["total"]
    assert (stats["success_count"], stats["error_count"], stats["interrupted_count"]) == (22, 1, 1)
    assert stats["total_cost"] == pytest.approx(0.26)
    assert stats["median_duration_ms"] == 1150
    assert stats["p95_duration_ms"] == 3000
    assert [(g["label"], g["calls_count"], g["median_duration_ms"], g["p95_duration_ms"]) for g in stats["by_action"]] == [
        ("Suite", 22, 1050, 1900),
        ("Recherche de fiches", 1, 3000, None),
        ("Variante", 1, 5000, None),
    ]
    assert [(g["label"], g["calls_count"]) for g in stats["by_model"]] == [("modele-a", 23), ("modele-b", 1)]


@pytest.mark.p1
def test_tri_par_duree_sur_toute_la_periode(usage: Usage) -> None:
    """Le tri précède la pagination : la première page porte les plus longs de la période."""
    for index, duration in enumerate((300, 900, 100, 700, 500)):
        usage.call(duration, minutes=index)
    first = usage.history(sort="duration_desc", page_size=2)
    last = usage.history(sort="duration_desc", page_size=2, page=3)
    assert [r["duration_ms"] for r in first["records"]] == [900, 700]
    assert [r["duration_ms"] for r in last["records"]] == [100]
    assert (first["total"], first["total_pages"]) == (5, 3)
    assert [r["duration_ms"] for r in usage.history(sort="duration_asc", page_size=2)["records"]] == [100, 300]
    assert [r["duration_ms"] for r in usage.history()["records"]] == [500, 700, 100, 900, 300]
    assert usage.client.get(f"{USAGE}/history", params={"sort": "cost"}).status_code == 422


def test_page_de_plus_de_cent_lignes(usage: Usage) -> None:
    """``page_size=200`` rend bien 200 lignes, comme le nombre de pages l'annonce."""
    usage.repository.get_cost_lines = lambda *_: [  # type: ignore[method-assign]
        LLMUsageCostLine.from_record(
            LLMUsageRecord(
                request_id=f"r{i}", timestamp=NOON, model_name="modele-a", prompt_tokens=1, completion_tokens=1,
                total_tokens=2, estimated_cost=0.0, duration_ms=1, success=True, endpoint="unknown",
            )
        )
        for i in range(250)
    ]
    first, second = usage.history(page_size=200), usage.history(page_size=200, page=2)
    assert (len(first["records"]), len(second["records"]), first["total_pages"]) == (200, 50, 2)


@pytest.mark.p1
def test_filtre_par_compte(usage: Usage) -> None:
    """Le filtre porte sur tout ; les choix proposés restent ceux de la période."""
    usage.call(100, minutes=1)
    usage.call(200, minutes=2, billable_user_id="auteur-b", model_name="modele-b")
    usage.call(300, minutes=3, billable_user_id=None, action=None)
    usage.call(400, minutes=4, billable_user_id="default_user", action=None, endpoint=REWRITE_SPAN_ENDPOINT)

    stats = usage.statistics(account="auteur-b")
    assert (stats["calls_count"], stats["median_duration_ms"]) == (1, 200)
    assert [g["label"] for g in stats["by_model"]] == ["modele-b"]
    assert [r["account_label"] for r in usage.history(account="auteur-b")["records"]] == ["auteur-b"]
    assert [a["label"] for a in stats["accounts"]] == ["auteur-a", "auteur-b", "Autre"]
    assert stats["models"] == ["modele-a", "modele-b"]

    unknown = stats["accounts"][-1]["value"]
    records = usage.history(account=unknown, sort="date_asc")["records"]
    assert [(r["account_label"], r["action_label"]) for r in records] == [("Autre", "Autre"), ("Autre", "Réécriture")]

    empty = usage.statistics(account="personne")
    assert (empty["calls_count"], empty["median_duration_ms"], empty["by_action"]) == (0, None, [])
    assert usage.history(account="personne")["total_pages"] == 0


@pytest.mark.p1
def test_etat_de_chaque_replique(usage: Usage) -> None:
    """Présente, supprimée, scène supprimée, sans réplique, option non gardée."""
    usage.scene("lac", "Le passeur", _node("n1", title="Le prix"), _node("n2", line="Une très longue phrase " * 9))
    for minute, link in enumerate(
        (
            {"dialogue_id": "lac", "node_id": "n1"},
            {"dialogue_id": "lac.json", "node_id": "n2"},
            {"dialogue_id": "lac", "node_id": "supprimee"},
            {"dialogue_id": "scene-supprimee", "node_id": "n1"},
            {"dialogue_id": "../dehors", "node_id": "n1"},
            {},
        )
    ):
        usage.call(minutes=minute, **link)

    replies = usage.replies()
    assert replies[0] == {
        "state": "present",
        "dialogue_id": "lac",
        "node_id": "n1",
        "scene_title": "Le passeur",
        "node_title": "Le prix",
    }
    assert replies[1]["state"] == "present" and replies[1]["dialogue_id"] == "lac"
    assert len(replies[1]["node_title"]) <= 50
    missing = {"state": "missing", "dialogue_id": None, "node_id": None, "scene_title": None, "node_title": None}
    assert replies[2:5] == [missing] * 3
    assert replies[5] is None


@pytest.mark.p1
def test_option_non_gardee(usage: Usage) -> None:
    """La réplique garde son identifiant : seul l'appel de l'option gardée y mène encore."""
    usage.scene("lac", "Le passeur", _node("n1"))
    link = {"dialogue_id": "lac", "node_id": "n1"}
    usage.call(minutes=1, **link)
    usage.call(minutes=2, action="variant", dialogue_id="lac", node_id="node-variante-ecartee")
    usage.call(minutes=3, action="variant", option_rank=3, option_count=3, **link)
    usage.call(minutes=4, endpoint=REWRITE_SPAN_ENDPOINT, action="rewrite", **link)
    assert [r["state"] for r in usage.replies()] == ["missing", "missing", "present", "present"]


@pytest.mark.p1
def test_option_gardee_deux_fois(usage: Usage) -> None:
    """Gardée, puis remplacée par une option plus récente, gardée à son tour : elle n'est plus là."""
    usage.scene("lac", "Le passeur", _node("n1"))
    link = {"dialogue_id": "lac", "node_id": "n1"}
    usage.call(minutes=1, option_rank=1, option_count=2, **link)
    usage.call(minutes=2, action="variant", option_rank=2, option_count=2, **link)
    assert [r["state"] for r in usage.replies()] == ["missing", "present"]


@pytest.mark.p1
def test_option_gardee_hors_des_filtres(usage: Usage) -> None:
    """L'état d'une réplique ne dépend ni de la période, ni du modèle, ni du compte affichés."""
    usage.scene("lac", "Le passeur", _node("n1"))
    link = {"dialogue_id": "lac", "node_id": "n1"}
    usage.call(**link)
    usage.call(
        timestamp=NOON + timedelta(days=15),
        model_name="modele-b",
        billable_user_id="auteur-b",
        option_rank=2,
        option_count=2,
        **link,
    )
    history = usage.history(model="modele-a", account="auteur-a")
    assert [r["reply"]["state"] for r in history["records"]] == ["missing"]


@pytest.mark.p1
def test_variante_pas_encore_validee(usage: Usage, monkeypatch: pytest.MonkeyPatch) -> None:
    """Rattachée à un identifiant neuf, elle mène à la réplique dont le journal la dit option."""
    usage.scene("lac", "Le passeur", _node("n1", title="Le prix"))
    first = usage.call(minutes=1, dialogue_id="lac", node_id="n1")
    pending = [
        usage.call(minutes=minute, action="variant", dialogue_id="lac", node_id=f"node-neuf-{minute}")
        for minute in (2, 3)
    ]
    usage.call(minutes=4, action="variant", dialogue_id="lac", node_id="node-ecartee")
    usage.journal("lac", "n1", *(_option(call, f"Texte {i}") for i, call in enumerate([first, *pending])), shown=2)
    read = MagicMock(wraps=usage.persistence.read_option_calls)
    monkeypatch.setattr(usage.persistence, "read_option_calls", read)

    replies = usage.replies()
    assert [r["state"] for r in replies] == ["present", "present", "present", "missing"]
    assert [(r["node_id"], r["node_title"]) for r in replies[:3]] == [("n1", "Le prix")] * 3
    assert read.call_count == 1


def test_variante_d_une_replique_supprimee(usage: Usage) -> None:
    """Le journal garde l'entrée d'une réplique supprimée : ses options ne sont nulle part."""
    usage.scene("lac", "Le passeur", _node("n1"))
    call = usage.call(action="variant", dialogue_id="lac", node_id="node-neuf")
    usage.journal("lac", "supprimee", _option(call, "Texte"))
    assert [r["state"] for r in usage.replies()] == ["missing"]


def test_periode_par_defaut(usage: Usage, monkeypatch: pytest.MonkeyPatch) -> None:
    """Sans borne : 30 jours UTC, aujourd'hui compris."""

    class Clock(datetime):
        """Horloge arrêtée à midi UTC."""

        @classmethod
        def now(cls, tz: Any = None) -> datetime:
            return NOON.astimezone(tz)

    monkeypatch.setattr("api.routers.llm_usage.datetime", Clock)
    usage.call(timestamp=NOON - timedelta(days=29))
    usage.call(timestamp=NOON - timedelta(days=30))
    stats = usage.client.get(f"{USAGE}/statistics").json()
    assert (stats["start_date"], stats["end_date"], stats["calls_count"]) == ("2026-11-11", "2026-12-10", 1)


@pytest.mark.p0
def test_scene_non_partagee_nommee_sans_lien(usage: Usage) -> None:
    """Une seule équipe : la scène d'un autre se nomme, mais rien n'y mène et aucun texte n'en sort."""
    usage.scene("id-du-lac", "Le lac", _node("n1", title="Le prix"), _node("n2", line="Texte de la réplique"))
    usage.call(dialogue_id="id-du-lac", node_id="n1")
    usage.call(minutes=1, dialogue_id="id-du-lac", node_id="n2")
    usage.call(minutes=2, dialogue_id="id-du-lac", node_id="partie")
    variant = usage.call(minutes=3, dialogue_id="id-du-lac", node_id="node-neuf")
    usage.journal("id-du-lac", "n1", _option(variant, "Une autre option"))
    figures = usage.statistics()

    usage.reader = _user("auteur-b")
    named = {"state": "forbidden", "dialogue_id": None, "node_id": None, "scene_title": "Le lac"}
    assert usage.replies() == [
        {**named, "node_title": "Le prix"},
        {**named, "node_title": None},
        {"state": "missing", "dialogue_id": None, "node_id": None, "scene_title": None, "node_title": None},
        {**named, "node_title": "Le prix"},
    ]
    served = json.dumps(usage.history(), ensure_ascii=False)
    assert "id-du-lac" not in served and "Texte de la réplique" not in served and "Une autre option" not in served
    assert usage.statistics() == figures
    with pytest.raises(DialogueAccessDeniedError):
        usage.persistence.read_document(usage.scenes, "id-du-lac", usage.reader)


@pytest.mark.p1
def test_anciens_fichiers_lus_sans_reecriture(usage: Usage) -> None:
    """Un appel d'avant ces champs est compté, et son fichier reste identique à l'octet."""
    usage.storage.mkdir(exist_ok=True)
    path = usage.storage / "usage_2026-12-10.json"
    legacy = {
        "request_id": "ancien",
        "timestamp": "2026-12-10T08:00:00+00:00",
        "model_name": "modele-a",
        "prompt_tokens": 1,
        "completion_tokens": 1,
        "total_tokens": 2,
        "estimated_cost": 0.5,
        "duration_ms": 800,
        "success": True,
        "endpoint": "unknown",
    }
    stopped = {
        **legacy,
        "request_id": "ancien-arret",
        "timestamp": "2026-12-10T07:00:00+00:00",
        "success": False,
        "error_message": "Génération interrompue",
        "billable_user_id": "auteur-a",
    }
    path.write_text(json.dumps({"date": "2026-12-10", "records": [stopped, legacy]}), encoding="utf-8")
    before = path.read_bytes()

    stats = usage.statistics()
    assert (stats["calls_count"], stats["total_cost"], stats["median_duration_ms"]) == (2, 1.0, 800)
    assert (stats["error_count"], stats["interrupted_count"]) == (1, 0)
    record = usage.history()["records"][0]
    assert (record["action_label"], record["account_label"], record["outcome"]) == ("Autre", "Autre", "success")
    assert [r.action for r in usage.repository.get_all()] == [None, None]
    billed = usage.service.get_billed_calls("auteur-a", date(2026, 12, 1), date(2026, 12, 31))
    assert [line.estimated_cost for line in billed] == [0.5]
    usage.call(minutes=24 * 60)
    assert path.read_bytes() == before


def test_annee_a_demi_tapee(usage: Usage) -> None:
    """Un champ de date en cours de frappe (« 0001 ») ne fait ni échouer ni parcourir des siècles."""
    usage.call()
    params = {"start_date": date.min.isoformat(), "end_date": date.max.isoformat()}
    assert usage.client.get(f"{USAGE}/statistics", params=params).json()["calls_count"] == 1
