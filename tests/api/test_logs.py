"""Tests pour les endpoints de logs."""
import importlib.util
import json
import logging
import pytest
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Iterator
from fastapi import FastAPI
from fastapi.testclient import TestClient
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from api.main import app
from api.middleware.rate_limiter import rate_limit_exception_handler
from api.routers.auth import get_current_user
from api.services.log_service import LogService
from api.utils.log_file_handler import DateRotatingFileHandler


@pytest.fixture
def client():
    """Crée un client de test FastAPI."""
    return TestClient(app)


@pytest.fixture
def sample_logs(tmp_path):
    """Crée des fichiers de logs d'exemple."""
    log_dir = tmp_path / "logs"
    log_dir.mkdir()
    
    # Créer des logs pour différentes dates
    today = date.today()
    yesterday = today - timedelta(days=1)
    
    # Logs d'aujourd'hui
    today_file = log_dir / f"logs_{today.isoformat()}.json"
    today_logs = [
        {
            "timestamp": datetime.now(timezone.utc).isoformat() + "Z",
            "level": "INFO",
            "logger": "api.middleware",
            "message": "Request: GET /api/test",
            "request_id": "req1",
            "endpoint": "/api/test",
            "method": "GET",
            "status_code": 200
        },
        {
            "timestamp": (datetime.now(timezone.utc) - timedelta(minutes=5)).isoformat() + "Z",
            "level": "ERROR",
            "logger": "api.routers",
            "message": "Error in endpoint",
            "request_id": "req2",
            "endpoint": "/api/error",
            "method": "POST"
        }
    ]
    with open(today_file, 'w', encoding='utf-8') as f:
        json.dump(today_logs, f)
    
    # Logs d'hier
    yesterday_file = log_dir / f"logs_{yesterday.isoformat()}.json"
    yesterday_logs = [
        {
            "timestamp": (datetime.now(timezone.utc) - timedelta(days=1)).isoformat() + "Z",
            "level": "WARNING",
            "logger": "api.middleware",
            "message": "Slow request",
            "request_id": "req3",
            "endpoint": "/api/slow",
            "method": "GET",
            "duration_ms": 5000
        }
    ]
    with open(yesterday_file, 'w', encoding='utf-8') as f:
        json.dump(yesterday_logs, f)

    return log_dir


@pytest.fixture
def sample_log_service(sample_logs: Path) -> Iterator[None]:
    """Branche l'API de logs sur ``sample_logs``.

    Via ``dependency_overrides`` : réassigner ``logs.get_log_service`` ne change rien,
    ``Depends`` a capturé la fonction à la déclaration de la route. C'était le cas ici,
    et ces tests lisaient en silence les vrais logs de ``data/logs/``.
    """
    from api.routers import logs

    app.dependency_overrides[logs.get_log_service] = lambda: LogService(log_dir=str(sample_logs))
    yield
    app.dependency_overrides.pop(logs.get_log_service, None)


def test_search_logs_all(client, sample_log_service):
    """Teste la recherche de logs sans filtres."""
    response = client.get("/api/v1/logs")
    assert response.status_code == 200
    data = response.json()
    assert "logs" in data
    assert "total" in data
    assert data["total"] == 3


def test_search_logs_by_level(client, sample_log_service):
    """Teste la recherche de logs par niveau."""
    response = client.get("/api/v1/logs?level=ERROR")
    assert response.status_code == 200
    data = response.json()
    assert len(data["logs"]) == 1
    assert all(log["level"] == "ERROR" for log in data["logs"])


def test_search_logs_by_request_id(client, sample_log_service):
    """Teste la recherche de logs par request_id."""
    response = client.get("/api/v1/logs?request_id=req1")
    assert response.status_code == 200
    data = response.json()
    assert len(data["logs"]) == 1
    assert all(log.get("request_id") == "req1" for log in data["logs"])


