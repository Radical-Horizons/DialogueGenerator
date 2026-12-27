"""Fait converger presets et fiches de catalogue vers des templates.

Trois objets coexistaient pour une seule idée — « une configuration de génération que
je réutilise » : les presets (`data/presets/`, avec leur propre menu), les fiches
livrées avec l'application (`config/prebuilt_templates.json`, en lecture seule) et les
templates. L'utilisateur voyait donc un menu « Charger preset » au-dessus d'une liste
qui contenait déjà ce qu'il proposait, et des fiches qu'il ne pouvait pas modifier.

La convergence **copie** : ni les presets ni le catalogue ne sont effacés. Un marqueur
sur disque empêche la répétition, et la reprise se fait par nom pour qu'un passage
interrompu ne produise pas de doublon. Il retient l'identifiant de chaque fiche livrée : une
fiche ajoutée ensuite au catalogue arrive au démarrage suivant, une fiche que l'auteur a
supprimée ou renommée ne revient pas. Le marqueur est propre à chaque installation, donc
ignoré par git : l'ancien, versionné dans le même commit que ce service, a empêché l'import
partout où l'application est arrivée par git, production comprise. Des templates déjà là
sans marqueur ne prouvent donc rien : ce qui manque est importé.

Les objets convergés n'ont pas de propriétaire : ils sont `shared`, donc visibles et
modifiables par toute l'équipe — ce que le catalogue n'était jamais.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, FrozenSet, List, Optional

from services.atomic_io import write_text_atomic

logger = logging.getLogger(__name__)

MARKER_NAME = ".convergence-terminee"

#: Fiches livrées avant que le marqueur n'en garde la liste : c'est ce que vaut un marqueur vide.
DELIVERED_BY_AN_EMPTY_MARKER: FrozenSet[str] = frozenset(
    {
        "salutation",
        "confrontation",
        "revelation",
        "negociation",
        "recrutement",
        "cutscene",
        "test-caracteristique",
        "conversation",
        "scene-action",
        "moment-intime",
    }
)


@dataclass(frozen=True)
class ConvergenceResult:
    """Compte de ce qu'une exécution a produit."""

    from_presets: int
    from_catalog: int
    skipped: int
    already_done: bool

    @property
    def created(self) -> int:
        """Total d'objets créés pendant cet appel."""
        return self.from_presets + self.from_catalog


class TemplateConvergenceService:
    """Importe dans les templates les presets, une fois, et chaque fiche du catalogue, une fois."""

    def __init__(self, *, template_service: Any, preset_service: Any) -> None:
        """Initialise le service.

        Args:
            template_service: Service de persistance des templates (cible).
            preset_service: Service des presets (source, lue seulement).
        """
        self._templates = template_service
        self._presets = preset_service

    @property
    def _marker(self) -> Path:
        """Marqueur posé à côté des templates, pour rester avec la donnée cible."""
        return Path(self._templates.templates_dir) / MARKER_NAME

    def already_converged(self) -> bool:
        """La convergence a-t-elle déjà abouti sur ce déploiement ?"""
        return self._marker.exists()

    def _delivered_ids(self) -> Optional[FrozenSet[str]]:
        """Fiches déjà livrées sur ce déploiement ; ``None`` avant la première convergence."""
        if not self.already_converged():
            return None
        return frozenset(self._marker.read_text(encoding="utf-8").split()) or DELIVERED_BY_AN_EMPTY_MARKER

    @staticmethod
    def _payload_from_preset(preset: Any) -> Dict[str, Any]:
        """Un preset est un template auquel il manque catégorie et description."""
        configuration = preset.configuration
        if hasattr(configuration, "model_dump"):
            configuration = configuration.model_dump()
        return {
            "name": preset.name,
            "description": "Importé depuis les presets",
            "category": "Preset",
            "icon": getattr(preset, "icon", None) or "📄",
            "configuration": dict(configuration),
        }

    @staticmethod
    def _payload_from_catalog(fiche: Any) -> Dict[str, Any]:
        """Une fiche livrée devient un template ordinaire, donc modifiable."""
        configuration = fiche.configuration
        if hasattr(configuration, "model_dump"):
            configuration = configuration.model_dump()
        return {
            "name": fiche.name,
            "description": fiche.description,
            "category": fiche.category,
            "icon": fiche.icon,
            "configuration": dict(configuration),
        }

    def _existing_names(self) -> set[str]:
        """Noms déjà présents côté templates, pour la reprise sans doublon."""
        return {t.name.strip() for t in self._templates.list_templates()}

    def _import(self, payloads: List[Dict[str, Any]], seen: set[str]) -> tuple[int, int]:
        """Crée ce qui manque ; retourne (créés, ignorés)."""
        created = skipped = 0
        for payload in payloads:
            name = payload["name"].strip()
            if not name or name in seen:
                skipped += 1
                continue
            self._templates.create_template(payload)
            seen.add(name)
            created += 1
        return created, skipped

    def converge(self) -> ConvergenceResult:
        """Importe les presets au premier passage, et les fiches du catalogue pas encore livrées.

        Returns:
            Le compte de ce qui a été créé et ignoré.
        """
        delivered = self._delivered_ids()
        fiches = [f for f in self._templates.list_prebuilt_templates() if f.id not in (delivered or ())]
        if delivered is not None and not fiches:
            return ConvergenceResult(0, 0, 0, already_done=True)

        seen = self._existing_names()
        presets = self._presets.list_presets() if delivered is None else []
        from_presets, skipped_presets = self._import([self._payload_from_preset(p) for p in presets], seen)
        from_catalog, skipped_catalog = self._import([self._payload_from_catalog(f) for f in fiches], seen)

        # Le marqueur n'est écrit qu'après un passage complet : une interruption laisse
        # la convergence ouverte, et la reprise par nom évite de recréer l'existant.
        now_delivered = sorted((delivered or frozenset()) | {f.id for f in fiches})
        write_text_atomic(self._marker, "".join(f"{fiche_id}\n" for fiche_id in now_delivered))

        result = ConvergenceResult(
            from_presets=from_presets,
            from_catalog=from_catalog,
            skipped=skipped_presets + skipped_catalog,
            already_done=False,
        )
        logger.info(
            "Convergence templates : %d preset(s), %d fiche(s) de catalogue, %d ignoré(s)",
            result.from_presets,
            result.from_catalog,
            result.skipped,
        )
        return result
