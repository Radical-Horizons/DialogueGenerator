"""Premier déploiement après l'arrivée des surcharges locales : rien de réglé sur le serveur ne se perd."""
from __future__ import annotations

import json
from pathlib import Path
import subprocess
from typing import Any

import pytest

from scripts.keep_server_config import keep_server_config
from services.layered_config import LLM_CONFIG_COLLECTIONS, LayeredConfigFile

CONFIG = "config/llm_config.json"
STATUS = "data/gdd_notion_sync/status.json"


def _model(name: str, **fields: Any) -> dict[str, Any]:
    return {"api_identifier": name, "client_type": "openrouter", **fields}


def _write(path: Path, content: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(content), encoding="utf-8")


@pytest.fixture
def server(tmp_path: Path) -> Path:
    """Dépôt en ancienne version, sauvegardé avec les réglages du serveur, puis mis à jour."""
    root, backup = tmp_path / "serveur", tmp_path / "sauvegarde"
    _write(root / CONFIG, {"default_model": "a", "available_models": [_model("a"), _model("b")]})
    _write(root / STATUS, {"last_success": None})

    def _git(*arguments: str) -> str:
        identity = ["-c", "user.name=t", "-c", "user.email=t@t.invalid"]
        done = subprocess.run(
            ["git", *identity, *arguments], cwd=root, check=True, capture_output=True, text=True
        )
        return done.stdout

    _git("init", "-q")
    _git("add", ".")
    _git("commit", "-q", "-m", "ancienne")
    backup.mkdir()
    (backup / "commit.txt").write_text(_git("rev-parse", "HEAD"), encoding="utf-8")
    _write(
        backup / "fichiers" / CONFIG,
        {"default_model": "a", "available_models": [_model("a", max_tokens=9), _model("sur-place")]},
    )
    _write(backup / "fichiers" / STATUS, {"last_success": True})

    _write(root / CONFIG, {"default_model": "c", "available_models": [_model("a"), _model("b"), _model("c")]})
    (root / STATUS).unlink()
    return root


def _effective(server: Path) -> dict[str, Any]:
    return LayeredConfigFile(server / CONFIG, LLM_CONFIG_COLLECTIONS).load()


def test_server_changes_apply_to_the_new_version(server: Path) -> None:
    """Modèle retouché, retiré et ajouté sur place ; les nouveautés de la version arrivent."""
    report = keep_server_config(server, server.parent / "sauvegarde")

    assert _effective(server) == {
        "default_model": "c",
        "available_models": [_model("a", max_tokens=9), _model("c"), _model("sur-place")],
    }
    assert json.loads((server / STATUS).read_text(encoding="utf-8")) == {"last_success": True}
    assert len(report) == 2


def test_hand_edited_base_joins_the_existing_override(server: Path) -> None:
    """Déploiement suivant, base retouchée à la main : la surcharge déjà là n'est pas remplacée."""
    _write(server / "config/llm_config.local.json", {"temperature": 0.1})

    keep_server_config(server, server.parent / "sauvegarde")

    assert _effective(server)["temperature"] == 0.1
    assert _model("sur-place") in _effective(server)["available_models"]


def test_unreadable_server_file_does_not_block_the_deployment(server: Path) -> None:
    """Entre ``git reset`` et le redémarrage, un arrêt laisserait le serveur à moitié à jour."""
    (server.parent / "sauvegarde/fichiers" / CONFIG).write_text("{", encoding="utf-8")

    report = keep_server_config(server, server.parent / "sauvegarde")

    assert "illisible" in report[0]
    assert _effective(server)["default_model"] == "c"
