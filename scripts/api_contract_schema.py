"""Schéma OpenAPI de l'application, réduit à ce que le contrat TypeScript en lit.

Usage : ``python -m scripts.api_contract_schema <fichier>`` (appelé par ``npm run api:contract``).
"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path
from typing import Any
from unittest import mock

from pydantic.json_schema import GenerateJsonSchema

# Textes d'aide : ils changent sans que le contrat change, et varient avec la version de Python.
_PROSE_KEYS = frozenset({"description", "summary", "title", "example", "examples"})


def _without_prose(node: Any, *, names: bool = False) -> Any:
    """Copie sans les textes d'aide ; ``names`` : les clés du dictionnaire sont des noms de champs."""
    if isinstance(node, list):
        return [_without_prose(item) for item in node]
    if not isinstance(node, dict):
        return node
    return {
        key: _without_prose(value, names=key in ("properties", "schemas", "paths") and not names)
        for key, value in node.items()
        if names or key not in _PROSE_KEYS
    }


def contract_schema() -> dict[str, Any]:
    """Schéma où un champ de réponse qui a un défaut est présent, puisque l'API l'écrit toujours."""
    from api.main import app

    required_in = GenerateJsonSchema.field_is_required

    def field_is_required(self: GenerateJsonSchema, field: Any, total: bool) -> bool:
        # `exclude_if` : seul cas où la réponse omet un champ qui a un défaut.
        always_written = self.mode == "serialization" and "serialization_exclude_if" not in field
        return always_written or required_in(self, field, total)

    app.openapi_schema = None
    with mock.patch.object(GenerateJsonSchema, "field_is_required", field_is_required):
        schema = app.openapi()
    app.openapi_schema = None
    # Hors `/api/` (métriques, interface servie), les routes dépendent de l'environnement.
    routes = {path: item for path, item in schema["paths"].items() if path.startswith("/api/")}
    return _without_prose(
        {
            "openapi": schema["openapi"],
            "info": {"title": "", "version": ""},
            "paths": routes,
            "components": schema["components"],
        }
    )


def contract_fingerprint(schema: dict[str, Any]) -> str:
    """Empreinte écrite en tête des fichiers générés, comparée par ``tests/test_api_contract.py``."""
    return hashlib.sha256(json.dumps(schema, sort_keys=True).encode()).hexdigest()[:16]


if __name__ == "__main__":
    # Vers un fichier : la sortie standard porte les logs de l'application.
    dumped = contract_schema()
    Path(sys.argv[1]).write_text(
        json.dumps({"fingerprint": contract_fingerprint(dumped), "schema": dumped}), encoding="utf-8"
    )
