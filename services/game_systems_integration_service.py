"""Catalogue d'intégration des systèmes de jeu utilisables par les dialogues."""

from __future__ import annotations

from models.game_systems import (
    GameSystemFamily,
    GameSystemsIntegrationCatalogResponse,
    RuntimeSourceStatus,
)


class GameSystemsIntegrationService:
    """Construit le catalogue FR94 sans dépendre d'une connexion runtime."""

    def get_catalog(self) -> GameSystemsIntegrationCatalogResponse:
        """Retourne les familles FR94 et un état runtime non bloquant par défaut."""
        return GameSystemsIntegrationCatalogResponse(
            families=[
                GameSystemFamily(
                    id="attributes_skills",
                    label="Caractéristiques & Compétences",
                    description="Tests tentables : caractéristique + compétence + modificateurs vs DD.",
                ),
                GameSystemFamily(
                    id="effort",
                    label="Gestion de l'Effort",
                    description="Réserve de 10 PE par défaut, coûts d'Effort, réponses grisées si la réserve ne suffit pas.",
                ),
                GameSystemFamily(
                    id="reputation",
                    label="Réputation",
                    description="Admiration, Prestige et Crainte avec cible sociale et paliers calculés.",
                ),
            ],
            runtime_source=RuntimeSourceStatus(
                status="disconnected",
                label="Données du jeu (Unity, API ou fichier)",
                editing_blocked=False,
                message="Jeu non connecté : modification possible ici, valeurs simulées.",
            ),
        )
