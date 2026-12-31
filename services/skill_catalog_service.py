"""Catalogue des compétences : celles de Notion, à défaut celles du CSV Unity."""
from pathlib import Path
from typing import List, Optional

from services.skill_check_catalog import SkillCheckCatalogEntry, load_skill_entries


class SkillCatalogService:
    """Compétences qu'un test peut nommer, à jour après une synchro Notion sans redémarrer."""

    def __init__(self, csv_path: Optional[Path] = None):
        """Prépare le catalogue.

        Args:
            csv_path: CSV à lire seul, sans Notion ; ``None`` = Notion, puis ``SkillCatalog.csv``.
        """
        self.csv_path = csv_path

    def load_skill_entries(self) -> List[SkillCheckCatalogEntry]:
        """Entrées compétence (id Unity + libellé)."""
        return load_skill_entries(self.csv_path)

    def load_skills(self) -> List[str]:
        """Identifiants Unity triés, utilisables dans ``Attribut+Compétence:DD``."""
        return [entry.id for entry in self.load_skill_entries()]
