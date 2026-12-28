"""Réglages qui changent le contenu d'un prompt : champs des fiches, organisation, vocabulaire, guides.

Un seul objet, pour qu'aucune voie de génération n'en transmette une partie seulement.
"""
from __future__ import annotations

from typing import Any, Dict, List, Literal, Mapping, Optional

from pydantic import BaseModel, Field

from services.context_field_defaults import default_field_paths

OrganizationMode = Literal["default", "narrative", "minimal"]
VocabularyMode = Literal["all", "auto", "none"]


class PromptSettings(BaseModel):
    """Réglages de contenu, communs à l'ouverture et à toutes les générations du graphe."""

    field_configs: Optional[Dict[str, List[str]]] = Field(
        None,
        description=(
            "Champs gardés dans une fiche entière, par type d'élément ; un type absent garde "
            "toute la fiche. Les champs essentiels partent toujours."
        ),
    )
    organization_mode: OrganizationMode = Field(
        "narrative", description="Ordre des champs d'une fiche dans le prompt"
    )
    vocabulary_config: Optional[Dict[str, VocabularyMode]] = Field(
        None, description="Termes du vocabulaire envoyés, par niveau ; absent = aucun"
    )
    include_narrative_guides: bool = Field(True, description="Envoyer les guides narratifs")

    def prompt_settings(self) -> PromptSettings:
        """Ces seuls réglages, tirés d'une demande qui les porte avec d'autres champs."""
        return PromptSettings(**{name: getattr(self, name) for name in PromptSettings.model_fields})

    def reads_context_for_vocabulary(self) -> bool:
        """Vrai si un niveau ne garde que les termes cités dans le contexte."""
        return "auto" in (self.vocabulary_config or {}).values()

    def chosen_fields(self, context_config: Mapping[str, Any]) -> Optional[Dict[str, List[str]]]:
        """Champs choisis, essentiels en tête ; ``None`` si aucun type n'a de choix.

        Args:
            context_config: Contenu de ``context_config.json``.
        """
        if not self.field_configs:
            return None
        _defaults, essential = default_field_paths(context_config)
        return {
            kind: list(dict.fromkeys([*essential.get(kind, []), *paths]))
            for kind, paths in self.field_configs.items()
        }
