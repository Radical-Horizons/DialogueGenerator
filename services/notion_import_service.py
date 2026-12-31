"""Service pour récupérer les données depuis Notion."""
import logging
from typing import Any, Callable, Dict, List, Mapping, Optional

logger = logging.getLogger(__name__)

# IDs Notion
VOCABULARY_DATABASE_ID = "2d16e4d21b458016ba74ccb4fbd92b72"
DIALOGUE_GUIDE_PAGE_ID = "1886e4d21b45812094c4fb4e9666e0cb"
NARRATIVE_GUIDE_PAGE_ID = "1886e4d21b4581339cf2ef6486fa001d"


def _runs_text(runs: List[Dict[str, Any]]) -> str:
    return " ".join(run.get("plain_text", "") for run in runs)


def _option_name(option: Dict[str, Any]) -> str:
    return option.get("name", "")


# Lecture d'une valeur non vide, selon le type de la propriété. Un type absent d'ici est ignoré.
_PROPERTY_READERS: Mapping[str, Callable[[Any], str]] = {
    "title": _runs_text,
    "rich_text": _runs_text,
    "select": _option_name,
    "status": _option_name,
    "multi_select": lambda options: ", ".join(map(_option_name, options)),
    "number": str,
    "date": lambda date: date.get("start", ""),
    "checkbox": lambda checked: "Oui" if checked else "",
    "url": str,
    "email": str,
    "phone_number": str,
}


class NotionImportService:
    """Service pour récupérer les données depuis Notion.
    
    Utilise l'API Notion officielle pour récupérer les données.
    """
    
    def __init__(self, api_client=None):
        """Initialise le service d'import Notion.
        
        Args:
            api_client: Client API Notion (optionnel, créé automatiquement si None).
        """
        if api_client is None:
            try:
                from services.notion_api_client import NotionAPIClient
                api_client = NotionAPIClient()
            except ValueError as e:
                logger.warning(f"Client Notion API non disponible: {e}")
        self.api_client = api_client
        
        logger.info("NotionImportService initialisé")
    
    @property
    def token_configured(self) -> bool:
        """Vrai si le serveur a un token Notion."""
        return self.api_client is not None

    def _extract_property_value(self, prop: Dict[str, Any]) -> Optional[str]:
        """Valeur d'une propriété Notion en texte, ou ``None`` si elle est vide ou d'un type ignoré.

        Args:
            prop: Propriété Notion au format API.
        """
        kind = prop.get("type", "")
        reader = _PROPERTY_READERS.get(kind)
        value = prop.get(kind)
        if reader is None or value is None:
            return None
        text = reader(value)
        return text if text.strip() else None

    @staticmethod
    def get_dialogue_guide_page_id() -> str:
        """Retourne l'ID de la page Guide des dialogues.
        
        Returns:
            ID de la page.
        """
        return DIALOGUE_GUIDE_PAGE_ID
    
    @staticmethod
    def get_narrative_guide_page_id() -> str:
        """Retourne l'ID de la page Guide de narration.
        
        Returns:
            ID de la page.
        """
        return NARRATIVE_GUIDE_PAGE_ID
    
    async def sync_vocabulary(self) -> List[Dict[str, Any]]:
        """Synchronise le vocabulaire depuis Notion.
        
        Returns:
            Liste des termes formatés.
        """
        if not self.api_client:
            raise ValueError("Client Notion API non disponible. Configurez NOTION_API_KEY.")
        
        # Récupérer toutes les pages de la base de données
        pages = await self.api_client.query_database(VOCABULARY_DATABASE_ID)
        
        terms = []
        for page in pages:
            try:
                properties = page.get("properties", {})
                
                # Utiliser la méthode complète d'extraction (comme dans main.py)
                terme = self._extract_property_value(properties.get("Terme", {}))
                # « Description Compris » dit ce que presque personne ne sait : jamais une définition.
                definition = self._extract_property_value(
                    properties.get("Description Identifié", {})
                ) or self._extract_property_value(properties.get("Description Perçu", {}))
                popularité = self._extract_property_value(properties.get("Scope", {}))
                categorie = self._extract_property_value(properties.get("Domaine", {}))
                type_term = self._extract_property_value(properties.get("Type linguistique", {}))
                origine = self._extract_property_value(properties.get("Origine", {}))
                
                if terme:
                    terms.append({
                        "term": terme,
                        "definition": definition or "",
                        "popularité": popularité or "Occulte",
                        "category": categorie or "Autre",
                        "type": type_term or "",
                        "origin": origine or ""
                    })
            except Exception as e:
                logger.warning(f"Erreur lors du traitement d'une page: {e}")
                continue
        
        logger.info(f"Synchronisation de {len(terms)} termes depuis Notion")
        return terms
    
    async def sync_guide(self, page_id: str) -> Optional[str]:
        """Synchronise un guide narratif depuis Notion.
        
        Args:
            page_id: ID de la page Notion.
            
        Returns:
            Contenu markdown du guide ou None si erreur.
        """
        if not self.api_client:
            raise ValueError("Client Notion API non disponible. Configurez NOTION_API_KEY.")
        
        try:
            content = await self.api_client.get_page_content(page_id)
            logger.info(f"Guide synchronisé depuis Notion (page_id: {page_id}, {len(content)} caractères)")
            return content
        except Exception as e:
            logger.error(f"Erreur lors de la synchronisation du guide: {e}")
            return None
