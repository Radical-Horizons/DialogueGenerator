"""Tests pour la chaîne de fallback LLM (ConfigurationService.get_llm_fallback_chain)."""
import json
from pathlib import Path
from typing import Any

import pytest

from services import configuration_service
from services.configuration_service import ConfigurationService

_CHAIN = ["gpt-5.6-terra", "labs-mistral-small-creative"]


@pytest.mark.parametrize(
    ("shipped", "expected"),
    [({}, []), ({"fallback_chain": []}, []), ({"fallback_chain": _CHAIN}, _CHAIN)],
    ids=["absente", "vide", "deux modèles, ordre gardé"],
)
def test_fallback_chain_is_read_from_the_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, shipped: dict[str, Any], expected: list[str]
) -> None:
    """Absente ou vide : pas de repli. Avec deux modèles : ordre respecté, et exposée telle quelle."""
    path = tmp_path / "llm_config.json"
    path.write_text(
        json.dumps({"api_key_env_var": "OPENAI_API_KEY", "available_models": [], **shipped}),
        encoding="utf-8",
    )
    monkeypatch.setattr(configuration_service, "LLM_CONFIG_FILE_PATH", path)

    service = ConfigurationService()

    assert service.get_llm_fallback_chain() == expected
    assert service.get_llm_config().get("fallback_chain") == shipped.get("fallback_chain")
