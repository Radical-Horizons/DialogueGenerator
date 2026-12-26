"""Normalisation des documents Unity avant validation/export (Epic 5 retro T1).

Retire les emplacements de choix vides (``__idx_N``), les champs ``null`` rejetés
par le schéma JSON et les chaînes legacy vides (``condition``, ``test``), ainsi que les
champs d'éditeur (``EDITOR_ONLY_*_FIELDS``), qui ne partent pas dans le jeu.
Ajoute ``choiceId`` manquants et ``targetNode`` par défaut (``END``).

Les retraits de choix et de champs d'éditeur, et la mise au format des conditions, valent
pour la copie qui part dans le jeu : à l'enregistrement, ``keep_author_input`` garde ce que
l'auteur a créé.
"""
from __future__ import annotations

import copy
import re
import unicodedata
from typing import Any, Dict, List, Optional, Tuple

from services.document_choice_id_service import ensure_document_choice_ids
from services.graph_choice_slots import INTENDED_END_FIELD, choice_has_test

# Ce que l'éditeur écrit pour lui-même dans le dialogue enregistré : la seule liste des champs
# qui ne partent pas dans le jeu. Un champ d'éditeur nouveau s'ajoute ici, et nulle part ailleurs.
EDITOR_ONLY_DOCUMENT_FIELDS = frozenset({"scene"})
EDITOR_ONLY_NODE_FIELDS = frozenset(
    {
        "contextGddContentFingerprint",
        "contextGddHash",
        "gddContextSelectionsSnapshot",
        "lastGenerationInstructions",
        "regenerationHistory",
        "status",
        "tag",
    }
)
EDITOR_ONLY_CHOICE_FIELDS = frozenset({INTENDED_END_FIELD})

_PLACEHOLDER_CHOICE_ID = re.compile(r"^__idx_\d+$")
_NULLABLE_INT_FIELDS = ("influenceDelta", "respectDelta")
_OPTIONAL_STRING_FIELDS = ("condition",)
_UNITY_FLAG_TOKEN = re.compile(r"^[A-Z][A-Z0-9_]*$")
_EXPRESSION_OPERATOR = re.compile(r"[<>=!&|]")


def normalize_unity_flag_token(raw: str) -> str:
    """Normalise un identifiant de flag Unity en ``SCREAMING_SNAKE_CASE``.

    Accepte les formes legacy générées par le LLM (ex. ``FLAG_rencontre_valkazer_init``)
    et les préfixes ``NOT `` pour les conditions de choix.

    Args:
        raw: Valeur brute ``flag`` ou ``condition``.

    Returns:
        Token conforme au schéma Unity ``^[A-Z][A-Z0-9_]*$`` (éventuellement préfixé ``NOT ``).
    """
    value = raw.strip()
    if not value:
        return value
    if _UNITY_FLAG_TOKEN.match(value):
        return value

    not_prefix = ""
    body = value
    if body.upper().startswith("NOT "):
        not_prefix = "NOT "
        body = body[4:].strip()

    if _UNITY_FLAG_TOKEN.match(body):
        return not_prefix + body

    # Translittérer d'abord : sinon la lettre accentuée disparaît (« RéparationImparfaite » → R_PARATIONIMPARFAITE).
    ascii_body = (
        unicodedata.normalize("NFKD", body).encode("ascii", "ignore").decode("ascii")
    )
    slug = re.sub(r"[^A-Za-z0-9_]+", "_", ascii_body)
    slug = re.sub(r"_+", "_", slug).strip("_").upper()
    if not slug:
        return raw
    if slug[0].isdigit():
        slug = f"FLAG_{slug}"
    return not_prefix + slug


def split_legacy_condition(value: Any) -> Optional[Tuple[str, str]]:
    """Lit une condition d'ancien format réduite à un flag (``flag`` ou ``NOT flag``).

    Miroir front : ``splitLegacyCondition`` (``frontend/src/utils/mechanicsOccurrences.ts``).

    Returns:
        ``(préfixe, flag)``, préfixe ``"NOT "`` ou vide. ``None`` pour une expression
        (``startState == 1``) : y lire un nom de flag en changerait le sens.
    """
    if not isinstance(value, str):
        return None
    stripped = value.strip()
    if not stripped or _EXPRESSION_OPERATOR.search(stripped):
        return None
    if stripped.upper().startswith("NOT "):
        return stripped[:4], stripped[4:].strip()
    return None if " " in stripped else ("", stripped)


def _normalize_consequences(consequences: Any) -> Any:
    """Normalise le bloc ``consequences`` d'un nœud."""
    if not isinstance(consequences, dict):
        return consequences
    normalized = dict(consequences)
    flag = normalized.get("flag")
    if isinstance(flag, str):
        normalized["flag"] = normalize_unity_flag_token(flag)
    return normalized


