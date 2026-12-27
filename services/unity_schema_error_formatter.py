"""Formatage des erreurs jsonschema en messages utilisateur français (Story 5.3 / FR51)."""
from __future__ import annotations

from typing import Any, Dict, Optional, Sequence

EMPTY_SCENE_MESSAGE = "Scène vide : écrire au moins une réplique."


def format_test_pattern_error(instance: Any) -> str:
    """Message actionnable pour un champ ``test`` hors format Unity.

    Args:
        instance: Valeur reçue (ex. ``Raison+Déplacement silencieux:9``).

    Returns:
        Message utilisateur en français, sans regex technique.
    """
    value = str(instance).strip() if instance is not None else ""
    base = (
        "Format attendu : Attribut+Compétence:DD (ex. Sociabilité+Rhétorique:8). "
        "L'attribut et la compétence ne doivent contenir ni espace, ni « : », ni « + »."
    )
    if not value:
        return base

    before_dd, _, dd_part = value.partition(":")
    if not dd_part.isdigit():
        return (
            f"{base} Valeur reçue : « {value} » — le DD après « : » doit être un nombre entier."
        )

    if "+" not in before_dd:
        return (
            f"{base} Valeur reçue : « {value} » — il manque le « + » entre attribut et compétence."
        )

    attribute, _, skill = before_dd.partition("+")
    if not attribute or not skill:
        return f"{base} Valeur reçue : « {value} »."

    if " " in attribute or " " in skill:
        spaced = attribute if " " in attribute else skill
        return (
            f"{base} Valeur reçue : « {value} » — « {spaced} » contient un espace ; "
            "utilisez le nom exact de la compétence (sans espace), tel que dans le GDD."
        )

    return f"{base} Valeur reçue : « {value} »."


#: Dernier segment du chemin JSON → nom du champ tel que l'auteur le connaît.
_FIELD_LABELS: Dict[str, str] = {
    "id": "identifiant",
    "title": "titre",
    "speaker": "personnage qui parle",
    "line": "texte de la réplique",
    "nextNode": "suite",
    "choices": "réponses",
    "text": "texte d'une réponse",
    "targetNode": "suite d'une réponse",
    "traitRequirements": "trait requis",
    "trait": "trait requis",
    "minValue": "trait requis",
    "allowInfluenceForcing": "forçage par l'influence",
    "influenceThreshold": "seuil d'influence",
    "influenceDelta": "influence",
    "respectDelta": "respect",
    "test": "test",
    "skillCheck": "test",
    "attributeId": "caractéristique du test",
    "skillId": "compétence du test",
    "dc": "difficulté du test",
    "testCriticalSuccessNode": "issue d'un test",
    "testSuccessNode": "issue d'un test",
    "testFailureNode": "issue d'un test",
    "testCriticalFailureNode": "issue d'un test",
    "criticalSuccessNode": "issue d'un test",
    "successNode": "issue d'un test",
    "failureNode": "issue d'un test",
    "criticalFailureNode": "issue d'un test",
    "condition": "condition",
    "effortCost": "coût en effort",
    "isLongRest": "repos long",
    "startState": "état de départ",
    "cutsceneMode": "cinématique",
    "cutsceneImageId": "image de cinématique",
    "cutsceneId": "cinématique",
    "exitCutsceneMode": "sortie de cinématique",
    "consequences": "flag posé",
    "flag": "flag posé",
    "description": "description du flag posé",
    "schemaVersion": "version du format",
    "dialogueFlags": "flags du dialogue",
    "flagId": "flags du dialogue",
    "initialValue": "valeur initiale d'un flag",
}


def _refused_value(segments: Sequence[str], missing: Optional[str]) -> str:
    """Repli : dit où est la valeur refusée, sans jamais montrer une clé du fichier."""
    owner = "réplique" if segments[:1] == ["nodes"] else "scène"
    names = [segment for segment in (*segments, missing or "") if segment and not segment.isdigit()]
    label = _FIELD_LABELS.get(names[-1]) if names else None
    suffix = f" ({label})" if label else ""
    return f"Une valeur de cette {owner} n'est pas acceptée par Unity{suffix}."


def _missing_value(segments: Sequence[str], missing: Optional[str]) -> Optional[str]:
    """Phrase d'un champ obligatoire absent, ``None`` si le repli suffit."""
    if missing == "text" and "choices" in segments:
        return "Une réponse n'a pas de texte : l'écrire ou la supprimer."
    if missing == "nodes":
        return EMPTY_SCENE_MESSAGE
    return None


def _length_error(validator: str, limit: Any, field: str) -> Optional[str]:
    """Phrase d'une liste trop courte ou trop longue, ``None`` si le repli suffit."""
    if field == "nodes" and validator == "minItems":
        return EMPTY_SCENE_MESSAGE
    if field != "choices":
        return None
    if validator == "minItems":
        return "La liste des réponses est vide : en écrire une ou la supprimer."
    if limit == 4:
        return "Trop de choix : maximum 4 choix autorisés en mode cutscene."
    return f"Trop de choix : maximum {limit} choix autorisés pour un nœud Unity."


def schema_error_sentence(
    validator: str,
    limit: Any,
    instance: Any,
    segments: Sequence[str],
    missing: Optional[str] = None,
) -> str:
    """Phrase d'un écart au schéma Unity, tirée de la règle et du chemin, jamais du texte de jsonschema.

    La réplique n'est pas nommée : l'erreur porte son ``node_id``, l'interface y mène.

    Args:
        validator: Règle enfreinte (``required``, ``pattern``, ``maximum``…).
        limit: Valeur de la règle dans le schéma.
        instance: Valeur refusée.
        segments: Chemin JSON de la valeur.
        missing: Champ obligatoire absent, pour ``required``.
    """
    field = segments[-1] if segments else ""
    sentence: Optional[str] = None
    if "choiceEffects" in segments or "visibilityConditions" in segments:
        sentence = (
            "Une condition ou un effet de réponse est incomplet : le refaire dans Mécaniques."
            if "choices" in segments
            else "La condition d'entrée de cette réplique est incomplète : la refaire dans Mécaniques."
        )
    elif validator == "required":
        sentence = _missing_value(segments, missing)
    elif validator in ("minItems", "maxItems"):
        sentence = _length_error(validator, limit, field)
    elif validator == "pattern" and field == "test":
        sentence = format_test_pattern_error(instance)
    elif validator == "pattern" and field == "condition":
        sentence = (
            f"Condition non reconnue : « {instance} ». "
            "Choisir un flag du catalogue, avec NOT devant pour l'inverse."
        )
    elif validator == "maximum":
        sentence = f"Valeur trop grande : {instance}, {limit} au plus."
    elif validator == "minimum":
        sentence = f"Valeur trop petite : {instance}, {limit} au moins."
    return sentence or _refused_value(segments, missing)
