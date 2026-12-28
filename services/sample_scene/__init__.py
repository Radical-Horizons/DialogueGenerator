"""Scène d'exemple livrée avec l'application : lisible et jouable par tous, écrite par personne.

Elle vit dans le dépôt, à côté de ce module, jamais dans le dossier des scènes ni dans l'index : ce
qui parcourt l'un ou l'autre (liste, recherche, sauvegardes, renommage, exports) ne la voit donc pas.
``DialogueAccess`` et ``refuse_sample_scene`` (``services/dialogue_access.py``) la gardent en lecture
seule ; ils ne la reconnaissent que par ``is_sample_scene``.
"""

from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass
from functools import lru_cache
import json
from pathlib import Path

from services.document_id_validation import validate_document_id

#: Identifiant que nulle scène ne porte : l'interface tire ``scene_`` suivi de huit chiffres
#: hexadécimaux, ``expand-tree`` part du titre, et le suffixe, tiré au hasard, écarte un ancien
#: fichier nommé à la main. Aucune ne peut naître dessous : ``write_document`` la refuse.
SAMPLE_SCENE_ID = "exemple-passeur-du-gue-7c1f4e2a"

_SAMPLE_SCENE_FILE = Path(__file__).with_name("passeur-du-gue.json")


@dataclass(frozen=True)
class SampleScene:
    """Contenu de l'exemple : dialogue canonique, fiche de scène, positions des cartes."""

    document: dict[str, object]
    scene: dict[str, object]
    layout: dict[str, object]


def is_sample_scene(document_id: str) -> bool:
    """Vrai si cet identifiant désigne la scène d'exemple.

    La casse ne compte pas (le disque Windows l'ignore), ni ``.json`` ni les espaces de bord, que
    ``validate_document_id`` retire.
    """
    try:
        return validate_document_id(document_id).casefold() == SAMPLE_SCENE_ID
    except ValueError:
        return False


@lru_cache(maxsize=1)
def _stored_sample_scene() -> SampleScene:
    payload = json.loads(_SAMPLE_SCENE_FILE.read_text(encoding="utf-8"))
    return SampleScene(
        document=payload["document"], scene=payload["scene"], layout=payload["layout"]
    )


def read_sample_scene() -> SampleScene:
    """Copie de l'exemple, que l'appelant peut modifier sans toucher à la suivante."""
    return deepcopy(_stored_sample_scene())
