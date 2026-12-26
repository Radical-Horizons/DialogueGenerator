"""Forme réduite des listes de fiches GDD (``?fields=index``)."""
from typing import Any, Literal, Optional

GddListFields = Literal["index"]


def gdd_list_data(record: dict[str, Any], fields: Optional[GddListFields]) -> dict[str, Any]:
    """Données d'une fiche dans une liste : la fiche entière, ou son index.

    L'index porte tout ce que la scène lit pour reconnaître une fiche
    (``frontend/src/utils/gddEntityNames.ts``, ``sceneSheet.ts``). En retirer l'alias ferait
    partir une génération sans la fiche du personnage, sans aucune erreur.

    Args:
        record: Fiche du GDD.
        fields: ``"index"`` pour la forme réduite, ``None`` pour la fiche entière.

    Returns:
        La fiche elle-même, ou ``{Nom, notion_page_id, values: {Alias}}`` sans les clés
        qu'elle n'a pas.
    """
    if fields is None:
        return record
    index: dict[str, Any] = {key: record[key] for key in ("Nom", "notion_page_id") if key in record}
    values = record.get("values")
    if isinstance(values, dict) and values.get("Alias"):
        index["values"] = {"Alias": values["Alias"]}
    return index
