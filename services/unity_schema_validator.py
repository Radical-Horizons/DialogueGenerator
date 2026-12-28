"""Validation d'un document contre le schéma JSON du jeu.

Le schéma (``docs/resources/dialogue-format.schema.json``) est versionné, donc présent partout, production
comprise. Absent ou illisible, c'est une installation cassée : la validation échoue, elle ne passe pas.
"""
import json
from collections import Counter
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from jsonschema import Draft7Validator, ValidationError

from services.unity_schema_error_formatter import schema_error_sentence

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


#: Code d'une règle enfreinte sur un champ, quand l'interface la distingue des autres.
_FIELD_CODES = {
    ("required", "choiceId"): "missing_choice_id",
    ("maxItems", "choices"): "schema_max_items",
    ("minItems", "choices"): "schema_min_items",
    ("pattern", "test"): "schema_pattern_test",
}


def _missing_fields(errors: List[ValidationError]) -> List[Optional[str]]:
    """Champ absent de chaque erreur ``required``, ``None`` pour les autres.

    jsonschema ne le nomme que dans son message : il rend une erreur par champ absent, dans
    l'ordre du schéma, d'où le rang de l'erreur parmi celles du même objet.
    """
    seen: Counter[Tuple[Any, ...]] = Counter()
    missing: List[Optional[str]] = []
    for error in errors:
        if error.validator != "required":
            missing.append(None)
            continue
        place = (*error.absolute_path, None, *error.absolute_schema_path)
        absent = [name for name in error.validator_value if name not in error.instance]
        missing.append(absent[seen[place]])
        seen[place] += 1
    return missing


def _error_to_structured(error: ValidationError, missing: Optional[str]) -> Dict[str, Any]:
    """Convertit une erreur jsonschema en dict structuré (code, message, path)."""
    segments = [str(part) for part in error.absolute_path]
    rule = str(error.validator)
    field = missing or (segments[-1] if segments else "")
    return {
        "code": _FIELD_CODES.get((rule, field), "validation_error"),
        "message": schema_error_sentence(rule, error.validator_value, error.instance, segments, missing),
        "path": ".".join(segments),
    }


def validate_unity_json_structured(document: Dict[str, Any]) -> Tuple[bool, List[Dict[str, Any]]]:
    """Valide un document (``schemaVersion``, ``nodes``) contre le schéma du jeu.

    Args:
        document: Document à valider, non modifié.

    Returns:
        (valide, erreurs), chaque erreur portant ``code``, ``message`` et ``path``.
    """
    found = list(Draft7Validator(load_unity_schema()).iter_errors(document))
    errors = [_error_to_structured(error, missing) for error, missing in zip(found, _missing_fields(found))]
    return not errors, errors
