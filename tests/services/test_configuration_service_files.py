"""Fichiers de configuration : une écriture ratée ou un fichier illisible ne perd aucune clé."""
from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

from services import configuration_service
from services.configuration_service import ConfigurationService

_CONFIG = {"default_model": "modele-a", "available_models": [], "fallback_chain": ["modele-a"]}


@pytest.fixture
def llm_config_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Vraie écriture, dans un dossier temporaire."""
    path = tmp_path / "config" / "llm_config.json"
    path.parent.mkdir()
    path.write_text(json.dumps(_CONFIG), encoding="utf-8")
    monkeypatch.setattr(configuration_service, "LLM_CONFIG_FILE_PATH", path)
    return path


def test_failed_write_keeps_the_previous_file(
    llm_config_file: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Une écriture ratée est annoncée et laisse le fichier d'avant, entier."""
    service = ConfigurationService()
    before = llm_config_file.read_bytes()

    def _disk_full(_source: Path, _target: Path) -> None:
        raise OSError("disque plein")

    monkeypatch.setattr(os, "replace", _disk_full)

    assert service.save_llm_config({"default_model": "modele-b"}) is False
    assert llm_config_file.read_bytes() == before


@pytest.mark.parametrize(
    "content",
    [b'{"default_model": "modele-a", "avai', b'{"default_model": "mod\xc3'],
    ids=["tronque", "utf8-coupe"],
)
def test_file_unreadable_at_startup_is_never_rewritten(
    llm_config_file: Path, content: bytes
) -> None:
    """Le service tourne alors sur des valeurs par défaut : les écrire effacerait le reste."""
    llm_config_file.write_bytes(content)
    service = ConfigurationService()

    assert service.save_llm_config({"default_model": "modele-b"}) is False
    with pytest.raises(OSError):
        service.upsert_llm_model({"api_identifier": "modele-c"})

    assert llm_config_file.read_bytes() == content


def test_adding_a_model_keeps_the_other_keys(llm_config_file: Path) -> None:
    """La relecture rend le modèle ajouté et tout le reste ; le fichier versionné n'a pas bougé."""
    before = llm_config_file.read_bytes()
    ConfigurationService().upsert_llm_model({"api_identifier": "modele-c"})

    assert ConfigurationService().get_llm_config() == {
        **_CONFIG,
        "available_models": [{"api_identifier": "modele-c"}],
    }
    assert llm_config_file.read_bytes() == before
    assert sorted(p.name for p in llm_config_file.parent.iterdir()) == [
        "llm_config.json",
        "llm_config.local.json",
    ]
