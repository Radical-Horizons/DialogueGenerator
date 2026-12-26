"""Configuration Service for managing application settings."""
import json
import os
from pathlib import Path
from typing import Optional, Dict, Any, List, Union
import logging

from constants import is_production_environment
from services.layered_config import LLM_CONFIG_COLLECTIONS, LayeredConfigFile

logger = logging.getLogger(__name__)

# Define paths at the module level or pass them during instantiation
DIALOGUE_GENERATOR_DIR = Path(__file__).resolve().parent.parent
LLM_CONFIG_FILE_PATH = DIALOGUE_GENERATOR_DIR / "config" / "llm_config.json"
CONTEXT_CONFIG_FILE_PATH = DIALOGUE_GENERATOR_DIR / "context_config.json"
PROMPTS_METADATA_FILE_PATH = DIALOGUE_GENERATOR_DIR / "config" / "prompts_metadata.json"
CONFIG_DIR = DIALOGUE_GENERATOR_DIR / "config"

# Chemin par défaut pour les dialogues Unity - toujours Assets/Dialogue depuis la racine du projet
DEFAULT_UNITY_DIALOGUES_PATH = DIALOGUE_GENERATOR_DIR / "Assets" / "Dialogue"

class ConfigurationService:
    def __init__(self):
        self._llm_config_file = LayeredConfigFile(LLM_CONFIG_FILE_PATH, LLM_CONFIG_COLLECTIONS)
        self.llm_config: Dict[str, Any] = self._load_llm_config()
        self.context_config: Dict[str, Any] = self._load_json_file(CONTEXT_CONFIG_FILE_PATH, default={})
        self.prompts_metadata: Dict[str, Any] = self._load_json_file(PROMPTS_METADATA_FILE_PATH, default={})

        # Initialiser les chemins importants lors de l'instanciation
        # Ou les récupérer dynamiquement via des getters
        self.unity_dialogues_path: Optional[Path] = self._initialize_unity_dialogues_path()

    def _load_json_file(self, file_path: Path, default: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        """Loads a JSON file.

        Args:
            file_path (Path): The path to the JSON file.
            default (Optional[Dict[str, Any]]): Default dictionary to return if file not found or invalid.

        Returns:
            Dict[str, Any]: The loaded data or default.
        """
        if default is None:
            default = {}
        if file_path.exists():
            try:
                with open(file_path, "r", encoding="utf-8") as f:
                    return json.load(f)
            except ValueError:
                logger.warning(f"Error decoding {file_path}. Returning default: {default}")
            except IOError as e:
                logger.error(f"Could not read {file_path}: {e}. Returning default: {default}")
        return default

    # --- LLM Config specific methods ---
    def get_llm_config(self) -> Dict[str, Any]:
        """Gets the LLM configuration."""
        return self.llm_config.copy()
    
    def get_llm_setting(self, key: str, default: Any = None) -> Any:
        """Gets a specific LLM setting."""
        return self.llm_config.get(key, default)

    def _load_llm_config(self) -> Dict[str, Any]:
        """Lit ``llm_config.json`` et sa surcharge, sans choix local devenu sans objet.

        Un modèle par défaut ou une chaîne de repli réglés sur place peuvent viser un modèle que
        la version suivante a retiré du catalogue : la valeur livrée reprend alors sa place.
        """
        config = self._llm_config_file.load()
        shipped = self._llm_config_file.load_base()
        known = {self._model_id(model) for model in config.get("available_models") or []}
        if config.get("default_model") != shipped.get("default_model") and (
            config.get("default_model") not in known
        ):
            logger.warning(
                "Modèle par défaut %r retiré du catalogue : retour à %r.",
                config.get("default_model"),
                shipped.get("default_model"),
            )
            config["default_model"] = shipped.get("default_model")
        if config.get("fallback_chain") != shipped.get("fallback_chain"):
            chain = [model for model in config.get("fallback_chain") or [] if model in known]
            config["fallback_chain"] = chain or shipped.get("fallback_chain") or []
        return config

    @staticmethod
    def _model_id(model: Any) -> str:
        """Identifiant d'une entrée du catalogue, vide si elle n'en a pas."""
        if not isinstance(model, dict):
            return ""
        return str(model.get("api_identifier") or model.get("model_identifier") or "").strip()

    def save_llm_config(self, config: Dict[str, Any]) -> bool:
        """Enregistre la configuration LLM dans la surcharge locale.

        Args:
            config: Configuration complète.

        Returns:
            Faux si l'écriture a échoué ; la configuration d'avant reste alors en service.
        """
        try:
            self._persist_llm_config(config)
        except OSError as error:
            logger.error("Configuration LLM non enregistrée : %s", error)
            return False
        return True

    def _persist_llm_config(self, config: Dict[str, Any]) -> None:
        """Écrit puis met en service ; un échec d'écriture (``OSError``) ne change rien."""
        self._llm_config_file.save(config)
        self.llm_config = dict(config)

    def get_available_llm_models(self) -> List[Dict[str, Any]]:
        """Retrieves the list of available LLM models from the LLM config."""
        models = self.llm_config.get("available_models", [])
        if not isinstance(models, list):
            return []
        return [dict(m) if isinstance(m, dict) else m for m in models]

    def upsert_llm_model(self, model_entry: Dict[str, Any]) -> Dict[str, Any]:
        """Ajoute ou remplace un modèle dans ``available_models``.

        Args:
            model_entry: Entrée modèle (api_identifier, display_name, client_type, parameters).

        Returns:
            L'entrée persistée.

        Raises:
            ValueError: Si api_identifier manque.
            OSError: Écriture impossible ; le catalogue n'a pas changé.
        """
        api_id = model_entry.get("api_identifier")
        if not isinstance(api_id, str) or not api_id.strip():
            raise ValueError("api_identifier requis")
        api_id = api_id.strip()
        models = list(self.llm_config.get("available_models", []))
        position = next(
            (index for index, model in enumerate(models) if self._model_id(model) == api_id),
            len(models),
        )
        models[position : position + 1] = [model_entry]
        self._persist_llm_config({**self.llm_config, "available_models": models})
        return model_entry

    def remove_llm_model(self, api_identifier: str) -> bool:
        """Supprime un modèle du catalogue par ``api_identifier``.

        Args:
            api_identifier: Identifiant API du modèle.

        Returns:
            True si un modèle a été retiré.

        Raises:
            OSError: Écriture impossible ; le catalogue n'a pas changé.
        """
        api_identifier = str(api_identifier or "").strip()
        models = list(self.llm_config.get("available_models", []))
        filtered = [model for model in models if self._model_id(model) != api_identifier]
        if len(filtered) == len(models):
            return False
        self._persist_llm_config({**self.llm_config, "available_models": filtered})
        return True

    def get_llm_fallback_chain(self) -> List[str]:
        """Returns the ordered list of api_identifiers for LLM fallback (primary first).

        When absent or empty, no fallback is used. Backend-only; not exposed to frontend.
        """
        chain = self.llm_config.get("fallback_chain", [])
        if not isinstance(chain, list):
            return []
        return [str(x) for x in chain]

    # --- Context Config specific methods ---
    def get_context_config(self) -> Dict[str, Any]:
        """Gets the context configuration."""
        if self.context_config is None:
            logger.warning("context_config is None, returning empty dict")
            return {}
        if not isinstance(self.context_config, dict):
            logger.warning(f"context_config is not a dict: {type(self.context_config)}, returning empty dict")
            return {}
        return self.context_config.copy()

    # --- Prompt Templates specific methods ---
    def _load_text_file(self, file_path: Path) -> str:
        """Loads a text file.
        
        Args:
            file_path: The path to the text file.
            
        Returns:
            The content of the file as a string, or empty string if file not found.
        """
        if file_path.exists():
            try:
                with open(file_path, "r", encoding="utf-8") as f:
                    return f.read().strip()
            except IOError as e:
                logger.error(f"Could not read {file_path}: {e}")
                return ""
        return ""
    
    def get_default_system_prompt(self) -> str:
        """Gets the default system prompt.
        
        Returns:
            The default system prompt string.
        """
        default_meta = self.prompts_metadata.get("system_prompts", {}).get("default", {})
        file_path = default_meta.get("file")
        if file_path:
            full_path = CONFIG_DIR / file_path
            return self._load_text_file(full_path)
        return ""
    

    def get_scene_instruction_templates(self) -> List[Dict[str, Any]]:
        """Gets the list of scene instruction templates.
        
        Returns:
            List of template dictionaries, each containing id, name, description, and instructions.
        """
        templates = []
        scene_instructions_meta = self.prompts_metadata.get("scene_instructions", {})
        
        for instruction_id, meta in scene_instructions_meta.items():
            file_path = meta.get("file")
            if file_path:
                full_path = CONFIG_DIR / file_path
                instructions_content = self._load_text_file(full_path)
                templates.append({
                    "id": instruction_id,
                    "name": meta.get("name", instruction_id),
                    "description": meta.get("description", ""),
                    "instructions": instructions_content
                })
        
        return templates

    # --- Unity Dialogues Path specific methods ---
    def _initialize_unity_dialogues_path(self) -> Optional[Path]:
        """Initializes and validates the Unity dialogues path.
        
        Always uses Assets/Dialogue from project root. No user configuration needed.
        """
        # Toujours utiliser le chemin par défaut : Assets/Dialogue depuis la racine du projet
        dialogues_path = DEFAULT_UNITY_DIALOGUES_PATH

        if self._validate_and_prepare_path(dialogues_path):
            logger.info(f"Unity dialogues path initialized: {dialogues_path}")
            return dialogues_path
        
        # Si le chemin est invalide, on retourne None
        logger.error(f"Unity dialogues path '{dialogues_path}' is invalid and could not be prepared.")
        return None

    def _validate_and_prepare_path(self, path_to_validate: Path) -> bool:
        """Validates a path: ensures it exists (creates if not), is a directory, and is R/W."""
        if path_to_validate is None:
            return False
        if not path_to_validate.exists():
            try:
                path_to_validate.mkdir(parents=True, exist_ok=True)
                logger.info(f"Created directory: {path_to_validate}")
            except Exception as e:
                logger.error(f"Could not create directory: {path_to_validate}. Error: {e}")
                return False
        
        if not path_to_validate.is_dir():
            logger.error(f"Path is not a directory: {path_to_validate}")
            return False
        
        if not os.access(path_to_validate, os.W_OK):
            logger.error(f"Path is not writable: {path_to_validate}")
            return False
        
        if not os.access(path_to_validate, os.R_OK):
            logger.error(f"Path is not readable: {path_to_validate}")
            return False
        return True

    def get_unity_dialogues_path(self) -> Optional[Path]:
        """Returns the currently configured and validated Unity dialogues path."""
        # Re-validate every time it's requested to ensure it's still valid?
        # Or trust the one initialized, and rely on set_unity_dialogues_path for changes.
        # For now, returning the initialized one. If it was None, means it failed init.
        if self.unity_dialogues_path and self._validate_and_prepare_path(self.unity_dialogues_path):
            return self.unity_dialogues_path
        
        # If current path is None or became invalid, try to re-initialize
        logger.warning("Current Unity dialogues path is invalid or not set. Attempting to re-initialize.")
        self.unity_dialogues_path = self._initialize_unity_dialogues_path()
        return self.unity_dialogues_path

    def get_unity_layouts_path(self) -> Optional[Path]:
        """Retourne le répertoire des layouts (Assets/Layouts), frère de Assets/Dialogue.
        
        Les layouts sont stockés à part des dialogues pour séparer clairement
        contenu (.json dans Dialogue) et positions (.layout.json dans Layouts).
        """
        dialogue_path = self.get_unity_dialogues_path()
        if not dialogue_path:
            return None
        layouts_path = Path(dialogue_path).parent / "Layouts"
        return layouts_path

    def get_unity_journal_path(self) -> Optional[Path]:
        """Retourne le dossier des journaux d'édition (``Journal``), frère de ``Dialogue``.

        Le journal (versions, options, provenance, notes écartées) n'est pas du dialogue :
        il vit à part, comme le layout, et l'export Unity ne le lit jamais.
        """
        dialogue_path = self.get_unity_dialogues_path()
        if not dialogue_path:
            return None
        return Path(dialogue_path).parent / "Journal"

    def get_scene_backup_dir(self) -> Path:
        """Dossier des archives de scènes (``SCENE_BACKUP_DIR``).

        En production, hors du dossier de l'application : le déploiement y fait
        ``git reset --hard``.
        """
        configured = os.getenv("SCENE_BACKUP_DIR", "").strip()
        if configured:
            return Path(configured).expanduser()
        if is_production_environment():
            return Path.home() / "DialogueGenerator-sauvegardes"
        return DIALOGUE_GENERATOR_DIR / "data" / "scene_backups"

    def get_scene_backup_git_url(self) -> Optional[str]:
        """Dépôt privé qui reçoit les archives (``SCENE_BACKUP_GIT_URL``) ; absent : aucun envoi."""
        return os.getenv("SCENE_BACKUP_GIT_URL", "").strip() or None

    def get_scene_backup_git_ssh_key(self) -> Optional[Path]:
        """Clé privée réservée à ce dépôt (``SCENE_BACKUP_GIT_SSH_KEY``)."""
        configured = os.getenv("SCENE_BACKUP_GIT_SSH_KEY", "").strip()
        return Path(configured).expanduser() if configured else None

    def get_scene_backup_heartbeat_url(self) -> Optional[str]:
        """Adresse appelée après chaque sauvegarde réussie ; absente : aucun appel."""
        return os.getenv("SCENE_BACKUP_HEARTBEAT_URL", "").strip() or None

    def set_unity_dialogues_path(self, new_path_str: Union[str, Path]) -> bool:
        """Sets and saves the new Unity dialogues path after validation.
        
        NOTE: This method is kept for API compatibility but the path is now
        always Assets/Dialogue from project root. User configuration is no longer allowed.
        """
        # Ignorer la configuration utilisateur, toujours utiliser le chemin par défaut
        logger.warning(f"set_unity_dialogues_path called with '{new_path_str}' but user configuration is disabled. Using default path.")
        return self._validate_and_prepare_path(DEFAULT_UNITY_DIALOGUES_PATH)
