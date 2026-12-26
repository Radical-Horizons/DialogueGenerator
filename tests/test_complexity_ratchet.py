"""Cliquet de complexité : le seuil de ``ruff.toml`` suit la pire fonction du dépôt, vers le bas."""
from __future__ import annotations

import re
import subprocess
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _worst_complexity() -> int:
    """Complexité de la pire fonction que ruff voit dans le dépôt."""
    report = subprocess.run(
        [sys.executable, "-m", "ruff", "check", ".", "--select", "C901",
         "--config", "lint.mccabe.max-complexity=10", "--output-format", "concise"],
        cwd=ROOT, capture_output=True, encoding="utf-8", check=False,
    )
    found = [int(value) for value in re.findall(r"too complex \((\d+) > 10\)", report.stdout)]
    assert found, report.stdout + report.stderr
    return max(found)


def test_threshold_is_not_above_the_worst_function() -> None:
    """La pire fonction simplifiée, le seuil descend avec elle : sa place n'est pas à reprendre."""
    config = tomllib.loads((ROOT / "ruff.toml").read_text(encoding="utf-8"))
    worst = _worst_complexity()

    assert "C901" in config["lint"]["select"]
    assert config["lint"]["mccabe"]["max-complexity"] <= worst, (
        f"La pire fonction du dépôt est à {worst} : abaisser max-complexity à {worst} dans ruff.toml."
    )
