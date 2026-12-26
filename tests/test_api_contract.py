"""Les types TypeScript générés suivent le schéma OpenAPI (``npm run api:contract``)."""

import re
from pathlib import Path

import pytest

from scripts.api_contract_schema import contract_fingerprint, contract_schema

GENERATED = Path(__file__).resolve().parents[1] / "frontend/src/api/generated"


@pytest.mark.parametrize("name", ["schema.ts", "contract.ts"])
def test_generated_types_match_current_schema(name: str) -> None:
    """Un schéma modifié sans régénérer laisserait l'interface vérifiée contre l'ancien contrat."""
    header = (GENERATED / name).read_text(encoding="utf-8")[:200]
    written = re.search(r"^// Schéma : (\w+)$", header, re.M)
    assert written is not None
    assert written[1] == contract_fingerprint(contract_schema()), (
        "Schéma d'API modifié : lancer `npm run api:contract`, puis `npm --prefix frontend run typecheck`."
    )
