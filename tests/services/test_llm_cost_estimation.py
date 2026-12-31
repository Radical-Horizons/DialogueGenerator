"""Le taux USD → EUR n'est écrit qu'une fois par côté : sinon deux écrans afficheraient deux coûts."""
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


def test_the_screen_converts_at_the_same_rate() -> None:
    """Le front convertit les coûts réels au taux du serveur, qui convertit les estimations."""
    source = (_ROOT / "frontend/src/utils/formatCurrency.ts").read_text(encoding="utf-8")

    assert re.findall(r"USD_TO_EUR_RATE = ([\d.]+)", source) == [str(USD_TO_EUR_RATE)]
