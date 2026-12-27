"""Tests service téléchargement Unity (Story 5.4 / FR52)."""
from __future__ import annotations

import json
import zipfile
from io import BytesIO
from pathlib import Path
from unittest.mock import MagicMock

import pytest

from services.configuration_service import ConfigurationService
from services.unity_dialogue_download_service import (
    build_batch_download_zip,
    content_disposition_attachment,
)

_DOCUMENT = {"schemaVersion": "1.2.0", "nodes": [{"id": "START", "line": "Bonjour"}]}


@pytest.mark.unit
class TestBuildBatchDownloadZip:
    """Archive ZIP batch."""

    def test_zip_contains_two_json_files(self, tmp_path: Path):
        for name in ("doc_a.json", "doc_b.json"):
            (tmp_path / name).write_text(json.dumps(_DOCUMENT), encoding="utf-8")
        config = MagicMock(spec=ConfigurationService)
        config.get_unity_dialogues_path.return_value = str(tmp_path)

        zip_bytes, zip_name = build_batch_download_zip(
            config, ["doc_a.json", "doc_b.json"], compression="deflate"
        )

        assert zip_name == "unity-dialogues-export.zip"
        with zipfile.ZipFile(BytesIO(zip_bytes)) as archive:
            assert sorted(archive.namelist()) == ["doc_a.json", "doc_b.json"]

    def test_store_compression(self, tmp_path: Path):
        (tmp_path / "doc_a.json").write_text(json.dumps(_DOCUMENT), encoding="utf-8")
        config = MagicMock(spec=ConfigurationService)
        config.get_unity_dialogues_path.return_value = str(tmp_path)

        zip_bytes, _ = build_batch_download_zip(config, ["doc_a.json"], compression="store")

        with zipfile.ZipFile(BytesIO(zip_bytes)) as archive:
            info = archive.getinfo("doc_a.json")
            assert info.compress_type == zipfile.ZIP_STORED

    def test_a_name_without_extension_gives_the_same_entry(self, tmp_path: Path):
        (tmp_path / "quest_arc.json").write_text(json.dumps(_DOCUMENT), encoding="utf-8")
        config = MagicMock(spec=ConfigurationService)
        config.get_unity_dialogues_path.return_value = str(tmp_path)

        zip_bytes, _ = build_batch_download_zip(config, ["quest_arc"])

        with zipfile.ZipFile(BytesIO(zip_bytes)) as archive:
            assert archive.namelist() == ["quest_arc.json"]

    def test_a_name_that_leaves_the_folder_is_refused(self, tmp_path: Path):
        """Le fichier visé existe : c'est le nom qui est refusé, pas l'absence."""
        (tmp_path / "secret.json").write_text(json.dumps(_DOCUMENT), encoding="utf-8")
        config = MagicMock(spec=ConfigurationService)
        config.get_unity_dialogues_path.return_value = str(tmp_path / "Dialogue")

        with pytest.raises(ValueError, match="caractère interdit"):
            build_batch_download_zip(config, ["../secret.json"])


@pytest.mark.unit
class TestContentDispositionAttachment:
    """En-tête de pièce jointe encodable en latin-1, nom exact en ``filename*``."""

    def test_ascii_name_keeps_plain_filename(self) -> None:
        """Un nom ASCII reste sous la forme historique."""
        assert content_disposition_attachment("quest_arc.json") == (
            'attachment; filename="quest_arc.json"'
        )

    def test_unicode_name_travels_in_filename_star(self) -> None:
        """Accents, typographie et emoji : repli ASCII + nom exact encodé RFC 5987."""
        header = content_disposition_attachment("L’Épée_«_brisée_»_—_🐉.json")

        header.encode("latin-1")
        assert header.startswith('attachment; filename="LEpee__brisee___')
        assert (
            "filename*=UTF-8''L%E2%80%99%C3%89p%C3%A9e_%C2%AB_bris%C3%A9e_%C2%BB_"
            "%E2%80%94_%F0%9F%90%89.json"
        ) in header

    def test_name_without_ascii_letters_falls_back_to_dialogue(self) -> None:
        """Sans aucune lettre ASCII, le repli reste un nom utilisable."""
        header = content_disposition_attachment("🐉.json")

        assert header.startswith('attachment; filename="dialogue.json"; ')
