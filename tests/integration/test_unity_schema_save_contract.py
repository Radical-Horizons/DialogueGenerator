"""Contrat schéma Unity — chemin réel génération IA → sauvegarde graphe.

Régression : les tests Story 5.x validaient surtout l'export (validate-schema)
avec des fixtures déjà conformes (node-*, choiceId, arêtes).
Le save principal (PUT /documents ← graphToDocument) passait par un validateur
sans normalisation et n'était pas couvert par un fixture post-LLM.
"""
from __future__ import annotations

import json
from pathlib import Path
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from api.dependencies import get_config_service
from api.main import app
from services.unity_schema_validator import validate_unity_json_structured
from services.unity_export_rendering import render_persisted_export
from services.unity_export_validation_service import validate_unity_export_document
from tests.fixtures.unity_post_generation import RAW_POST_GENERATION_DOCUMENT

client = TestClient(app)


@pytest.mark.integration
class TestUnitySchemaSaveContract:
    """Le validateur brut doit échouer ; le pipeline export/save doit guérir."""

    def test_raw_validator_flags_missing_choice_id_and_target_node(self) -> None:
        """Sans normaliseur : choiceId et targetNode manquants → invalides."""
        is_valid, errors = validate_unity_json_structured(RAW_POST_GENERATION_DOCUMENT)
        assert is_valid is False
        on_choice = [(error["code"], error["message"]) for error in errors if error["path"] == "nodes.0.choices.0"]
        assert [code for code, _message in on_choice] == ["missing_choice_id", "validation_error"]
        assert "suite d'une réponse" in on_choice[1][1]

    def test_raw_validator_flags_lowercase_consequences_flag(self) -> None:
        """Sans normaliseur : flag LLM mixte → pattern schéma."""
        is_valid, errors = validate_unity_json_structured(RAW_POST_GENERATION_DOCUMENT)
        assert is_valid is False
        blob = json.dumps(errors, ensure_ascii=False)
        assert "flag" in blob.lower() or "FLAG_rencontre" in blob

    def test_export_pipeline_heals_post_generation_document(self, tmp_path: Path) -> None:
        """Un fichier sorti brut du modèle s'exporte conforme, sans être réécrit."""
        source = json.dumps(RAW_POST_GENERATION_DOCUMENT, ensure_ascii=False)
        (tmp_path / "brut.json").write_text(source, encoding="utf-8")
        mock_config = MagicMock()
        mock_config.get_unity_dialogues_path.return_value = str(tmp_path)

        export = render_persisted_export(mock_config, "brut")

        assert export.validation.is_valid is True, export.validation.errors
        node = export.document["nodes"][0]
        choice = node["choices"][0]
        assert choice["choiceId"] == "choice_START_0"
        assert choice["targetNode"] == "END"
        assert choice["test"] == "Volonté+Adaptabilité:12"
        assert node["consequences"]["flag"] == "FLAG_RENCONTRE_VALKAZER_INIT"
        assert (tmp_path / "brut.json").read_text(encoding="utf-8") == source

    def test_put_document_persists_healed_post_generation_payload(
        self, tmp_path: Path
    ) -> None:
        """Save graphe (PUT /documents) : même fixture post-LLM → 200 + blob valide."""
        mock_config = MagicMock()
        mock_config.get_unity_dialogues_path.return_value = str(tmp_path)
        app.dependency_overrides[get_config_service] = lambda: mock_config
        try:
            response = client.put(
                "/api/v1/documents/contract-save-test",
                json={"document": RAW_POST_GENERATION_DOCUMENT, "revision": 1},
            )
            assert response.status_code == 200, response.text
            persisted = json.loads(
                (tmp_path / "contract-save-test.json").read_text(encoding="utf-8")
            )
            result = validate_unity_export_document(persisted)
            assert result.is_valid is True, result.errors
            choice = persisted["nodes"][0]["choices"][0]
            assert choice["choiceId"] == "choice_START_0"
            assert choice["targetNode"] == "END"
            assert persisted["nodes"][0]["consequences"]["flag"] == "FLAG_RENCONTRE_VALKAZER_INIT"
        finally:
            app.dependency_overrides.pop(get_config_service, None)
