"""Tests Story 5.2 — batch export Unity JSON (FR50)."""
from __future__ import annotations

import io
import json
import zipfile
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from services.batch_export_service import batch_export_documents
from services.unity_dialogue_download_service import build_batch_download_zip
from services.unity_export_rendering import render_deliverable_export, render_persisted_export

_VALID_NODE_ID = "node-a1b2c3d4e5f6789012345678abcdef01"

_VALID_DOCUMENT = {
    "schemaVersion": "1.2.0",
    "nodes": [
        {
            "id": _VALID_NODE_ID,
            "line": "Bonjour",
            "speaker": "PNJ",
            "choices": [
                {"choiceId": "choice_reply", "text": "Répondre", "targetNode": "END"},
            ],
        },
        {"id": "END", "line": ""},
    ],
}

_INVALID_DOCUMENT = {
    "schemaVersion": "1.2.0",
    "nodes": [
        {
            "id": "LEGACY_INVALID_SANS_PREFIXE",
            "line": "Id nœud hors schéma",
            "nextNode": "END",
        },
    ],
}


def _write_doc(base: Path, doc_id: str, document: dict) -> None:
    base.mkdir(parents=True, exist_ok=True)
    (base / f"{doc_id}.json").write_text(
        json.dumps(document, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


@pytest.fixture
def mock_config(tmp_path: Path):
    """ConfigurationService mocké avec chemin Unity temporaire."""
    config = MagicMock()
    config.get_unity_dialogues_path.return_value = str(tmp_path)
    return config


@pytest.mark.unit
class TestBatchExportServiceSuccess:
    """Batch export — succès complet."""

    def test_batch_export_three_documents(self, mock_config, tmp_path: Path):
        for doc_id in ("doc_a", "doc_b", "doc_c"):
            _write_doc(tmp_path, doc_id, _VALID_DOCUMENT)

        result = batch_export_documents(
            mock_config,
            ["doc_a", "doc_b", "doc_c"],
        )

        assert len(result.exported) == 3
        assert result.failed == []
        assert result.cancelled is False
        for doc_id in ("doc_a", "doc_b", "doc_c"):
            assert (tmp_path / f"{doc_id}.json").exists()


@pytest.mark.unit
class TestBatchExportContinuesAfterValidationFailure:
    """AC #2 — un échec validation n'arrête pas le batch."""

    def test_batch_export_continues_after_single_validation_failure(
        self, mock_config, tmp_path: Path
    ):
        _write_doc(tmp_path, "valid_one", _VALID_DOCUMENT)
        _write_doc(tmp_path, "invalid_one", _INVALID_DOCUMENT)
        _write_doc(tmp_path, "valid_two", _VALID_DOCUMENT)

        result = batch_export_documents(
            mock_config,
            ["valid_one", "invalid_one", "valid_two"],
        )

        assert len(result.exported) == 2
        assert len(result.failed) == 1
        assert result.failed[0].id == "invalid_one"
        assert len(result.failed[0].errors) > 0


@pytest.mark.unit
class TestBatchExportUnityPathNull:
    """AC #4 — chemin Unity null → échec global."""

    def test_batch_export_fails_when_unity_path_null(self):
        config = MagicMock()
        config.get_unity_dialogues_path.return_value = None

        with pytest.raises(Exception) as exc_info:
            batch_export_documents(config, ["doc_a"])

        assert "unity_dialogues_path" in str(exc_info.value).lower() or getattr(
            exc_info.value, "details", {}
        ).get("field") == "unity_dialogues_path"


def _zip_entries(config: MagicMock, filenames: list[str], strategy: str) -> dict:
    """Contenu des entrées de l'archive téléchargée, par nom."""
    payload, _name = build_batch_download_zip(
        config, filenames, filename_strategy=strategy
    )
    with zipfile.ZipFile(io.BytesIO(payload)) as archive:
        return {name: json.loads(archive.read(name)) for name in archive.namelist()}


@pytest.mark.unit
class TestBatchDownloadSlugStrategy:
    """AC #4 — noms tirés des titres, au téléchargement seulement."""

    def test_zip_slug_names_from_title_without_creating_files(
        self, mock_config, tmp_path: Path
    ):
        """L'archive porte le nom du titre ; le dossier ne gagne aucun fichier."""
        _write_doc(tmp_path, "doc_a", {**_VALID_DOCUMENT, "title": "Bonjour Monde!"})

        entries = _zip_entries(mock_config, ["doc_a.json"], "slug")

        assert list(entries) == ["bonjour_monde.json"]
        assert sorted(path.name for path in tmp_path.glob("*.json")) == ["doc_a.json"]

    def test_zip_keeps_both_dialogues_with_the_same_title(
        self, mock_config, tmp_path: Path
    ):
        """Deux titres identiques donnent deux entrées."""
        for doc_id in ("doc_a", "doc_b"):
            _write_doc(tmp_path, doc_id, {**_VALID_DOCUMENT, "title": "Rencontre"})

        entries = _zip_entries(mock_config, ["doc_a.json", "doc_b.json"], "slug")

        assert sorted(entries) == ["rencontre.json", "rencontre_2.json"]

    def test_export_leaves_the_dialogue_named_like_the_title_alone(
        self, mock_config, tmp_path: Path
    ):
        """Un titre qui désigne un autre dialogue ne l'écrase plus."""
        _write_doc(tmp_path, "doc_a", {**_VALID_DOCUMENT, "title": "Rencontre"})
        _write_doc(tmp_path, "rencontre", {**_VALID_DOCUMENT, "title": "Autre"})
        other = (tmp_path / "rencontre.json").read_bytes()

        result = batch_export_documents(mock_config, ["doc_a"])

        assert result.exported == ["doc_a.json"]
        assert (tmp_path / "rencontre.json").read_bytes() == other


@pytest.mark.unit
class TestBatchExportKeepsAuthoredChoices:
    """L'export par lot ne retire rien du dialogue source."""

    @staticmethod
    def _document() -> dict:
        """Document avec une réponse à test encore sans texte et ses quatre issues."""
        pending = {
            "choiceId": "__idx_1",
            "text": "",
            "test": "Raison+Diplomatie:8",
            "testCriticalFailureNode": _VALID_NODE_ID,
            "testFailureNode": _VALID_NODE_ID,
            "testSuccessNode": _VALID_NODE_ID,
            "testCriticalSuccessNode": _VALID_NODE_ID,
        }
        node = _VALID_DOCUMENT["nodes"][0]
        return {
            **_VALID_DOCUMENT,
            "title": "Titre éditable",
            "dialogueFlags": [
                {"flagId": "quest_done", "type": "bool", "initialValue": False},
            ],
            "nodes": [
                {**node, "choices": [*node["choices"], pending]},
                *_VALID_DOCUMENT["nodes"][1:],
            ],
        }

    def test_source_file_is_left_untouched(self, mock_config, tmp_path: Path):
        """Le fichier du dialogue reste identique à l'octet."""
        _write_doc(tmp_path, "doc_pending", self._document())
        before = (tmp_path / "doc_pending.json").read_bytes()

        result = batch_export_documents(mock_config, ["doc_pending"])

        assert result.exported == ["doc_pending.json"]
        assert (tmp_path / "doc_pending.json").read_bytes() == before

    def test_downloaded_copies_are_cleaned(self, mock_config, tmp_path: Path):
        """Fichier seul et archive livrent la copie d'export, métadonnées comprises."""
        _write_doc(tmp_path, "doc_pending", self._document())
        before = (tmp_path / "doc_pending.json").read_bytes()

        single = render_deliverable_export(mock_config, "doc_pending").json_content
        zipped = _zip_entries(mock_config, ["doc_pending.json"], "preserve")

        for copy in (json.loads(single), zipped["doc_pending.json"]):
            assert [c["choiceId"] for c in copy["nodes"][0]["choices"]] == [
                "choice_reply"
            ]
            assert copy["title"] == "Titre éditable"
            assert copy["dialogueFlags"] == self._document()["dialogueFlags"]
        assert (tmp_path / "doc_pending.json").read_bytes() == before


@pytest.mark.unit
class TestBatchExportDiskErrors:
    """AC #2 — erreur disque sur un item n'arrête pas le batch."""

    def test_batch_export_continues_after_oserror_on_read(
        self, mock_config, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ):
        _write_doc(tmp_path, "doc_a", _VALID_DOCUMENT)
        _write_doc(tmp_path, "doc_b", _VALID_DOCUMENT)
        _write_doc(tmp_path, "doc_c", _VALID_DOCUMENT)

        def flaky_render(config, doc_id, request_id=None):
            if doc_id == "doc_b":
                raise OSError("disque débranché")
            return render_persisted_export(config, doc_id, request_id)

        monkeypatch.setattr(
            "services.batch_export_service.render_persisted_export", flaky_render
        )

        result = batch_export_documents(
            mock_config,
            ["doc_a", "doc_b", "doc_c"],
        )

        assert len(result.exported) == 2
        assert len(result.failed) == 1
        assert result.failed[0].id == "doc_b"


@pytest.mark.unit
class TestBatchExportMissingDocument:
    """Document absent → échec de cet item."""

    def test_missing_document_is_reported_and_the_others_leave(self, mock_config, tmp_path: Path):
        _write_doc(tmp_path, "doc_a", _VALID_DOCUMENT)

        result = batch_export_documents(mock_config, ["missing_doc", "doc_a"])

        assert result.exported == ["doc_a.json"]
        assert [(item.id, item.errors) for item in result.failed] == [
            ("missing_doc", ["Document missing_doc non trouvé"])
        ]


@pytest.mark.unit
class TestBatchExportWarnings:
    """AC #5 — des avertissements seuls ne retiennent pas un dialogue."""

    def test_batch_export_accepts_a_document_with_only_warnings(self, mock_config, tmp_path: Path):
        flags = [
            {"flagId": f"flag_conv_{i}", "type": "bool", "initialValue": False}
            for i in range(11)
        ]
        _write_doc(tmp_path, "warn_doc", {**_VALID_DOCUMENT, "dialogueFlags": flags})

        result = batch_export_documents(mock_config, ["warn_doc"])

        assert render_persisted_export(mock_config, "warn_doc").validation.warnings
        assert result.exported == ["warn_doc.json"]
