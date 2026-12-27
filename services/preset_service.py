"""Lecture des presets sur disque et validation de références GDD."""
import json
import logging
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

from models.preset import Preset, PresetConfiguration, PresetValidationResult
from services.configuration_service import ConfigurationService
from core.context.context_builder import ContextBuilder

logger = logging.getLogger(__name__)

# Chemin par défaut du dossier presets
DIALOGUE_GENERATOR_DIR = Path(__file__).resolve().parent.parent
DEFAULT_PRESETS_DIR = DIALOGUE_GENERATOR_DIR / "data" / "presets"


class PresetService:
    """Presets de ``data/presets/{uuid}.json``, importés en templates au démarrage.

    La validation des références GDD sert aussi aux templates, de même configuration.
    """
    
    def __init__(
        self, 
        config_service: ConfigurationService,
        context_builder: ContextBuilder,
        presets_dir: Optional[Path] = None
    ):
        """Initialise le PresetService.
        
        Args:
            config_service: Service de configuration pour validation GDD
            context_builder: ContextBuilder pour accès données GDD
            presets_dir: Chemin du dossier presets (par défaut: data/presets/)
        """
        self.config_service = config_service
        self.context_builder = context_builder
        self.presets_dir = presets_dir or DEFAULT_PRESETS_DIR
        
        logger.info(f"PresetService initialisé avec dossier: {self.presets_dir}")

    @staticmethod
    def _remap_string_list(values: List[str], resolved_refs: Dict[str, str]) -> List[str]:
        """Remplace les libellés résolus et déduplique en conservant l'ordre."""
        seen: set[str] = set()
        remapped: List[str] = []
        for value in values:
            canonical = resolved_refs.get(value, value)
            if canonical not in seen:
                seen.add(canonical)
                remapped.append(canonical)
        return remapped

    def apply_resolved_refs_to_preset(self, preset: Preset, resolved_refs: Dict[str, str]) -> Preset:
        """Applique les noms canoniques GDD sur un preset.

        Args:
            preset: Preset dont les refs doivent être remappées.
            resolved_refs: Ancien libellé → nom canonique.

        Returns:
            Preset avec les refs remappées (inchangé si ``resolved_refs`` est vide).
        """
        if not resolved_refs:
            return preset

        config = preset.configuration.model_copy(deep=True)
        config.characters = self._remap_string_list(config.characters, resolved_refs)
        config.locations = self._remap_string_list(config.locations, resolved_refs)
        if config.region in resolved_refs:
            config.region = resolved_refs[config.region]
        if config.subLocation and config.subLocation in resolved_refs:
            config.subLocation = resolved_refs[config.subLocation]
        if config.selectedRegion and config.selectedRegion in resolved_refs:
            config.selectedRegion = resolved_refs[config.selectedRegion]
        if config.selectedSubLocations:
            config.selectedSubLocations = self._remap_string_list(
                config.selectedSubLocations,
                resolved_refs,
            )

        if config.contextSelections and isinstance(config.contextSelections, dict):
            selections = dict(config.contextSelections)
            for key in (
                "characters_full",
                "characters_excerpt",
                "locations_full",
                "locations_excerpt",
                "items_full",
                "items_excerpt",
                "species_full",
                "species_excerpt",
                "communities_full",
                "communities_excerpt",
            ):
                raw = selections.get(key)
                if isinstance(raw, list):
                    selections[key] = self._remap_string_list(raw, resolved_refs)
            config.contextSelections = selections

        return preset.model_copy(update={"configuration": config})

    def list_presets(self) -> List[Preset]:
        """Liste tous les presets disponibles, dans l'ordre des noms de fichiers.
        
        L'ordre du disque change d'un système à l'autre, et l'import en templates garde le
        premier de deux presets homonymes.
        
        Returns:
            Liste de tous les presets (vide si aucun)
        """
        presets: List[Preset] = []
        
        if not self.presets_dir.exists():
            return presets
        
        for preset_file in sorted(self.presets_dir.glob("*.json")):
            try:
                presets.append(self._load_preset_from_disk(preset_file))
            except (json.JSONDecodeError, ValueError) as e:
                # Fichier corrompu ou invalide : skip avec log erreur
                logger.error(f"Erreur chargement preset {preset_file.name}: {e}")
                continue
        
        logger.debug(f"Liste presets chargée: {len(presets)} presets trouvés")
        return presets
    
    @staticmethod
    def _referenced_names(configuration: PresetConfiguration) -> Tuple[Set[str], Set[str]]:
        """Personnages et lieux que nomme un preset, tous champs confondus."""

        def selected(category: str) -> List[str]:
            selections = configuration.contextSelections or {}
            lists = (selections.get(f"{category}_{mode}") for mode in ("full", "excerpt"))
            return [str(name) for names in lists if isinstance(names, list) for name in names if name]

        characters = [*configuration.characters, *selected("characters")]
        locations = [
            *configuration.locations,
            configuration.region,
            configuration.subLocation,
            configuration.selectedRegion,
            *(configuration.selectedSubLocations or []),
            *selected("locations"),
        ]
        return {name for name in characters if name}, {name for name in locations if name}

    def validate_preset_references(self, preset: Preset) -> PresetValidationResult:
        """Valide les références GDD d'un preset (personnages, lieux).
        
        Un nom absent du GDD est obsolète ; un alias ou une graphie proche est rendu avec le
        nom de sa fiche.
        
        Args:
            preset: Preset à valider
        
        Returns:
            Résultat de validation avec warnings si références obsolètes
        """
        obsolete_refs: List[str] = []
        warnings: List[str] = []
        resolved_refs: Dict[str, str] = {}

        builder = self.context_builder
        resolver = builder.name_resolver()
        characters, locations = self._referenced_names(preset.configuration)
        for label, names, fiches, resolve in (
            ("Character", characters, set(builder.get_characters_names()), resolver.resolve_character),
            ("Location", locations, set(builder.get_locations_names()), resolver.resolve_location),
        ):
            for name in sorted(names - fiches):
                canonical = resolve(name)
                if canonical and canonical in fiches:
                    resolved_refs[name] = canonical
                    warnings.append(f"{label} '{name}' resolved to '{canonical}'")
                else:
                    obsolete_refs.append(name)
                    warnings.append(f"{label} '{name}' not found in GDD")

        if obsolete_refs:
            logger.warning(f"Preset {preset.name} has {len(obsolete_refs)} obsolete references")
        return PresetValidationResult(
            valid=not obsolete_refs,
            warnings=warnings,
            obsoleteRefs=obsolete_refs,
            resolvedRefs=resolved_refs,
        )
    
    def _load_preset_from_disk(self, preset_file: Path) -> Preset:
        """Lit un preset depuis son fichier.

        Args:
            preset_file: Fichier JSON du preset.

        Returns:
            Preset lu.
        """
        with open(preset_file, "r", encoding="utf-8") as f:
            return Preset(**json.load(f))
