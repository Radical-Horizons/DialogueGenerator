"""Service pour gérer les guides narratifs (Guide des dialogues + Guide de narration)."""
import logging
import re
from datetime import datetime
from typing import Dict, Optional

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
    
    def last_sync(self) -> Optional[str]:
        """Date ISO du guide synchronisé il y a le plus longtemps, None si l'un ne l'a jamais été."""
        cache = get_notion_cache() if self.cache is None else self.cache
        dates = [cache.synced_at(key) for key in ("dialogue_guide", "narrative_guide")]
        known = [date for date in dates if date is not None]
        return min(known, key=datetime.fromisoformat) if len(known) == len(dates) else None

    def load_guides(self) -> Dict[str, str]:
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
    
    def load_for_prompt(self) -> Dict[str, str]:
        """Guides tels que le modèle les lit : sans callouts, mentions ni balises.

        Returns:
            Textes ``dialogue_guide`` et ``narrative_guide``, vides s'ils n'ont pas été synchronisés.
        """
        return {name: self._simplify_markdown(content) for name, content in self.load_guides().items()}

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

