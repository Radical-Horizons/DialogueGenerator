"""Python de référence : écrit dans ``.python-version``, suivi par la CI et le déploiement."""

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REFERENCE = (ROOT / ".python-version").read_text(encoding="utf-8").strip()


def _read(relative_path: str) -> str:
    """Texte d'un fichier du dépôt."""
    return (ROOT / relative_path).read_text(encoding="utf-8")


def _floor(relative_path: str, pattern: str) -> int:
    """Version mineure plancher écrite dans un fichier."""
    found = re.search(pattern, _read(relative_path))
    assert found, f"plancher introuvable dans {relative_path}"
    return int(found.group(1))


def test_ci_runs_on_the_reference() -> None:
    """Une version recopiée dans un job finit par différer de celle du serveur."""
    files = [*(ROOT / ".github").rglob("*.yml")]
    texts = [path.read_text(encoding="utf-8") for path in files]
    copies = {
        version
        for text in texts
        for version in re.findall(r"^\s*python-version:\s*[\"']?([\d.]+)", text, re.MULTILINE)
    }

    assert copies <= {REFERENCE}
    assert any("setup-python" in text for text in texts)


def test_every_floor_is_the_same_and_below_the_reference() -> None:
    """Verrous, ruff et installation du venv acceptent les mêmes versions de Python."""
    floors = {
        "verrous": _floor("scripts/lock-python-deps.cjs", r"'3\.(\d+)'"),
        "ruff": _floor("ruff.toml", r'target-version = "py3(\d+)"'),
        "setup": _floor("scripts/setup-venv.ps1", r"Minor -lt (\d+)"),
        "verify": _floor("scripts/verify-venv.ps1", r"minor -lt (\d+)"),
    }

    assert len(set(floors.values())) == 1, floors
    assert floors["ruff"] <= int(REFERENCE.split(".")[1])
    assert sys.version_info[1] >= floors["ruff"]
