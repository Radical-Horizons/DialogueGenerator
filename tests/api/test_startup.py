"""Démarrage de l'API : ce qui l'arrête, et ce qu'il signale sans s'arrêter."""
from __future__ import annotations

import logging
import threading
import time
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from api.config.security_config import SecurityConfig
from api.main import app
from api.services.batch_validation_job_manager import BatchValidationJobManager
from core.context.context_builder import ContextBuilder
from services import config_manager, gdd_catalog
from services.configuration_service import ConfigurationService
from services.context_field_validator import ContextFieldValidator
from services.gdd_loader import GDDLoader

INCOMPLETE = "Démarrage incomplet : voir le journal du serveur"
GDD_BROKEN = "GDD incomplet : fichiers illisibles ou absents"


@pytest.fixture(autouse=True)
def boot_environment(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Base neuve et GDD minuscule : le démarrage réel, sans les données du dépôt."""
    monkeypatch.setenv("APP_DATABASE", str(tmp_path / "boot" / "app.db"))
    monkeypatch.setenv("ADMIN_PASSWORD", "test12345")
    monkeypatch.delenv("SKIP_STARTUP_CONTEXT_VALIDATION", raising=False)
    species = tmp_path / "gdd" / "GDD_categories" / "especes"
    species.mkdir(parents=True)
    (species / "avili.json").write_text('{"Nom": "Avili"}', encoding="utf-8")
    (tmp_path / "gdd" / "Vision.json").write_text("{}", encoding="utf-8")
    monkeypatch.setenv("GDD_CATEGORIES_PATH", str(species.parent))
    monkeypatch.setenv("GDD_IMPORT_PATH", str(tmp_path / "gdd"))
    # Les chemins sont lus une fois par processus : ce test a les siens.
    monkeypatch.setattr(config_manager, "_config_manager", None)
    monkeypatch.setattr(config_manager.ConfigManager, "_instance", None)


def test_healthy_startup_gives_no_reason() -> None:
    """Toutes les étapes réussies : rien à signaler."""
    with TestClient(app) as client:
        body = client.get("/health").json()
        # L'index de recherche se construit après l'ouverture.
        assert app.state.startup_failures == []

    assert (body["status"], body["reasons"]) == ("healthy", [])


def test_startup_goes_on_after_unknown_context_fields(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """Un champ absent du GDD est signalé au journal, et l'API reste saine."""
    result = SimpleNamespace(invalid_fields=["Dialogue Type", "Voix"])
    monkeypatch.setattr(
        ContextFieldValidator, "validate_all_configs", lambda self, config: {"character": result}
    )

    with caplog.at_level(logging.WARNING), TestClient(app) as client:
        assert client.get("/health").json()["status"] == "healthy"

    assert any("2 champ(s) de context_config" in record.getMessage() for record in caplog.records)


def test_unexpected_failure_of_an_optional_step_is_said_by_health(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """Avant, l'erreur restait au journal et ``/health`` disait que tout allait bien."""

    def broken_load(self: ContextBuilder) -> None:
        raise RuntimeError("disque /srv/gdd perdu")

    monkeypatch.setattr(ContextBuilder, "load_gdd_files", broken_load)

    with TestClient(app) as client:
        public = client.get("/health")
        detailed = client.get("/health/detailed").json()

    assert public.status_code == 200
    assert (public.json()["status"], public.json()["reasons"]) == ("degraded", [INCOMPLETE])
    assert "/srv/gdd" not in public.text
    failed = next(check for check in detailed["checks"] if check["name"] == "startup")
    assert failed["details"]["failed_steps"][0] == "lecture du GDD"
    assert "disque /srv/gdd perdu" in caplog.text


def test_scenes_of_a_moved_project_come_back_at_startup(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Avant, une scène enregistrée sous l'ancien dossier manquait à l'Accueil, sans rien dire."""
    scenes = tmp_path / "Assets" / "Dialogue"
    scenes.mkdir(parents=True)
    (scenes / "rescapee.json").write_text(
        '{"schemaVersion": "1.2.0", "nodes": []}', encoding="utf-8"
    )
    monkeypatch.setattr(
        ConfigurationService, "get_unity_dialogues_path", lambda self: scenes
    )

    def listed() -> list[str]:
        login = {"username": "admin", "password": "test12345"}
        token = client.post("/api/v1/auth/login", json=login).json()["access_token"]
        response = client.get(
            "/api/v1/unity-dialogues", headers={"Authorization": f"Bearer {token}"}
        )
        return [scene["filename"] for scene in response.json()["dialogues"]]

    with TestClient(app) as client:
        app.state.container.get_dialogues_index_repository().create(
            document_id="rescapee",
            owner_id=None,
            storage_path=tmp_path / "ancien" / "rescapee.json",
            last_modified_by=None,
        )
        assert listed() == []

    with TestClient(app) as client:
        assert listed() == ["rescapee.json"]


def test_one_broken_step_leaves_the_others_running(monkeypatch: pytest.MonkeyPatch) -> None:
    """Un suivi de générations qui ne démarre pas ne prive pas les autres du leur."""

    async def broken_start(self: BatchValidationJobManager) -> None:
        raise OSError("état illisible")

    monkeypatch.setattr(BatchValidationJobManager, "start_cleanup_task", broken_start)

    with TestClient(app):
        container = app.state.container
        assert container.get_scene_lot_job_manager()._cleanup_task is not None
        assert app.state.startup_failures == [
            "suivi des générations (get_batch_validation_job_manager)"
        ]


def test_background_index_failure_is_said_too(monkeypatch: pytest.MonkeyPatch) -> None:
    """L'index se construit après l'ouverture : son échec rejoint les raisons de ``/health``."""

    def broken_rebuild(self: object, root: Path) -> None:
        raise OSError("index")

    monkeypatch.setattr(
        "services.dialogue_index_service.DialogueIndexService.rebuild_if_needed", broken_rebuild
    )

    with TestClient(app) as client:
        deadline = time.monotonic() + 5
        while not client.get("/health").json()["reasons"] and time.monotonic() < deadline:
            time.sleep(0.02)
        assert client.get("/health").json()["reasons"] == [INCOMPLETE]
        assert app.state.startup_failures == ["index de recherche des scènes"]


def test_fiches_are_indexed_at_startup_and_a_request_waits_for_that_build(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """L'API répond pendant la construction ; une demande arrivée là n'en lance pas une seconde."""
    monkeypatch.setenv("SKIP_STARTUP_GDD_INDEX", "false")
    monkeypatch.setattr(gdd_catalog, "_corpus_cache", None)
    started, release, builds = threading.Event(), threading.Event(), []

    class SlowCorpus(gdd_catalog._Corpus):
        def __init__(self, sources: dict[str, list[dict[str, object]]]) -> None:
            builds.append(threading.current_thread())
            started.set()
            release.wait(5)
            super().__init__(sources)

    monkeypatch.setattr(gdd_catalog, "_Corpus", SlowCorpus)

    with TestClient(app) as client:
        assert started.wait(5)
        assert client.get("/health").json()["status"] == "healthy"
        container = app.state.container
        found: list[int] = []
        request = threading.Thread(
            target=lambda: found.append(
                len(gdd_catalog.GddCatalog(
                    container.get_context_builder().element_repository, container.get_gdd_system_pages()
                ).entries)
            )
        )
        request.start()
        request.join(0.2)
        assert request.is_alive()
        release.set()
        request.join(5)

    assert (found, len(builds)) == ([1], 1)


def test_failed_fiche_index_is_said_and_built_on_demand(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """Échec au démarrage : au journal et dans ``/health`` ; la demande suivante reconstruit."""
    monkeypatch.setenv("SKIP_STARTUP_GDD_INDEX", "false")
    monkeypatch.setattr(gdd_catalog, "_corpus_cache", None)
    corpus = gdd_catalog._Corpus

    def broken(sources: object) -> None:
        raise MemoryError("index des fiches")

    monkeypatch.setattr(gdd_catalog, "_Corpus", broken)

    with TestClient(app):
        deadline = time.monotonic() + 5
        while not app.state.startup_failures and time.monotonic() < deadline:
            time.sleep(0.02)
        assert app.state.startup_failures == ["index de recherche des fiches"]
        assert "MemoryError" in caplog.text

        monkeypatch.setattr(gdd_catalog, "_Corpus", corpus)
        container = app.state.container
        catalog = gdd_catalog.GddCatalog(
            container.get_context_builder().element_repository, container.get_gdd_system_pages()
        )
        assert [entry.name for entry in catalog.entries.values()] == ["Avili"]


def test_invalid_security_configuration_stops_the_startup(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """Une étape indispensable arrête tout, raison au journal."""

    def refuse(self: SecurityConfig) -> None:
        raise ValueError("JWT_SECRET_KEY absent")

    monkeypatch.setattr(SecurityConfig, "validate_config", refuse)

    with pytest.raises(ValueError, match="JWT_SECRET_KEY absent"), TestClient(app):
        pass

    critical = [record for record in caplog.records if record.levelno == logging.CRITICAL]
    assert [record.getMessage() for record in critical] == ["L'API ne peut pas démarrer."]


def test_unreadable_gdd_file_is_said_until_it_is_repaired(tmp_path: Path) -> None:
    """Une fiche corrompue manquait au contexte sans que rien d'autre que le journal le dise."""
    broken = tmp_path / "gdd" / "GDD_categories" / "especes" / "uthiens.json"
    broken.write_text('{"Nom": "Uthie', encoding="utf-8")

    with TestClient(app) as client:
        public = client.get("/health").json()
        detailed = client.get("/health/detailed").json()
        assert (public["status"], public["reasons"]) == ("degraded", [GDD_BROKEN])
        issues = next(c for c in detailed["checks"] if c["name"] == "gdd_files")["details"]["issues"]
        assert issues == ["Fichier illisible : especes/uthiens.json"]

        broken.write_text('{"Nom": "Uthiens"}', encoding="utf-8")
        builder = app.state.container.get_context_builder()
        builder.load_gdd_files()

        assert client.get("/health").json()["status"] == "healthy"
        assert {entry["Nom"] for entry in builder.species} == {"Avili", "Uthiens"}


def test_missing_gdd_folder_is_said(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """Un dossier GDD absent ne passe plus pour un GDD vide."""
    monkeypatch.setenv("GDD_CATEGORIES_PATH", str(tmp_path / "absent"))

    with TestClient(app) as client:
        assert client.get("/health").json()["reasons"] == [GDD_BROKEN]

    assert GDDLoader().missing_sources() == [f"Dossier des catégories absent : {tmp_path / 'absent'}"]
