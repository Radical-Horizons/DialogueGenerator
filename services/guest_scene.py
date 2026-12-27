"""Ce qu'un invité reçoit d'une scène ouverte : ce qui s'y lit, pas ce qui sert à l'écrire.

Le brief, les fiches du GDD choisies pour l'IA, les consignes de génération et les anciens textes
vivent dans les mêmes fichiers que les répliques : ouvrir la scène ne les publie pas.
"""

from __future__ import annotations

from services.unity_export_normalizer import EDITOR_ONLY_NODE_FIELDS

#: Distribution et lieu, seuls champs de la fiche que montrent les trois vues. Un champ nouveau reste
#: dans l'équipe tant qu'il n'est pas ajouté ici.
GUEST_SHEET_FIELDS = ("npcs", "pc", "place", "castDeduced")


def document_for_guest(document: dict[str, object]) -> dict[str, object]:
    """Dialogue sans les champs d'éditeur de ses nœuds."""
    nodes = document.get("nodes")
    if not isinstance(nodes, list):
        return document
    return {
        **document,
        "nodes": [
            {key: value for key, value in node.items() if key not in EDITOR_ONLY_NODE_FIELDS}
            if isinstance(node, dict)
            else node
            for node in nodes
        ],
    }


def sheet_for_guest(sheet: dict[str, object] | None) -> dict[str, object] | None:
    """Fiche de scène réduite à :data:`GUEST_SHEET_FIELDS`."""
    if sheet is None:
        return None
    return {key: sheet[key] for key in GUEST_SHEET_FIELDS if key in sheet}