def _is_placeholder_choice(choice: Dict[str, Any]) -> bool:
    """True si le choix est un slot UI vide (ADR-008) : ni libellé, ni suite.

    ``END`` n'est pas une suite : l'éditeur l'écrit sur toute réponse sans cible.
    """
    choice_id = choice.get("choiceId")
    if not isinstance(choice_id, str) or not _PLACEHOLDER_CHOICE_ID.match(choice_id):
        return False
    text = choice.get("text", "")
    if isinstance(text, str) and text.strip():
        return False
    target = choice.get("targetNode")
    return not isinstance(target, str) or target.strip() in ("", "END")


def _remove_empty_visibility_conditions(payload: Dict[str, Any]) -> None:
    """Supprime un bloc ``visibilityConditions`` vide."""
    visibility = payload.get("visibilityConditions")
    if not isinstance(visibility, dict):
        return
    items = visibility.get("items")
    if not isinstance(items, list) or len(items) == 0:
        payload.pop("visibilityConditions", None)


def _without_editor_fields(payload: Dict[str, Any], fields: frozenset[str]) -> Dict[str, Any]:
    """Copie sans les champs d'éditeur, ordre des clés gardé."""
    return {key: value for key, value in payload.items() if key not in fields}


def _clean_choice(choice: Dict[str, Any], *, keep_author_input: bool) -> Dict[str, Any]:
    """Nettoie un choix pour conformité schéma Unity."""
    cleaned = (
        dict(choice)
        if keep_author_input
        else _without_editor_fields(choice, EDITOR_ONLY_CHOICE_FIELDS)
    )
    _remove_empty_visibility_conditions(cleaned)
    for key in _NULLABLE_INT_FIELDS:
        if cleaned.get(key) is None:
            cleaned.pop(key, None)
    for key in _OPTIONAL_STRING_FIELDS:
        value = cleaned.get(key)
        if value is None or (isinstance(value, str) and not value.strip()):
            cleaned.pop(key, None)
        elif not keep_author_input and split_legacy_condition(value) is not None:
            cleaned[key] = normalize_unity_flag_token(value)
    test_value = cleaned.get("test")
    if test_value is None or (isinstance(test_value, str) and not test_value.strip()):
        cleaned.pop("test", None)
    target = cleaned.get("targetNode")
    if not isinstance(target, str) or not target.strip():
        if keep_author_input and choice_has_test(cleaned):
            # Ses quatre issues la mènent : ``END`` n'est que le champ requis par le jeu.
            cleaned.pop("targetNode", None)
        else:
            cleaned["targetNode"] = "END"
    return cleaned


def _clean_node(node: Dict[str, Any], *, keep_author_input: bool) -> Dict[str, Any]:
    """Nettoie un nœud Unity (choix, champs d'éditeur, titre vide)."""
    cleaned = (
        dict(node) if keep_author_input else _without_editor_fields(node, EDITOR_ONLY_NODE_FIELDS)
    )
    _remove_empty_visibility_conditions(cleaned)
    if cleaned.get("title") == "":
        cleaned.pop("title", None)
    if "consequences" in cleaned:
        cleaned["consequences"] = _normalize_consequences(cleaned.get("consequences"))
    choices = cleaned.get("choices")
    if isinstance(choices, list):
        filtered: List[Dict[str, Any]] = []
        for choice in choices:
            if not isinstance(choice, dict):
                continue
            if not _is_placeholder_choice(choice):
                filtered.append(_clean_choice(choice, keep_author_input=keep_author_input))
            elif keep_author_input:
                # Tel quel : c'est à l'auteur de l'écrire ou de le retirer.
                filtered.append(choice)
        if filtered:
            cleaned["choices"] = filtered
        else:
            cleaned.pop("choices", None)
    return cleaned


def normalize_unity_export_document(
    document: Dict[str, Any],
    *,
    in_place: bool = False,
    keep_author_input: bool = False,
) -> Dict[str, Any]:
    """Normalise un document Unity canonique pour validation/export.

    Args:
        document: Document ``{ schemaVersion, nodes, … }``.
        in_place: Si True, modifie ``document`` directement.
        keep_author_input: Si True (enregistrement), garde les choix encore sans
            texte ni cible, même à test, que l'export retire, les champs d'éditeur, les
            conditions telles que saisies, et n'écrit pas ``END`` sur une réponse testée.

    Returns:
        Document normalisé (copie profonde par défaut).
    """
    doc = document if in_place else copy.deepcopy(document)
    if not keep_author_input:
        for field in EDITOR_ONLY_DOCUMENT_FIELDS:
            doc.pop(field, None)
    ensure_document_choice_ids(doc, in_place=True)
    nodes = doc.get("nodes")
    if isinstance(nodes, list):
        doc["nodes"] = [
            _clean_node(node, keep_author_input=keep_author_input)
            for node in nodes
            if isinstance(node, dict)
        ]
    return doc
