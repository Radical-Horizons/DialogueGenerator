"""Service de chargement des fichiers JSON du Game Design Document (GDD)."""
import json
import logging
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


@dataclass
class GDDData:
    """Structure de données pour les fichiers GDD chargés."""
    characters: List[Dict[str, Any]] = field(default_factory=list)
    locations: List[Dict[str, Any]] = field(default_factory=list)
    items: List[Dict[str, Any]] = field(default_factory=list)
    species: List[Dict[str, Any]] = field(default_factory=list)
    communities: List[Dict[str, Any]] = field(default_factory=list)
    dialogues_examples: List[Dict[str, Any]] = field(default_factory=list)
    narrative_structures: List[Dict[str, Any]] = field(default_factory=list)
    chapters: List[Dict[str, Any]] = field(default_factory=list)
    scenes: List[Dict[str, Any]] = field(default_factory=list)
    macro_structure: Optional[Dict[str, Any]] = None
    micro_structure: Optional[Dict[str, Any]] = None
    quests: List[Dict[str, Any]] = field(default_factory=list)
    vision_data: Optional[Dict[str, Any]] = None
    #: Fichiers présents mais illisibles, relatifs au dossier des catégories (``especes/x.json``).
    unreadable_files: List[str] = field(default_factory=list)


class GDDLoader:
    """Charge les fichiers JSON du GDD depuis les chemins configurés.
    
    Utilise un cache intelligent avec vérification mtime pour éviter les rechargements inutiles.
    """
    
    # Mapping des catégories de fichiers vers leurs attributs et clés JSON
    CATEGORIES_CONFIG: Dict[str, Dict[str, Any]] = {
        "personnages": {"attr": "characters", "key": "personnages", "type": list},
        "lieux": {"attr": "locations", "key": "lieux", "type": list},
        "objets": {"attr": "items", "key": "objets", "type": list},
        "especes": {"attr": "species", "key": "especes", "type": list},
        "communautes": {"attr": "communities", "key": "communautes", "type": list},
        "dialogues": {"attr": "dialogues_examples", "key": "dialogues", "type": list},
        "structure_narrative": {"attr": "narrative_structures", "key": "structure_narrative", "type": list},
        "chapitres": {"attr": "chapters", "key": "chapitres", "type": list},
        "scènes": {"attr": "scenes", "key": "scènes", "type": list},
        "structure_macro": {"attr": "macro_structure", "key": "structure_macro", "type": dict},
        "structure_micro": {"attr": "micro_structure", "key": "structure_micro", "type": dict},
        "quetes": {"attr": "quests", "key": "quetes", "type": list}
    }
    
    def __init__(
        self,
        categories_path: Optional[Path] = None,
        import_path: Optional[Path] = None,
        context_builder_dir: Optional[Path] = None,
        project_root_dir: Optional[Path] = None
    ):
        """Initialise le GDDLoader.
        
        Args:
            categories_path: Chemin vers le répertoire des catégories GDD.
                            Si None, utilise la valeur par défaut.
            import_path: Chemin vers le répertoire contenant Vision.json (ou directement le fichier Vision.json).
                        Si None, utilise la valeur par défaut.
            context_builder_dir: Répertoire de base pour les chemins par défaut.
                                Si None, calcule depuis __file__.
            project_root_dir: Répertoire racine du projet.
                             Si None, calcule depuis context_builder_dir.
        """
        if context_builder_dir is None:
            context_builder_dir = Path(__file__).resolve().parent.parent
        if project_root_dir is None:
            project_root_dir = context_builder_dir.parent
        
        # Configuration des chemins
        if categories_path is not None:
            self._categories_path = categories_path
        else:
            env_categories_path = os.getenv("GDD_CATEGORIES_PATH")
            if env_categories_path:
                self._categories_path = Path(env_categories_path)
            else:
                self._categories_path = context_builder_dir / "data" / "GDD_categories"
        
        if import_path is not None:
            self._import_path = import_path
        else:
            env_import_path = os.getenv("GDD_IMPORT_PATH")
            if env_import_path:
                self._import_path = Path(env_import_path)
            else:
                # Par défaut, Vision.json est dans data/ du projet
                self._import_path = context_builder_dir / "data"

        self._project_root_dir = (
            project_root_dir if project_root_dir is not None else context_builder_dir.parent
        )
        self._unreadable_files: List[str] = []

    def missing_sources(self) -> List[str]:
        """Sources du GDD absentes du disque : dossier des catégories, ``Vision.json``.

        Returns:
            Une phrase par source absente, chemin compris (pour l'administrateur).
        """
        missing: List[str] = []
        if not self._categories_path.is_dir():
            missing.append(f"Dossier des catégories absent : {self._categories_path}")
        if self._resolve_vision_json_path() is None:
            missing.append(f"Vision.json absent : {self._import_path}")
        return missing

    def _report_unreadable(self, path: Path, reason: object) -> None:
        """Note un fichier illisible : ses fiches manquent au contexte jusqu'à sa réparation."""
        try:
            name = path.relative_to(self._categories_path).as_posix()
        except ValueError:
            name = path.name
        logger.error("Fichier GDD illisible, ses fiches manquent : %s (%s)", name, reason)
        self._unreadable_files.append(name)
    
    def _get_gdd_cache(self):
        """Récupère l'instance du cache GDD si disponible.
        
        Returns:
            Instance de GDDCache ou None si non disponible.
        """
        try:
            from services.gdd_cache import get_gdd_cache
            return get_gdd_cache()
        except (ImportError, AttributeError):
            logger.debug("Cache GDD non disponible. Chargement direct depuis fichiers.")
            return None
    
    def _find_file_case_insensitive(self, directory: Path, filename: str) -> Optional[Path]:
        """Trouve un fichier dans un répertoire de manière case-insensitive.
        
        Args:
            directory: Répertoire dans lequel chercher.
            filename: Nom du fichier à chercher (peut être avec ou sans extension).
            
        Returns:
            Chemin vers le fichier trouvé, ou None si non trouvé.
        """
        if not directory.exists() or not directory.is_dir():
            return None
        
        # Normaliser le nom de fichier (enlever l'extension si présente)
        filename_lower = filename.lower()
        if filename_lower.endswith('.json'):
            base_name = filename_lower[:-5]
            extension = '.json'
        else:
            base_name = filename_lower
            extension = ''
        
        # Chercher dans le répertoire
        for file_path in directory.iterdir():
            if file_path.is_file():
                file_name_lower = file_path.name.lower()
                # Vérifier si le nom correspond (avec ou sans extension)
                if file_name_lower == filename_lower:
                    return file_path
                # Vérifier aussi sans extension
                if extension and file_name_lower == base_name + extension:
                    return file_path
        
        return None

    def _resolve_category_shard_directory(self, category_name: str) -> Optional[Path]:
        """Retourne le sous-répertoire de shards pour une clé de catégorie (ex. personnages).

        Compare le nom du dossier de façon insensible à la casse.

        Args:
            category_name: Clé ``CATEGORIES_CONFIG`` (ex. ``personnages``).

        Returns:
            Chemin du répertoire s'il existe, sinon ``None``.
        """
        if not self._categories_path.exists() or not self._categories_path.is_dir():
            return None
        direct = self._categories_path / category_name
        if direct.is_dir():
            return direct
        target_lower = category_name.lower()
        for child in self._categories_path.iterdir():
            if child.is_dir() and child.name.lower() == target_lower:
                return child
        return None

    def load_shard_json_records(self, shard_dir: Path) -> List[Dict[str, Any]]:
        """Charge les fiches JSON d'un répertoire de shards (hors ``load_category``).

        Args:
            shard_dir: Répertoire contenant des ``*.json`` (une fiche par fichier).

        Returns:
            Liste d'objets dict ; entrées invalides ignorées (voir logs).
        """
        return self._load_list_from_shard_directory(shard_dir)

    def _load_list_from_shard_directory(self, shard_dir: Path) -> List[Dict[str, Any]]:
        """Charge et concatène les objets JSON (un dict par fichier ``*.json``).

        Args:
            shard_dir: Répertoire des fiches.

        Returns:
            Liste des objets ; fichiers invalides ou non-dict ignorés avec log.
        """
        paths = sorted(
            p for p in shard_dir.iterdir() if p.is_file() and p.suffix.lower() == ".json"
        )
        aggregated: List[Dict[str, Any]] = []
        for p in paths:
            try:
                raw = json.loads(p.read_text(encoding="utf-8"))
            except (OSError, ValueError) as e:
                self._report_unreadable(p, e)
                continue
            if isinstance(raw, dict):
                aggregated.append(raw)
            else:
                self._report_unreadable(p, "un objet JSON est attendu")
        return aggregated
    
    def _resolve_vision_json_path(self) -> Optional[Path]:
        """Résout le chemin vers Vision.json s'il existe (fichier régulier).
        
        Returns:
            Chemin absolu logique ou None si absent.
        """
        if self._import_path.is_file() and self._import_path.name.lower() == "vision.json":
            vision_file_path = self._import_path
        elif self._import_path.is_dir() and self._import_path.name == "Bible_Narrative":
            vision_file_path = self._find_file_case_insensitive(self._import_path, "Vision.json")
            if vision_file_path is None:
                vision_file_path = self._import_path / "Vision.json"
        else:
            vision_file_path = self._find_file_case_insensitive(self._import_path, "Vision.json")
            if vision_file_path is None:
                vision_file_path = self._import_path / "Vision.json"
        
        if vision_file_path is None or not vision_file_path.exists() or not vision_file_path.is_file():
            return None
        return vision_file_path

    def _resolve_category_json_path(self, category_name: str) -> Optional[Path]:
        """Résout le fichier JSON utilisé pour une catégorie (_full prioritaire), ou None."""
        if category_name not in self.CATEGORIES_CONFIG:
            return None
        file_path_full = self._find_file_case_insensitive(
            self._categories_path,
            f"{category_name}_full.json",
        )
        file_path = self._find_file_case_insensitive(
            self._categories_path,
            f"{category_name}.json",
        )
        chosen = file_path_full if file_path_full is not None else file_path
        if chosen is None or not chosen.is_file():
            return None
        return chosen

    def load_vision(self) -> Optional[Dict[str, Any]]:
        """Charge le fichier Vision.json.

        Returns:
            Données Vision.json chargées, ou None si non trouvé/erreur.
        """
        gdd_cache = self._get_gdd_cache()

        vision_file_path = self._resolve_vision_json_path()
        if vision_file_path is None:
            logger.warning(f"Fichier Vision.json non trouvé dans {self._import_path}.")
            return None
        
        # Vérifier le cache
        vision_cache_key = f"vision:{vision_file_path.resolve()}"
        cached_vision = gdd_cache.get(vision_cache_key, vision_file_path) if gdd_cache else None
        
        if cached_vision is not None:
            logger.debug(f"Fichier {vision_file_path.name} chargé depuis le cache.")
            return cached_vision
        
        # Charger depuis le fichier
        try:
            with open(vision_file_path, "r", encoding="utf-8") as f:
                vision_data = json.load(f)
            logger.info(f"Fichier {vision_file_path.name} chargé avec succès.")
            
            # Mettre en cache
            if gdd_cache:
                gdd_cache.set(vision_cache_key, vision_data, vision_file_path)
            
            return vision_data
        except (OSError, ValueError) as e:
            self._report_unreadable(vision_file_path, e)
            return None
    
    def load_category(self, category_name: str) -> Optional[Any]:
        """Charge une catégorie spécifique de fichiers GDD.

        Pour les catégories en liste, la forme attendue à terme est un répertoire de shards
        (``<catégorie>/*.json``). Le chargement depuis un monolithe ``<catégorie>.json`` est
        conservé temporairement pour compatibilité (anciens exports, transition).

        Args:
            category_name: Nom de la catégorie (ex: "personnages", "lieux").

        Returns:
            Données chargées (liste ou dict selon la catégorie), ou liste vide/dict vide si erreur.
        """
        if category_name not in self.CATEGORIES_CONFIG:
            logger.warning(f"Catégorie '{category_name}' non reconnue.")
            config = {"type": list}  # Type par défaut
            default_value = [] if config.get("type") == list else {}
            return default_value
        
        config = self.CATEGORIES_CONFIG[category_name]
        json_main_key = config["key"]
        expected_type = config["type"]
        default_value = [] if expected_type == list else {}

        gdd_cache = self._get_gdd_cache()

        # Catégories liste : répertoire ``<category>/*.json`` prioritaire s'il contient des fiches
        if expected_type == list:
            shard_dir = self._resolve_category_shard_directory(category_name)
            if shard_dir is not None:
                try:
                    shard_files = [
                        p
                        for p in shard_dir.iterdir()
                        if p.is_file() and p.suffix.lower() == ".json"
                    ]
                except OSError as exc:
                    self._report_unreadable(shard_dir, exc)
                    shard_files = []
                if shard_files:
                    composite_cache_key = f"{category_name}:shards:{shard_dir.resolve()}"
                    cached_list = (
                        gdd_cache.get(composite_cache_key, shard_dir) if gdd_cache else None
                    )
                    if cached_list is not None:
                        logger.debug(
                            "Catégorie %s chargée depuis le cache (shards).",
                            category_name,
                        )
                        return cached_list
                    unreadable_before = len(self._unreadable_files)
                    aggregated = self._load_list_from_shard_directory(shard_dir)
                    logger.info(
                        "Répertoire shards %s chargé. %s fiche(s) pour '%s'.",
                        shard_dir.name,
                        len(aggregated),
                        json_main_key,
                    )
                    # Une liste incomplète gardée en cache ne dirait plus qu'il lui manque des fiches.
                    if gdd_cache and len(self._unreadable_files) == unreadable_before:
                        gdd_cache.set(composite_cache_key, aggregated, shard_dir)
                    return aggregated

        # Compat temporaire : monolithe à la racine (ex. personnages.json) — retirer quand plus aucun flux ne l’utilise.
        file_path = self._resolve_category_json_path(category_name)
        if file_path is None:
            logger.debug(
                f"Fichier {category_name}.json non trouvé dans {self._categories_path}. "
                "Utilisation de la valeur par défaut."
            )
            return default_value

        if "_full" in file_path.stem.lower():
            logger.debug(f"Fichier {file_path.name} trouvé (version _full).")

        # Vérifier le cache
        composite_cache_key = f"{category_name}:{file_path.resolve()}"
        cached_data = gdd_cache.get(composite_cache_key, file_path) if gdd_cache else None
        
        if cached_data is not None:
            count = len(cached_data) if expected_type == list else 1
            logger.debug(f"Fichier {file_path.name} chargé depuis le cache. {count} élément(s) pour '{json_main_key}'.")
            return cached_data
        
        # Charger depuis le fichier
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                data = json.load(f)
            
            data_to_set = None
            
            # Gestion spéciale pour structure_macro et structure_micro (objets dict directement)
            if category_name in ["structure_macro", "structure_micro"] and isinstance(data, dict):
                logger.info(f"Fichier {file_path.name} chargé comme objet unique.")
                if gdd_cache:
                    gdd_cache.set(composite_cache_key, data, file_path)
                return data
            
            # Extraction des données selon le format
            if isinstance(data, dict) and json_main_key in data:
                data_to_set = data[json_main_key]
            elif isinstance(data, dict) and expected_type == dict:
                data_to_set = data
            elif isinstance(data, list) and expected_type == list:
                data_to_set = data
            
            if data_to_set is not None:
                if isinstance(data_to_set, expected_type):
                    count = len(data_to_set) if expected_type == list else 1
                    logger.info(f"Fichier {file_path.name} chargé. {count} élément(s) pour '{json_main_key}'.")
                    # Mettre en cache
                    if gdd_cache:
                        gdd_cache.set(composite_cache_key, data_to_set, file_path)
                    return data_to_set
                else:
                    self._report_unreadable(
                        file_path,
                        f"'{json_main_key}' : {expected_type.__name__} attendu, "
                        f"{type(data_to_set).__name__} reçu",
                    )
            else:
                self._report_unreadable(file_path, f"clé '{json_main_key}' absente")
            
            return default_value
            
        except (OSError, ValueError) as e:
            self._report_unreadable(file_path, e)
            return default_value
    
    def load_all(self) -> GDDData:
        """Charge tous les fichiers GDD.
        
        Returns:
            Instance de GDDData contenant toutes les données chargées.
        """
        try:
            from services.gdd_disk_cache import try_load_gdd_from_disk

            cached = try_load_gdd_from_disk(self)
            if cached is not None:
                return cached
        except ImportError:
            pass

        logger.info(
            f"Début du chargement des données du GDD depuis {self._categories_path} et {self._import_path}."
        )
        
        gdd_data = GDDData()
        self._unreadable_files = []
        
        # Charger Vision.json
        gdd_data.vision_data = self.load_vision()
        
        # Charger toutes les catégories
        for category_name, config in self.CATEGORIES_CONFIG.items():
            attribute_name = config["attr"]
            data = self.load_category(category_name)
            if data is not None:
                setattr(gdd_data, attribute_name, data)
        
        gdd_data.unreadable_files = list(self._unreadable_files)
        logger.info("Chargement des fichiers GDD terminé.")
        if gdd_data.unreadable_files:
            # Le cache disque ferait oublier les fichiers illisibles au prochain démarrage.
            return gdd_data

        try:
            from services.gdd_disk_cache import try_save_gdd_to_disk

            try_save_gdd_to_disk(self, gdd_data)
        except ImportError:
            pass

        return gdd_data
