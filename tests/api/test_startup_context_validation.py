"""Démarrage de l'API quand la validation des champs de contexte trouve quelque chose."""
from __future__ import annotations

import logging
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from api.main import app
from services.context_field_validator import ContextFieldValidator


def test_startup_goes_on_after_context_field_warnings(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """Un champ en avertissement est signalé, et la suite du démarrage se joue."""
    monkeypatch.setenv("APP_DATABASE", str(tmp_path / "boot" / "app.db"))
    monkeypatch.setenv("ADMIN_PASSWORD", "test12345")
    monkeypatch.delenv("SKIP_STARTUP_CONTEXT_VALIDATION", raising=False)
    result = SimpleNamespace(has_errors=lambda: False, has_warnings=lambda: True)
    monkeypatch.setattr(
        ContextFieldValidator, "validate_all_configs", lambda self, config: {"characters": result}
    )

    with caplog.at_level(logging.WARNING), TestClient(app) as client:
        assert client.get("/health").status_code == 200

    messages = [record.getMessage() for record in caplog.records]
    assert any("1 avertissement(s)" in message for message in messages)
    assert not [message for message in messages if "Erreur lors de l'initialisation" in message]
