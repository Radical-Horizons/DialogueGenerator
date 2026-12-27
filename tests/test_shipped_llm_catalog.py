"""Catalogue de modèles livré : chaque entrée est complète, tarifée et servie par un client connu."""

import json
from pathlib import Path
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parents[1]
CONFIG: dict[str, Any] = json.loads((ROOT / "config" / "llm_config.json").read_text(encoding="utf-8"))
PRICING: dict[str, Any] = json.loads((ROOT / "config" / "llm_pricing.json").read_text(encoding="utf-8"))["models"]
MODELS: list[dict[str, Any]] = CONFIG["available_models"]
IDENTIFIERS = [model["api_identifier"] for model in MODELS]


@pytest.mark.parametrize("model", MODELS, ids=IDENTIFIERS)
def test_model_is_complete_and_priced(model: dict[str, Any]) -> None:
    """Sans tarif, un appel passerait pour gratuit ; sans client connu, il échouerait."""
    assert model["display_name"]
    assert model["client_type"] in {"openai", "mistral", "openrouter"}
    assert model["parameters"]
    price = PRICING[model["api_identifier"]]
    assert price["input_price_per_1M"] > 0 and price["output_price_per_1M"] > 0


def test_default_model_and_fallbacks_are_in_the_catalogue() -> None:
    """Un modèle retiré du catalogue ne reste ni par défaut ni en repli."""
    assert {CONFIG["default_model"], *CONFIG["fallback_chain"]} <= set(IDENTIFIERS)
    assert len(IDENTIFIERS) == len(set(IDENTIFIERS))
