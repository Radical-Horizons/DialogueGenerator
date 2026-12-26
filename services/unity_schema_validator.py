"""Validation d'un document contre le schéma JSON du jeu.

Le schéma (``docs/resources/dialogue-format.schema.json``) est versionné, donc présent partout, production
comprise. Absent ou illisible, c'est une installation cassée : la validation échoue, elle ne passe pas.
"""
import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Tuple

from jsonschema import Draft7Validator

from services.unity_schema_error_formatter import format_test_pattern_error, is_test_field_path

SCHEMA_SOURCE = "docs/resources/dialogue-format.schema.json"
_SCHEMA_PATH = Path(__file__).resolve().parents[1] / SCHEMA_SOURCE


@lru_cache(maxsize=1)
def load_unity_schema() -> Dict[str, Any]:
    """Schéma JSON du jeu, lu une fois.

    Raises:
        OSError: Fichier absent ou illisible.
        ValueError: Fichier qui n'est pas du JSON.
    """
    return json.loads(_SCHEMA_PATH.read_text(encoding="utf-8"))


def _error_to_structured(error: Any) -> Dict[str, Any]:
    """Convertit une erreur jsonschema en dict structuré (code, message, path)."""
    path_dot = ".".join(str(p) for p in error.path) if error.path else ""
    msg = getattr(error, "message", str(error))
    validator = getattr(error, "validator", None)
    validator_value = getattr(error, "validator_value", None)
    if validator == "maxItems" and path_dot.endswith("choices"):
        limit = validator_value if isinstance(validator_value, int) else 8
        if limit == 4:
            msg = "Trop de choix : maximum 4 choix autorisés en mode cutscene."
        else:
            msg = f"Trop de choix : maximum {limit} choix autorisés pour un nœud Unity."
        return {"code": "schema_max_items", "message": msg, "path": path_dot}
    if validator == "minItems" and path_dot.endswith("choices"):
        msg = "La liste des choix ne doit pas être vide. Supprimez le bloc choices ou ajoutez un choix valide."
        return {"code": "schema_min_items", "message": msg, "path": path_dot}
    if validator == "pattern" and is_test_field_path(path_dot):
        instance = getattr(error, "instance", None)
        msg = format_test_pattern_error(instance)
        return {"code": "schema_pattern_test", "message": msg, "path": path_dot}
    code = "missing_choice_id" if "choiceId" in msg and "required" in msg.lower() else "validation_error"
    return {"code": code, "message": msg, "path": path_dot}


def validate_unity_json_structured(document: Dict[str, Any]) -> Tuple[bool, List[Dict[str, Any]]]:
    """Valide un document (``schemaVersion``, ``nodes``) contre le schéma du jeu.

    Args:
        document: Document à valider, non modifié.

    Returns:
        (valide, erreurs), chaque erreur portant ``code``, ``message`` et ``path``.
    """
    errors = [_error_to_structured(error) for error in Draft7Validator(load_unity_schema()).iter_errors(document)]
    return not errors, errors
