"""Ce que les workflows GitHub et la suite locale se promettent l'un à l'autre."""
import json
import re
from pathlib import Path

import pytest
import yaml

pytestmark = pytest.mark.unit

ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = ROOT / ".github" / "workflows"

#: Étapes de `ci.yml` lancées sans script npm, et le script qui les joue en local.
EQUIVALENTS = {
    "python -m ruff check .": "npm run lint:python",
    "python -m pytest tests/ -v": "npm run test:backend:full",
    "npx vitest run --max-workers=2": "npm run test:frontend:vitest:full",
}
#: `playwright.pwa.config.ts` construit lui-même l'interface hors CI.
CONSTRUIT_PAR_LA_PWA = "npm --prefix frontend run build"


def _workflow(nom: str) -> dict:
    """Lit un workflow ; YAML 1.1 rend la clé ``on`` sous la forme ``True``."""
    return yaml.safe_load((WORKFLOWS / nom).read_text(encoding="utf-8"))


def _controles_de_la_ci() -> set[str]:
    """Commandes locales équivalentes aux étapes de contrôle de `ci.yml`."""
    controles = set()
    for job in _workflow("ci.yml")["jobs"].values():
        for etape in job["steps"]:
            commande = etape.get("run", "")
            if script := re.match(r"npm run ([\w:]+)", commande):
                prefixe = "npm --prefix frontend" if etape.get("working-directory") == "frontend" else "npm"
                controles.add(f"{prefixe} run {script[1]}")
            controles |= {local for ci, local in EQUIVALENTS.items() if commande.startswith(ci)}
    return controles - {CONSTRUIT_PAR_LA_PWA}


def test_la_suite_locale_joue_tout_ce_que_joue_la_ci() -> None:
    """`test:ci:local` sert de porte avant un déploiement : verte, elle annonce une CI verte."""
    scripts = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["scripts"]
    controles = _controles_de_la_ci()

    assert set(EQUIVALENTS.values()) < controles
    assert controles - set(scripts["test:ci:local"].split(" && ")) == set()
