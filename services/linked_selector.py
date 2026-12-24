import logging
from typing import Optional

from core.context.context_builder import ContextBuilder

logger = logging.getLogger(__name__)

class LinkedSelectorService:
    """Service responsible for selecting and managing linked GDD elements for dialogue context.

    ``get_elements_to_select`` donne les éléments du GDD (toutes catégories confondues)
    à sélectionner avec des personnages et des lieux donnés.
    """

    _IGNORE_VALUES = {"-- None --", "-- All --", ""}

    def __init__(self, context_builder: ContextBuilder):
        """Initializes the LinkedSelectorService."""
        self.context_builder = context_builder
        logger.info("LinkedSelectorService initialized.")

    def get_elements_to_select(
        self,
        character_a: Optional[str],
        character_b: Optional[str],
        scene_region: Optional[str],
        sub_location: Optional[str],
    ) -> set[str]:
        """Retourne l'ensemble des noms d'éléments à cocher automatiquement.

        * Ajoute les persos et lieux renseignés.
        * Ajoute les éléments liés obtenus via ``ContextBuilder.get_linked_elements``.
        """
        elements_to_select: set[str] = set()

        # Normalisation des entrées (remplacer valeurs ignorées par None)
        char_a = character_a if character_a not in self._IGNORE_VALUES else None
        char_b = character_b if character_b not in self._IGNORE_VALUES else None

        location_names: list[str] = []
        if sub_location and sub_location not in self._IGNORE_VALUES:
            location_names.append(sub_location)
        elif scene_region and scene_region not in self._IGNORE_VALUES:
            location_names.append(scene_region)

        # --------------------------------------------------------------
        # Personnage A
        # --------------------------------------------------------------
        if char_a:
            elements_to_select.add(char_a)
            try:
                rel_a = self.context_builder.get_linked_elements(character_name=char_a)
                for _cat, items in rel_a.items():
                    elements_to_select.update(items)
            except Exception as e:
                logger.warning("get_linked_elements failed for char_a %s: %s", char_a, e)

        # --------------------------------------------------------------
        # Personnage B
        # --------------------------------------------------------------
        if char_b:
            elements_to_select.add(char_b)
            try:
                rel_b = self.context_builder.get_linked_elements(character_name=char_b)
                for _cat, items in rel_b.items():
                    elements_to_select.update(items)
            except Exception as e:
                logger.warning("get_linked_elements failed for char_b %s: %s", char_b, e)

        # --------------------------------------------------------------
        # Lieux (région ou sous-lieu)
        # --------------------------------------------------------------
        if location_names:
            elements_to_select.update(location_names)
            try:
                rel_locs = self.context_builder.get_linked_elements(location_names=location_names)
                for _cat, items in rel_locs.items():
                    elements_to_select.update(items)
            except Exception as e:
                logger.warning("get_linked_elements failed for locations %s: %s", location_names, e)

        logger.debug("Elements to select computed: %s", elements_to_select)
        return elements_to_select
