"""Valeurs écrites des deux côtés : le front recopie des constantes que le serveur fait vivre.

Aucune route ne les expose ; un écart ne se voyait qu'à l'usage (modèle remplacé d'un seul côté,
réglage refusé par le serveur). Lecture textuelle : ces constantes sont des littéraux.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

import services.dialogue_flag_thresholds as flag_thresholds
from constants import Defaults, ModelNames, PlayableCharacters
from core.llm.provider_call import REQUEST_DEADLINE_SECONDS

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend" / "src"
CONSTANTS_TS = (FRONTEND / "constants.ts").read_text(encoding="utf-8")


def _block(source: str, declaration: str) -> str:
    """Corps d'un littéral TypeScript, de sa déclaration à l'accolade ou au crochet fermant."""
    match = re.search(rf"{re.escape(declaration)}[^=]*=\s*[\[{{](.*?)\n[\]}}]", source, re.DOTALL)
    assert match, f"{declaration} introuvable"
    return match.group(1)


def _number(path: str, name: str) -> int:
    source = (FRONTEND / path).read_text(encoding="utf-8")
    match = re.search(rf"export const {name} = ([\d_]+)", source)
    assert match, f"{name} introuvable dans {path}"
    return int(match.group(1).replace("_", ""))


def _frontend_model_names() -> dict[str, str]:
    return dict(re.findall(r"(\w+): '([^']+)'", _block(CONSTANTS_TS, "export const MODEL_NAMES")))


def test_model_names_match() -> None:
    names = _frontend_model_names()
    assert names
    assert names == {key: getattr(ModelNames, key) for key in names}
    assert set(ModelNames.CURRENT_OPENAI_MODELS) == set(names.values())


def test_legacy_model_ids_lead_to_the_same_models() -> None:
    names = _frontend_model_names()
    entries = re.findall(
        r"'([^']+)': MODEL_NAMES\.(\w+)", _block(CONSTANTS_TS, "export const LEGACY_MODEL_ID_MAP")
    )
    assert {old: names[role] for old, role in entries} == ModelNames.LEGACY_MODEL_ID_MAP


def test_models_refusing_reasoning_none_match() -> None:
    names = _frontend_model_names()
    listed = re.findall(
        r"MODEL_NAMES\.(\w+)", _block(CONSTANTS_TS, "export const MODELS_WITHOUT_REASONING_NONE")
    )
    assert {names[role] for role in listed} == ModelNames.MODELS_WITHOUT_REASONING_NONE


def test_default_model_is_the_configured_one() -> None:
    role = re.search(r"export const DEFAULT_MODEL = MODEL_NAMES\.(\w+)", CONSTANTS_TS)
    assert role
    config = json.loads((ROOT / "config" / "llm_config.json").read_text(encoding="utf-8"))
    assert _frontend_model_names()[role.group(1)] == config["default_model"]


def test_playable_characters_match() -> None:
    source = (FRONTEND / "utils" / "sceneDramatis.ts").read_text(encoding="utf-8")
    names = re.findall(r"""^\s+(?:'([^']+)'|"([^"]+)"),""", _block(source, "PLAYABLE_CHARACTERS"), re.M)
    assert tuple(single or double for single, double in names) == PlayableCharacters.NAMES


@pytest.mark.parametrize(
    ("path", "name", "expected"),
    [
        ("utils/graphGenerationSettings.ts", "GRAPH_AUTO_CONTEXT_TOKENS", Defaults.CONTEXT_TOKENS),
        ("utils/sceneGenerationSettings.ts", "MAX_COMPLETION_TOKENS", Defaults.MAX_COMPLETION_TOKENS),
    ],
)
def test_token_limits_match(path: str, name: str, expected: int) -> None:
    assert _number(path, name) == expected


def test_flag_thresholds_match() -> None:
    source = (FRONTEND / "constants" / "dialogueFlagThresholds.ts").read_text(encoding="utf-8")
    values = {name: int(value) for name, value in re.findall(r"export const (\w+) = (\d+)", source)}
    assert values
    assert values == {name: getattr(flag_thresholds, name) for name in values}


def test_the_browser_waits_longer_than_the_server_for_an_answer() -> None:
    """Dans l'autre ordre, l'écran abandonne une réponse que le serveur paie jusqu'au bout."""
    timeouts = dict(re.findall(r"(\w+): (\d+),", _block(CONSTANTS_TS, "export const API_TIMEOUTS")))
    nginx = (ROOT / "docs" / "deployment" / "nginx.conf.example").read_text(encoding="utf-8")
    proxy_seconds = min(int(seconds) for seconds in re.findall(r"proxy_read_timeout (\d+)s", nginx))
    assert REQUEST_DEADLINE_SECONDS < int(timeouts["MODEL_ANSWER"]) / 1000 < proxy_seconds
