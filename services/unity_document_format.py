"""Version et forme canonique d'un dialogue Unity : le seul endroit du backend qui les connaît.

Un dialogue lu pour être ouvert, enregistré, versionné, archivé, contrôlé ou exporté passe par
``to_canonical_document`` : un ancien fichier (liste nue de répliques, version antérieure,
réponses sans identifiant) prend la forme d'aujourd'hui en mémoire. Le fichier n'est pas réécrit
pour autant : il change de forme au premier enregistrement de sa scène.

Exception : les lectures en masse qui n'en tirent que des comptes et des textes (liste des scènes,
métadonnées, index de recherche, scènes citées par une fiche du GDD, ``scripts/infer_scene_places.py``)
lisent le JSON brut et admettent elles-mêmes la liste nue. Un changement de format qui toucherait
les champs qu'elles lisent est à y reporter.

Le frontend a la même version dans ``frontend/src/utils/unitySchemaVersion.ts`` ;
``tests/services/test_unity_document_format.py`` compare les deux au schéma partagé avec Unity.
"""
from __future__ import annotations

from typing import Any

from services.document_choice_id_service import ensure_document_choice_ids

UNITY_SCHEMA_VERSION = "1.2.0"

_OLDER_SCHEMA_VERSIONS = frozenset({"1.0", "1.0.0", "1.1", "1.1.0"})


def empty_document() -> dict[str, Any]:
    """Dialogue sans réplique, à la version courante."""
    return {"schemaVersion": UNITY_SCHEMA_VERSION, "nodes": []}


def to_canonical_document(raw: object) -> dict[str, Any]:
    """Amène un dialogue lu à la forme canonique, sans rien perdre de ce qu'il porte.

    L'objet reçu est modifié : le passer fraîchement lu, ou copié.

    Args:
        raw: Contenu JSON décodé, liste de répliques ou objet.

    Returns:
        Document à la version courante, chaque réponse portant un ``choiceId``. Une version
        inconnue (plus récente que l'application) est laissée telle quelle.

    Raises:
        ValueError: Ni une liste, ni un objet.
    """
    if isinstance(raw, list):
        document: dict[str, Any] = {"schemaVersion": UNITY_SCHEMA_VERSION, "nodes": raw}
    elif isinstance(raw, dict):
        document = raw
        version = str(raw.get("schemaVersion") or "").strip()
        if not version:
            document = {**raw, "schemaVersion": UNITY_SCHEMA_VERSION}
        elif version in _OLDER_SCHEMA_VERSIONS:
            document["schemaVersion"] = UNITY_SCHEMA_VERSION
    else:
        raise ValueError("Le dialogue doit être un objet ou une liste de répliques")
    return ensure_document_choice_ids(document, in_place=True)
