"""Service de chargement des fichiers JSON du Game Design Document (GDD)."""
import json
import logging
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from services.gdd_cache import get_gdd_cache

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
    quests: List[Dict[str, Any]] = field(default_factory=list)
    vision_data: Optional[Dict[str, Any]] = None
    #: Fichiers présents mais illisibles, relatifs au dossier des catégories (``especes/x.json``).
    unreadable_files: List[str] = field(default_factory=list)


class GDDLoader:
    """Charge les fichiers JSON du GDD depuis les chemins configurés.
    
    Utilise un cache intelligent avec vérification mtime pour éviter les rechargements inutiles.
    """
    
    # Dossier (ou monolithe) de chaque catégorie → attribut de ``GDDData``
    CATEGORIES_CONFIG: Dict[str, str] = {
        "personnages": "characters",
        "lieux": "locations",
        "objets": "items",
        "especes": "species",
        "communautes": "communities",
        "dialogues": "dialogues_examples",
        "structure_narrative": "narrative_structures",
        "chapitres": "chapters",
        "scènes": "scenes",
        "quetes": "quests",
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
    
    def _load_through_cache(self, key: str, source: Path, read: Callable[[], Any]) -> Any:
        """Contenu d'une source, relu seulement quand elle change.

        Une lecture où un fichier était illisible n'est pas gardée : la liste incomplète ne dirait plus
        qu'il lui manque des fiches.

        Args:
            key: Clé de cache, propre à la source.
            source: Fichier, ou répertoire de fiches, dont les dates disent si elle a changé.
            read: Lecture depuis le disque.
        """
        cache = get_gdd_cache()
        cached = cache.get(key, source)
        if cached is not None:
            return cached
        unreadable_before = len(self._unreadable_files)
        content = read()
        if len(self._unreadable_files) == unreadable_before:
            logger.info("GDD : %s chargé.", source.name)
            cache.set(key, content, source)
        return content

    def _find_file_case_insensitive(self, directory: Path, filename: str) -> Optional[Path]:
        """Trouve un fichier dans un répertoire de manière case-insensitive.
        
        Args:
            directory: Répertoire dans lequel chercher.
            filename: Nom du fichier à chercher, extension comprise.
            
        Returns:
            Chemin vers le fichier trouvé, ou None si non trouvé.
        """
        if not directory.is_dir():
            return None
        wanted = filename.lower()
        return next((p for p in directory.iterdir() if p.is_file() and p.name.lower() == wanted), None)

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

    def _shard_files(self, shard_dir: Path) -> List[Path]:
        """Fichiers de fiches d'un répertoire, triés ; vide et signalé s'il est illisible."""
        try:
            return sorted(p for p in shard_dir.iterdir() if p.is_file() and p.suffix.lower() == ".json")
        except OSError as exc:
            self._report_unreadable(shard_dir, exc)
            return []

    def load_shard_json_records(self, shard_dir: Path) -> List[Dict[str, Any]]:
        """Charge les fiches d'un répertoire de shards (un objet JSON par fichier ``*.json``).

        Args:
            shard_dir: Répertoire des fiches.

        Returns:
            Liste des objets ; fichiers invalides ou non-dict signalés puis ignorés.
        """
        records: List[Dict[str, Any]] = []
        for path in self._shard_files(shard_dir):
            try:
                records.append(_read_fiche(path))
            except (OSError, ValueError) as exc:
                self._report_unreadable(path, exc)
        return records
    
    def _resolve_vision_json_path(self) -> Optional[Path]:
        """Résout le chemin vers Vision.json s'il existe (fichier régulier).
        
        Returns:
            Chemin absolu logique ou None si absent.
        """
        if self._import_path.is_file() and self._import_path.name.lower() == "vision.json":
            return self._import_path
        return self._find_file_case_insensitive(self._import_path, "Vision.json")

    def _resolve_category_json_path(self, category_name: str) -> Optional[Path]:
        """Monolithe d'une catégorie (``Chapitres.json``), ou ``None``."""
        return self._find_file_case_insensitive(self._categories_path, f"{category_name}.json")

    def load_vision(self) -> Optional[Dict[str, Any]]:
        """Charge le fichier Vision.json.

        Returns:
            Données Vision.json chargées, ou None si non trouvé/erreur.
        """
        path = self._resolve_vision_json_path()
        if path is None:
            logger.warning(f"Fichier Vision.json non trouvé dans {self._import_path}.")
            return None
        return self._load_through_cache(f"vision:{path.resolve()}", path, lambda: self._read_vision(path))

    def _read_vision(self, path: Path) -> Optional[Dict[str, Any]]:
        """Contenu de Vision.json, ``None`` s'il est illisible."""
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            self._report_unreadable(path, exc)
            return None
    
    def load_category(self, category_name: str) -> List[Dict[str, Any]]:
        """Charge les fiches d'une catégorie.

        La forme attendue à terme est un répertoire de shards (``<catégorie>/*.json``) ; un monolithe
        ``<catégorie>.json`` est lu quand ce répertoire manque ou est vide.

        Args:
            category_name: Clé de ``CATEGORIES_CONFIG`` (ex: "personnages", "lieux").

        Returns:
            Fiches chargées ; vide si la catégorie manque ou est illisible.
        """
        shard_dir = self._resolve_category_shard_directory(category_name)
        if shard_dir is not None and self._shard_files(shard_dir):
            return self._load_through_cache(
                f"{category_name}:shards:{shard_dir.resolve()}",
                shard_dir,
                lambda: self.load_shard_json_records(shard_dir),
            )
        monolith = self._resolve_category_json_path(category_name)
        if monolith is None:
            logger.debug("Catégorie %s absente de %s.", category_name, self._categories_path)
            return []
        return self._load_through_cache(
            f"{category_name}:{monolith.resolve()}",
            monolith,
            lambda: self._read_monolith(monolith, category_name),
        )

    def _read_monolith(self, path: Path, category_name: str) -> List[Dict[str, Any]]:
        """Fiches d'un monolithe, vide s'il est illisible."""
        try:
            return _read_fiches(path, category_name)
        except (OSError, ValueError) as exc:
            self._report_unreadable(path, exc)
            return []
    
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
        for category_name, attribute_name in self.CATEGORIES_CONFIG.items():
            setattr(gdd_data, attribute_name, self.load_category(category_name))
        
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


def _read_fiche(path: Path) -> Dict[str, Any]:
    """Fiche d'un fichier de shard.

    Raises:
        OSError, ValueError: Fichier illisible, ou qui n'est pas un objet JSON.
    """
    record = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(record, dict):
        raise ValueError("un objet JSON est attendu")
    return record


def _read_fiches(path: Path, category_name: str) -> List[Dict[str, Any]]:
    """Fiches d'un monolithe : une liste, nue ou sous le nom de sa catégorie.

    Raises:
        OSError, ValueError: Fichier illisible, ou sans liste de fiches.
    """
    content = json.loads(path.read_text(encoding="utf-8"))
    records = content.get(category_name) if isinstance(content, dict) else content
    if not isinstance(records, list):
        raise ValueError(f"une liste de fiches, nue ou sous '{category_name}', est attendue")
    return records
