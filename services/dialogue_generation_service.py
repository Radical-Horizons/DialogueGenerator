import logging

from core.context.context_builder import ContextBuilder
from core.prompt.prompt_engine import PromptEngine

logger = logging.getLogger(__name__)


class DialogueGenerationService:
    """Donne aux routes de génération le ``ContextBuilder`` et le ``PromptEngine`` du container."""
    def __init__(self, context_builder: ContextBuilder, prompt_engine: PromptEngine):
        """
        Initialise le service de génération de dialogues.
        
        Args:
            context_builder: Composant qui construit le contexte basé sur les sélections utilisateur
            prompt_engine: Composant qui construit les prompts pour le LLM
        """
        self.context_builder = context_builder
        self.prompt_engine = prompt_engine
        
        # Initialisation du logger
        self.logger = logging.getLogger(__name__)
        logger.info("DialogueGenerationService initialized.")
