"""Isolation documents vs fichiers GDD (Story 3.9 AC1)."""
import json
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.main import app
from api.dependencies import get_config_service, get_context_builder
from factories.llm_factory import LLMClientFactory
from services.unity_document_format import UNITY_SCHEMA_VERSION


def test_get_document_unchanged_when_separate_gdd_file_touched(tmp_path: Path) -> None:
    """Le GET document ne lit pas le répertoire GDD ; blob document stable."""
    from services.configuration_service import ConfigurationService

    mock = MagicMock(spec=ConfigurationService)
    doc_id = "iso-doc"
    doc = {"schemaVersion": UNITY_SCHEMA_VERSION, "nodes": [{"id": "A", "line": "x"}]}
    (tmp_path / f"{doc_id}.json").write_text(json.dumps(doc), encoding="utf-8")
    mock.get_unity_dialogues_path.return_value = tmp_path

    gdd_dir = tmp_path / "GDD_categories"
    gdd_dir.mkdir()
    (gdd_dir / "dummy.json").write_text("[]", encoding="utf-8")

    app.dependency_overrides[get_config_service] = lambda: mock
    client = TestClient(app)
    r1 = client.get(f"/api/v1/documents/{doc_id}")
    (gdd_dir / "dummy.json").write_text('[{"Nom":"Z"}]', encoding="utf-8")
    r2 = client.get(f"/api/v1/documents/{doc_id}")
    app.dependency_overrides.clear()

    assert r1.status_code == 200 and r2.status_code == 200
    assert r1.json()["document"] == r2.json()["document"] == doc


def test_document_get_and_gdd_fingerprint_paths_do_not_invoke_llm(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Aucun endpoint « lecture / empreinte » ne doit appeler le client LLM (FR19)."""
    from services.configuration_service import ConfigurationService
    from services.gdd_context_fingerprint import clear_gdd_content_fingerprint_cache

    clear_gdd_content_fingerprint_cache()

    create_client = MagicMock()
    monkeypatch.setattr(LLMClientFactory, "create_client", create_client)

    mock_config = MagicMock(spec=ConfigurationService)
    doc_id = "iso-doc-llm"
    doc = {"schemaVersion": UNITY_SCHEMA_VERSION, "nodes": [{"id": "A", "line": "x"}]}
    (tmp_path / f"{doc_id}.json").write_text(json.dumps(doc), encoding="utf-8")
    mock_config.get_unity_dialogues_path.return_value = tmp_path

    mock_cb = MagicMock()
    mock_cb.get_element_record.return_value = {"Nom": "X"}

    app.dependency_overrides[get_config_service] = lambda: mock_config
    app.dependency_overrides[get_context_builder] = lambda: mock_cb

    client = TestClient(app)
    dr = client.get(f"/api/v1/documents/{doc_id}")
    fr = client.post(
        "/api/v1/context/gdd-content-fingerprint",
        json={"context_selections": {"characters": ["X"]}},
    )
    app.dependency_overrides.clear()

    assert dr.status_code == 200
    assert fr.status_code == 200
    create_client.assert_not_called()
    clear_gdd_content_fingerprint_cache()
