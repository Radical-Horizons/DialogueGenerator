"""Base versionnée et surcharge locale : fusion, différence, retraits, fichiers illisibles."""
from __future__ import annotations

import json
from pathlib import Path
import subprocess
from typing import Any

import pytest

from services.layered_config import (
    GDD_SYNC_COLLECTIONS,
    LAYERED_FILES,
    LLM_CONFIG_COLLECTIONS,
    LLM_PRICING_COLLECTIONS,
    ConfigUnreadableError,
    LayeredConfigFile,
    difference,
    local_path_of,
    merge,
)

ROOT = Path(__file__).resolve().parents[2]


def _model(name: str, max_tokens: int = 1000, client: str = "openai") -> dict[str, Any]:
    return {
        "api_identifier": name,
        "client_type": client,
        "parameters": {"max_tokens": max_tokens, "default_temperature": 0.7},
    }


def _catalog(*models: dict[str, Any], **settings: Any) -> dict[str, Any]:
    return {"default_model": "a", "temperature": 0.7, "available_models": list(models), **settings}


@pytest.fixture
def config(tmp_path: Path) -> LayeredConfigFile:
    """Catalogue de deux modèles, sans surcharge."""
    path = tmp_path / "llm_config.json"
    path.write_text(json.dumps(_catalog(_model("a"), _model("b"))), encoding="utf-8")
    return LayeredConfigFile(path, LLM_CONFIG_COLLECTIONS)


def _ship(config: LayeredConfigFile, content: dict[str, Any]) -> LayeredConfigFile:
    """Déploiement : la base est remplacée, la surcharge reste."""
    config.base_path.write_text(json.dumps(content), encoding="utf-8")
    return LayeredConfigFile(config.base_path, LLM_CONFIG_COLLECTIONS)


def test_local_changes_survive_a_new_version_of_the_base(config: LayeredConfigFile) -> None:
    """Modèle ajouté, retouché et retiré sur place ; la version suivante change tout le reste."""
    config.save(_catalog(_model("a", 8000), _model("vendor/x", client="openrouter"), temperature=0.2))

    shipped = _ship(config, _catalog(_model("a"), _model("b"), _model("c"), default_model="c"))

    assert shipped.load() == {
        "default_model": "c",
        "temperature": 0.2,
        "available_models": [_model("a", 8000), _model("c"), _model("vendor/x", client="openrouter")],
    }


def test_override_holds_only_what_differs(config: LayeredConfigFile) -> None:
    """Un champ retouché ne fige pas les autres, et revenir à la base retire la surcharge."""
    config.save(_catalog(_model("a", 8000), _model("b")))
    assert json.loads(config.local_path.read_text(encoding="utf-8")) == {
        "available_models": {"a": {"parameters": {"max_tokens": 8000}}}
    }

    config.save(_catalog(_model("a"), _model("b")))
    assert not config.local_path.exists()


def test_model_retired_by_the_base_takes_its_local_changes_with_it(
    config: LayeredConfigFile,
) -> None:
    """Sans quoi une moitié de modèle, sans nom ni fournisseur, resterait au catalogue."""
    config.save(_catalog(_model("a"), _model("b", 8000)))

    shipped = _ship(config, _catalog(_model("a")))

    assert shipped.load()["available_models"] == [_model("a")]
    shipped.save(shipped.load())
    assert not shipped.local_path.exists()


def test_price_of_a_retired_model_is_dropped_unless_complete() -> None:
    """Un tarif réduit à un seul prix compterait l'autre à zéro."""
    price = {"input_price_per_1M": 1.0, "output_price_per_1M": 2.0}
    base = {"models": {"a": price, "b": price}}
    patch = difference(
        base,
        {"models": {"a": {**price, "input_price_per_1M": 3.0}, "b": price, "x": price}},
        LLM_PRICING_COLLECTIONS,
    )

    assert merge({"models": {"b": price}}, patch, LLM_PRICING_COLLECTIONS) == {
        "models": {"b": price, "x": price}
    }


@pytest.mark.parametrize(
    "effective",
    [
        {"sources": []},
        {"sources": [{"category_file": "B.json", "notion_id": "2"}]},
        {"sources": [{"category_file": "A.json", "notion_id": "9", "kind": "page"}]},
        # Deux sources pour une catégorie : plus d'identité, la liste entière est gardée.
        {"sources": [{"category_file": "A.json", "notion_id": "1"}] * 2},
        {"sources": [{"notion_id": "sans catégorie"}]},
        {"sources": [{"category_file": "A.json", "notion_id": "1"}], "included_categories": ["A"]},
        {},
    ],
)
def test_merge_undoes_difference(effective: dict[str, Any]) -> None:
    """Aller-retour exact, listes sans identité comprises."""
    base = {"sources": [{"category_file": "A.json", "notion_id": "1"}]}

    patch = json.loads(json.dumps(difference(base, effective, GDD_SYNC_COLLECTIONS)))

    assert merge(base, patch, GDD_SYNC_COLLECTIONS) == effective


@pytest.mark.parametrize("damaged", ["base", "local"])
def test_unreadable_file_is_never_overwritten(
    config: LayeredConfigFile, damaged: str, caplog: pytest.LogCaptureFixture
) -> None:
    """La lecture continue sur l'autre étage ; l'écriture effacerait ce qu'on n'a pas pu lire."""
    config.save(_catalog(_model("a"), temperature=0.2))
    path = config.base_path if damaged == "base" else config.local_path
    path.write_bytes(b'{"default_model": "mod\xc3')
    before = config.local_path.read_bytes()

    loaded = config.load()

    assert path.name in caplog.text
    assert loaded["temperature"] == (0.2 if damaged == "base" else 0.7)
    with pytest.raises(ConfigUnreadableError):
        config.save(_catalog(_model("a")))
    assert config.local_path.read_bytes() == before


def test_every_layered_file_is_shipped_and_its_override_ignored_by_git() -> None:
    """Une surcharge suivie par git repartirait à la base au déploiement suivant."""
    overrides = [local_path_of(Path(name)).as_posix() for name in LAYERED_FILES]

    tracked = subprocess.run(
        ["git", "ls-files", *LAYERED_FILES, *overrides], cwd=ROOT, check=True, capture_output=True, text=True
    ).stdout.split()
    ignored = subprocess.run(
        ["git", "check-ignore", *overrides], cwd=ROOT, check=True, capture_output=True, text=True
    ).stdout.split()

    assert sorted(tracked) == sorted(LAYERED_FILES)
    assert ignored == overrides
    for name, collections in LAYERED_FILES.items():
        base = json.loads((ROOT / name).read_text(encoding="utf-8"))
        for section, collection in collections.items():
            items = base[section].values() if collection.id_key is None else base[section]
            assert items and all(collection.usable_alone <= set(item) for item in items)
