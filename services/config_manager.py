"""Chemins du GDD lus dans l'environnement ou le ``.env`` (Pydantic Settings)."""
import logging
from pathlib import Path
from typing import Optional
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger(__name__)


class AppConfig(BaseSettings):
    """Variables ``GDD_CATEGORIES_PATH`` et ``GDD_IMPORT_PATH``."""
    
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore"
    )
    
    # Chemins GDD
    gdd_categories_path: Optional[str] = None
    gdd_import_path: Optional[str] = None
    
    def get_gdd_categories_path(self) -> Optional[Path]:
        """Retourne le chemin des catégories GDD en tant que Path.
        
        Returns:
            Path vers les catégories GDD ou None.
        """
        if self.gdd_categories_path:
            return Path(self.gdd_categories_path)
        return None
    
    def get_gdd_import_path(self) -> Optional[Path]:
        """Retourne le chemin d'import GDD en tant que Path.
        
        Returns:
            Path vers le répertoire import ou None.
        """
        if self.gdd_import_path:
            return Path(self.gdd_import_path)
        return None


class ConfigManager:
    """Accès partagé (singleton) aux chemins du GDD."""
    
    _instance: Optional['ConfigManager'] = None
    _app_config: Optional[AppConfig] = None
    
    def __new__(cls):
        """Implémente le pattern Singleton.
        
        Returns:
            Instance unique de ConfigManager.
        """
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance
    
    def __init__(self):
        """Initialise le ConfigManager (appelé une seule fois grâce au Singleton)."""
        if self._app_config is None:
            self._app_config = AppConfig()
            logger.info("ConfigManager initialisé avec AppConfig")
    
    def get_gdd_categories_path(self) -> Optional[Path]:
        """Retourne le chemin des catégories GDD.
        
        Returns:
            Path vers les catégories GDD ou None.
        """
        return self._app_config.get_gdd_categories_path()
    
    def get_gdd_import_path(self) -> Optional[Path]:
        """Retourne le chemin d'import GDD.
        
        Returns:
            Path vers le répertoire import ou None.
        """
        return self._app_config.get_gdd_import_path()


# Instance globale (singleton)
_config_manager: Optional[ConfigManager] = None


def get_config_manager() -> ConfigManager:
    """Retourne l'instance unique de ConfigManager.
    
    Returns:
        Instance de ConfigManager (singleton).
    """
    global _config_manager
    if _config_manager is None:
        _config_manager = ConfigManager()
    return _config_manager
