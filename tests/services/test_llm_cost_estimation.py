"""Le taux USD → EUR n'est écrit qu'à un endroit : sinon deux écrans afficheraient deux coûts."""
import re
from pathlib import Path

from services.llm_cost_estimation import USD_TO_EUR_RATE

_ROOT = Path(__file__).resolve().parents[2]
_LITERAL_RATE = re.compile(r"^\s*\w*(?:USD_TO_EUR|EUR_PER_USD|EUR_RATE)\w*\s*(?::[^=\n]+)?=\s*[\d.]", re.MULTILINE)


def test_exchange_rate_is_written_once() -> None:
    """Une seule affectation littérale du taux dans le code de l'application."""
    sources = [
        path.relative_to(_ROOT).as_posix()
        for folder in ("api", "core", "factories", "models", "services")
        for path in (_ROOT / folder).rglob("*.py")
        if _LITERAL_RATE.search(path.read_text(encoding="utf-8"))
    ]

    assert sources == ["services/llm_cost_estimation.py"]
    assert USD_TO_EUR_RATE == 0.92
