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
OVERRIDE = "config/llm_config.local.json"


def _model(name: str, **fields: Any) -> dict[str, Any]:
    return {"api_identifier": name, "client_type": "openrouter", **fields}


def _write(path: Path, content: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(content), encoding="utf-8")


@pytest.fixture
def server(tmp_path: Path) -> Path:
    """Dépôt encore en ancienne version, aux modèles changés sur place."""
    _write(tmp_path / CONFIG, {"default_model": "a", "available_models": [_model("a"), _model("b")]})
    identity = ["-c", "user.name=t", "-c", "user.email=t@t.invalid"]
    for arguments in (["init", "-q"], ["add", "."], ["commit", "-q", "-m", "ancienne"]):
        subprocess.run(["git", *identity, *arguments], cwd=tmp_path, check=True, capture_output=True)
    _write(
        tmp_path / CONFIG,
        {"default_model": "a", "available_models": [_model("a", max_tokens=9), _model("sur-place")]},
    )
    return tmp_path


def _update(server: Path) -> None:
    """Ce que fait ``git reset --hard`` : la base de la nouvelle version, un modèle et un défaut neufs."""
    _write(server / CONFIG, {"default_model": "c", "available_models": [_model("a"), _model("b"), _model("c")]})


def _effective(server: Path) -> dict[str, Any]:
    return LayeredConfigFile(server / CONFIG, LLM_CONFIG_COLLECTIONS).load()


def test_server_changes_apply_to_the_new_version(server: Path) -> None:
    """Modèle retouché, retiré et ajouté sur place ; les nouveautés de la version arrivent."""
    report = keep_server_config(server)
    # Déploiement coupé avant ``git reset``, puis relancé.
    assert keep_server_config(server) == report and len(report) == 1
    _update(server)

    assert _effective(server) == {
        "default_model": "c",
        "available_models": [_model("a", max_tokens=9), _model("c"), _model("sur-place")],
    }
    before = (server / OVERRIDE).read_bytes()
    subprocess.run(["git", "checkout", "-q", "--", CONFIG], cwd=server, check=True)
    assert keep_server_config(server) == []
    assert (server / OVERRIDE).read_bytes() == before


def test_existing_override_wins_over_a_hand_edited_base(server: Path) -> None:
    """La surcharge est plus récente que la base modifiée : son défaut reste, le reste s'y ajoute."""
    base = json.loads((server / CONFIG).read_text(encoding="utf-8"))
    _write(server / CONFIG, {**base, "default_model": "b"})
    _write(server / OVERRIDE, {"default_model": "sur-place", "temperature": 0.1})

    keep_server_config(server)
    _update(server)

    effective = _effective(server)
    assert (effective["default_model"], effective["temperature"]) == ("sur-place", 0.1)
    assert _model("sur-place") in effective["available_models"]


def test_unreadable_or_missing_server_file_does_not_block_the_deployment(server: Path) -> None:
    """La sauvegarde du déploiement garde le fichier abîmé ; la version livrée le remplace."""
    (server / CONFIG).write_text("{", encoding="utf-8")
    assert "illisible" in keep_server_config(server)[0]

    (server / CONFIG).unlink()
    assert keep_server_config(server) == []
    assert not (server / OVERRIDE).exists()
