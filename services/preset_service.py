"""Lecture des presets sur disque et validation de références GDD."""
import json
import logging
from pathlib import Path
from typing import List, Dict, Optional

from api.schemas.preset import Preset, PresetValidationResult
from services.configuration_service import ConfigurationService
from core.context.context_builder import ContextBuilder
from services.gdd_name_resolver import GddNameResolver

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

    def _resolve_reference_name(
        self,
        resolver: GddNameResolver,
        *,
        kind: str,
        name: str,
        valid_names: set[str],
    ) -> tuple[Optional[str], bool]:
        """Résout une référence preset vers un nom canonique GDD.

        Returns:
            Tuple (nom canonique ou None, True si résolution alias/fuzzy).
        """
        if name in valid_names:
            return name, False

        if kind == "character":
            canonical = resolver.resolve_character(name)
        else:
            canonical = resolver.resolve_location(name)

        if canonical and canonical in valid_names:
            return canonical, canonical != name
        return None, False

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
    
    def validate_preset_references(self, preset: Preset) -> PresetValidationResult:
        """Valide les références GDD d'un preset (personnages, lieux).
        
        Vérifie que les IDs référencés dans le preset existent dans le GDD actuel.
        
        Args:
            preset: Preset à valider
        
        Returns:
            Résultat de validation avec warnings si références obsolètes
        """
        obsolete_refs: List[str] = []
        warnings: List[str] = []
        resolved_refs: Dict[str, str] = {}

        resolver = self.context_builder.name_resolver()
        valid_character_names = set(self.context_builder.get_characters_names())
        valid_location_names = set(self.context_builder.get_locations_names())

        character_refs: set[str] = set(preset.configuration.characters)
        location_refs: set[str] = set(preset.configuration.locations)
        if preset.configuration.region:
            location_refs.add(preset.configuration.region)
        if preset.configuration.subLocation:
            location_refs.add(preset.configuration.subLocation)
        if preset.configuration.selectedRegion:
            location_refs.add(preset.configuration.selectedRegion)
        for sub_loc in preset.configuration.selectedSubLocations or []:
            if sub_loc:
                location_refs.add(sub_loc)
        if isinstance(preset.configuration.contextSelections, dict):
            for key in ("characters_full", "characters_excerpt"):
                raw = preset.configuration.contextSelections.get(key)
                if isinstance(raw, list):
                    character_refs.update(str(n) for n in raw if n)
            for key in ("locations_full", "locations_excerpt"):
                raw = preset.configuration.contextSelections.get(key)
                if isinstance(raw, list):
                    location_refs.update(str(n) for n in raw if n)

        for char_name in sorted(character_refs):
            canonical, was_resolved = self._resolve_reference_name(
                resolver,
                kind="character",
                name=char_name,
                valid_names=valid_character_names,
            )
            if canonical and was_resolved:
                resolved_refs[char_name] = canonical
                warnings.append(f"Character '{char_name}' resolved to '{canonical}'")
            elif not canonical:
                obsolete_refs.append(char_name)
                warnings.append(f"Character '{char_name}' not found in GDD")

        for loc_name in sorted(location_refs):
            canonical, was_resolved = self._resolve_reference_name(
                resolver,
                kind="location",
                name=loc_name,
                valid_names=valid_location_names,
            )
            if canonical and was_resolved:
                resolved_refs[loc_name] = canonical
                warnings.append(f"Location '{loc_name}' resolved to '{canonical}'")
            elif not canonical:
                obsolete_refs.append(loc_name)
                warnings.append(f"Location '{loc_name}' not found in GDD")

        result = PresetValidationResult(
            valid=len(obsolete_refs) == 0,
            warnings=warnings,
            obsoleteRefs=obsolete_refs,
            resolvedRefs=resolved_refs,
        )
        
        if not result.valid:
            logger.warning(f"Preset {preset.name} has {len(obsolete_refs)} obsolete references")
        
        return result
    
    def _load_preset_from_disk(self, preset_file: Path) -> Preset:
        """Lit un preset depuis son fichier.

        Args:
            preset_file: Fichier JSON du preset.

        Returns:
            Preset lu.
        """
        with open(preset_file, "r", encoding="utf-8") as f:
            return Preset(**json.load(f))