def test_get_log_statistics(client, sample_log_service):
    """Teste l'endpoint de statistiques."""
    response = client.get("/api/v1/logs/stats")
    assert response.status_code == 200
    data = response.json()
    assert "total_logs" in data
    assert "by_level" in data
    assert "by_day" in data
    assert "by_logger" in data
    assert data["total_logs"] == 3


def test_list_log_files(client, sample_log_service):
    """Teste l'endpoint de liste des fichiers."""
    response = client.get("/api/v1/logs/files")
    assert response.status_code == 200
    data = response.json()
    assert isinstance(data, list)
    assert len(data) == 2
    assert "filename" in data[0]
    assert "date" in data[0]
    assert "size_bytes" in data[0]


def test_receive_frontend_log(client, sample_log_service):
    """Teste l'endpoint de réception de logs frontend."""
    response = client.post(
        "/api/v1/logs/frontend",
        json={
            "level": "ERROR",
            "message": "Frontend error",
            "logger": "frontend.component",
            "error": {
                "name": "TypeError",
                "message": "Cannot read property"
            },
            "context": {
                "url": "/test",
                "userAgent": "Mozilla/5.0"
            }
        }
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"


def test_search_logs_pagination(client, sample_log_service):
    """Teste la pagination des résultats."""
    # Première page
    response1 = client.get("/api/v1/logs?limit=1&offset=0")
    assert response1.status_code == 200
    data1 = response1.json()
    assert len(data1["logs"]) == 1
    assert data1["total"] > 1

    # Deuxième page
    response2 = client.get("/api/v1/logs?limit=1&offset=1")
    assert response2.status_code == 200
    data2 = response2.json()
    assert len(data2["logs"]) == 1
    # Les logs doivent être différents
    assert data1["logs"][0]["timestamp"] != data2["logs"][0]["timestamp"]


@pytest.fixture
def frontend_records(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Iterator[Callable[[], list[dict[str, Any]]]]:
    """Écrit le logger ``frontend`` dans un dossier propre au test et rend ses entrées."""
    log_dir = tmp_path / "front-logs"
    handler = DateRotatingFileHandler(log_dir=str(log_dir))
    frontend_logger = logging.getLogger("frontend")
    monkeypatch.setattr(frontend_logger, "handlers", [handler])
    monkeypatch.setattr(frontend_logger, "propagate", False)
    monkeypatch.setattr(frontend_logger, "level", logging.DEBUG)
    yield lambda: json.loads((log_dir / f"logs_{date.today().isoformat()}.json").read_text(encoding="utf-8"))
    handler.close()


def test_frontend_log_keeps_the_error_and_its_context(
    client: TestClient, frontend_records: Callable[[], list[dict[str, Any]]]
) -> None:
    """L'erreur JavaScript arrive au journal : sans elle, « erreur non capturée » ne dit rien."""
    client.post(
        "/api/v1/logs/frontend",
        json={
            "level": "ERROR",
            "message": "Erreur JavaScript non capturée",
            "logger": "frontend.scene",
            "error": {"name": "TypeError", "message": "x is undefined", "stack": "at Scene.tsx:12"},
            "context": {"url": "/scene?scene=forgeron", "lineno": 12},
        },
    )

    entry = frontend_records()[-1]
    assert (entry["level"], entry["logger"], entry["exception_type"]) == ("ERROR", "frontend.scene", "TypeError")
    assert "at Scene.tsx:12" in entry["exception"]
    assert entry["context"] == {"url": "/scene?scene=forgeron", "lineno": 12}


def test_frontend_log_is_truncated_not_refused(
    client: TestClient, frontend_records: Callable[[], list[dict[str, Any]]]
) -> None:
    """Une entrée démesurée est gardée, coupée : un invité ne remplit pas le disque avec."""
    huge = "x" * 200_000
    response = client.post(
        "/api/v1/logs/frontend",
        json={
            "level": "ERROR",
            "message": huge,
            "logger": huge,
            "timestamp": huge,
            "error": {"name": huge, "message": huge, "stack": huge},
            "context": {"détail": {"imbriqué": [huge]}, **{f"clé {i}": huge[:2_000] for i in range(500)}},
        },
    )

    assert response.status_code == 200
    entry = frontend_records()[-1]
    assert entry["message"].startswith("xxx")
    assert len(json.dumps(entry, ensure_ascii=False)) < 25_000


@pytest.mark.parametrize("level", ["handlers", "NOTSET", "", "niveau inventé"])
def test_frontend_log_with_unknown_level_is_info(
    client: TestClient, frontend_records: Callable[[], list[dict[str, Any]]], level: str
) -> None:
    """Un niveau inconnu vaut INFO, y compris quand il nomme un attribut du module ``logging``."""
    response = client.post("/api/v1/logs/frontend", json={"level": level, "message": "coucou"})

    assert response.status_code == 200
    assert frontend_records()[-1]["level"] == "INFO"


def test_frontend_logs_are_rate_limited(monkeypatch: pytest.MonkeyPatch) -> None:
    """La route elle-même répond 429 au-delà de son plafond par minute et par adresse.

    La limite se pose à la déclaration de la route, et les tests tournent sans limiteur : le
    module est donc chargé une seconde fois, sous un autre nom, avec un limiteur en mémoire.
    """
    from api.routers import logs

    limiter = Limiter(key_func=get_remote_address, storage_uri="memory://")
    monkeypatch.setattr("api.middleware.rate_limiter.get_limiter", lambda: limiter)
    spec = importlib.util.spec_from_file_location("limited_logs", logs.__file__)
    assert spec is not None and spec.loader is not None
    limited_logs = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(limited_logs)
    monkeypatch.setattr(logging.getLogger("frontend"), "disabled", True)
    limited_app = FastAPI()
    limited_app.state.limiter = limiter
    limited_app.add_exception_handler(RateLimitExceeded, rate_limit_exception_handler)
    limited_app.include_router(limited_logs.router)
    limited_app.dependency_overrides[get_current_user] = lambda: {"username": "writer"}
    allowed = int(logs.FRONTEND_LOG_RATE.split("/")[0])

    limited_client = TestClient(limited_app)
    statuses = [
        limited_client.post("/api/v1/logs/frontend", json={"level": "INFO", "message": "coucou"}).status_code
        for _ in range(allowed + 1)
    ]

    assert statuses == [200] * allowed + [429]


def test_every_file_of_a_day_is_read_except_a_damaged_one(tmp_path: Path) -> None:
    """Régression : après une rotation par la taille, la suite de la journée ne se cherchait plus."""
    day = date.today().isoformat()
    for name, message in (("", "matin"), ("_101530", "midi")):
        entry = {"timestamp": f"{day}T10:00:00Z", "level": "INFO", "message": message}
        (tmp_path / f"logs_{day}{name}.json").write_text(json.dumps([entry]), encoding="utf-8")
    (tmp_path / f"logs_{day}_111530_abime.json").write_bytes(b"[")

    entries, total = LogService(log_dir=str(tmp_path)).search_logs()

    assert (total, {entry["message"] for entry in entries}) == (2, {"matin", "midi"})


def test_statistics_count_days_from_written_records(tmp_path: Path) -> None:
    """Un enregistrement écrit par le handler compte dans ``by_day``, comme une ligne à l'ancien format."""
    handler = DateRotatingFileHandler(log_dir=str(tmp_path))
    handler.emit(logging.LogRecord("api", logging.INFO, __file__, 1, "bonjour", (), None))
    handler.close()
    log_file = tmp_path / f"logs_{date.today().isoformat()}.json"
    records = json.loads(log_file.read_text(encoding="utf-8"))
    written_at = datetime.fromisoformat(records[0]["timestamp"])
    old_format = {**records[0], "timestamp": f"{written_at.isoformat()}Z"}
    assert old_format["timestamp"].endswith("+00:00Z")
    log_file.write_text(json.dumps([*records, old_format]), encoding="utf-8")

    statistics = LogService(log_dir=str(tmp_path)).get_statistics()

    assert statistics["by_day"] == {written_at.date().isoformat(): 2}
