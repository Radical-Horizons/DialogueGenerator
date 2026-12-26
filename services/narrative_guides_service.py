"""Service pour gérer les guides narratifs (Guide des dialogues + Guide de narration)."""
import logging
import re
from typing import Dict, Any

from services.notion_cache import get_notion_cache

logger = logging.getLogger(__name__)


class NarrativeGuidesService:
    """Service pour gérer les guides narratifs.
    
    Charge les guides depuis le cache Notion et les formate pour injection dans les prompts.
    """
    
    def __init__(self, cache=None):
        """Initialise le service des guides narratifs.
        
        Args:
            cache: Instance de NotionCache. Si None, utilise le singleton.
        """
        # IMPORTANT: ne pas résoudre le singleton au __init__ pour faciliter les tests.
        # Certains tests patchent `get_notion_cache` après l'initialisation du container FastAPI.
        self.cache = cache
        logger.info("NarrativeGuidesService initialisé")
    
    def load_guides(self) -> Dict[str, Any]:
        """Charge les guides depuis le cache.
        
        Returns:
            Dictionnaire avec les guides (dialogue_guide, narrative_guide).
        """
        cache = self.cache
        if cache is None:
            cache = get_notion_cache()

        dialogue_guide_data = cache.get("dialogue_guide")
        narrative_guide_data = cache.get("narrative_guide")
        
        guides = {
            "dialogue_guide": dialogue_guide_data.get("content", "") if dialogue_guide_data else "",
            "narrative_guide": narrative_guide_data.get("content", "") if narrative_guide_data else ""
        }
        
        logger.info(
            f"Guides chargés: dialogue ({len(guides['dialogue_guide'])} chars), "
            f"narration ({len(guides['narrative_guide'])} chars)"
        )
        
        return guides
    
    def format_for_prompt(self, guides: Dict[str, Any]) -> str:
        """Formate les guides pour injection dans le prompt système.
        
        Args:
            guides: Dictionnaire avec les guides.
        
        Returns:
            Texte formaté pour injection dans le prompt.
        """
        lines = ["[GUIDES NARRATIFS]"]
        
        # Guide des dialogues
        dialogue_content = guides.get("dialogue_guide", "")
        if dialogue_content:
            lines.append("\n--- GUIDE DES DIALOGUES ---")
            # Simplifier le markdown pour le prompt (enlever les callouts complexes)
            simplified = self._simplify_markdown(dialogue_content)
            lines.append(simplified)
        
        # Guide de narration
        narrative_content = guides.get("narrative_guide", "")
        if narrative_content:
            lines.append("\n--- GUIDE DE NARRATION ---")
            simplified = self._simplify_markdown(narrative_content)
            lines.append(simplified)
        
        formatted_text = "\n".join(lines)
        logger.debug(f"Formatage guides: {len(formatted_text)} caractères")
        return formatted_text
    
    def _simplify_markdown(self, content: str) -> str:
        """Simplifie le markdown pour le prompt (enlève les balises complexes).
        
        Args:
            content: Contenu markdown.
        
        Returns:
            Texte simplifié.
        """
        # Enlever les callouts (remplacer par le texte)
        content = re.sub(r'<callout[^>]*>', '', content)
        content = re.sub(r'</callout>', '', content)
        
        # Enlever les mentions de pages
        content = re.sub(r'<mention-page[^>]*>.*?</mention-page>', '', content)
        
        # Enlever les balises HTML restantes
        content = re.sub(r'<[^>]+>', '', content)
        
        # Nettoyer les espaces multiples
        content = re.sub(r'\n{3,}', '\n\n', content)
        content = re.sub(r' {2,}', ' ', content)
        
        return content.strip()

