"""Cache pour les données Notion avec stockage fichier JSON local."""
import os
import json
import logging
from typing import Any, Optional
from pathlib import Path

logger = logging.getLogger(__name__)

# Chemin par défaut pour le cache Notion
DEFAULT_CACHE_DIR = Path(__file__).resolve().parent.parent.parent / "data" / "notion_cache"


class NotionCache:
    """Cache pour les données Notion avec stockage fichier JSON local.
    
    Structure du cache :
    - data/notion_cache/vocabulary.json : Liste des termes avec métadonnées
    - data/notion_cache/dialogue_guide.json : Contenu markdown du guide des dialogues
    - data/notion_cache/narrative_guide.json : Contenu markdown du guide de narration
    """
    
    def __init__(self, cache_dir: Optional[Path] = None):
        """Initialise le cache Notion.
        
        Args:
            cache_dir: Répertoire de cache. Si None, utilise le répertoire par défaut.
        """
        self.cache_dir = cache_dir or DEFAULT_CACHE_DIR
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        logger.info(f"Cache Notion initialisé dans {self.cache_dir}")
    
    def get(self, key: str) -> Optional[Any]:
        """Récupère des données depuis le cache.
        
        Args:
            key: Clé de cache ("vocabulary", "dialogue_guide", "narrative_guide").
            
        Returns:
            Les données en cache si disponibles, None sinon.
        """
        cache_file = self.cache_dir / f"{key}.json"
        
        if not cache_file.exists():
            logger.debug(f"Cache {key} non trouvé: {cache_file}")
            return None
        
        try:
            with open(cache_file, 'r', encoding='utf-8') as f:
                data = json.load(f)
            logger.debug(f"Cache {key} chargé depuis {cache_file}")
            return data
        except (json.JSONDecodeError, IOError) as e:
            logger.warning(f"Erreur lors du chargement du cache {key}: {e}")
            return None
    
    def set(self, key: str, data: Any) -> None:
        """Stocke des données dans le cache.
        
        Args:
            key: Clé de cache ("vocabulary", "dialogue_guide", "narrative_guide").
            data: Les données à mettre en cache.
        """
        cache_file = self.cache_dir / f"{key}.json"
        
        try:
            with open(cache_file, 'w', encoding='utf-8') as f:
                json.dump(data, f, indent=2, ensure_ascii=False)
            
            logger.info(f"Cache {key} sauvegardé dans {cache_file}")
        except IOError as e:
            logger.error(f"Erreur lors de la sauvegarde du cache {key}: {e}")


# Instance globale du cache Notion
_notion_cache: Optional[NotionCache] = None


def get_notion_cache() -> NotionCache:
    """Retourne l'instance globale du cache Notion (singleton).
    
    Returns:
        Instance de NotionCache.
    """
    global _notion_cache
    
    if _notion_cache is None:
        cache_dir = os.getenv("NOTION_CACHE_DIR")
        if cache_dir:
            _notion_cache = NotionCache(cache_dir=Path(cache_dir))
        else:
            _notion_cache = NotionCache()
        logger.info("Cache Notion initialisé (singleton)")
    
    return _notion_cache

