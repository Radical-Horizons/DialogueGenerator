"""Schémas Pydantic pour le vocabulaire Alteir et les guides narratifs."""
from typing import Dict, Optional
from pydantic import BaseModel, Field


class VocabularySyncResponse(BaseModel):
    """Réponse de synchronisation du vocabulaire.
    
    Attributes:
        success: Indique si la synchronisation a réussi.
        terms_count: Nombre de termes synchronisés.
        last_sync: Timestamp de dernière synchronisation.
        error: Message d'erreur si la synchronisation a échoué.
    """
    success: bool = Field(..., description="Indique si la synchronisation a réussi")
    terms_count: int = Field(default=0, description="Nombre de termes synchronisés")
    last_sync: Optional[str] = Field(None, description="Timestamp de dernière synchronisation (ISO format)")
    error: Optional[str] = Field(None, description="Message d'erreur si échec")


class NarrativeGuidesSyncResponse(BaseModel):
    """Réponse de synchronisation des guides narratifs.
    
    Attributes:
        success: Indique si la synchronisation a réussi.
        dialogue_guide_length: Longueur du guide des dialogues (caractères).
        narrative_guide_length: Longueur du guide de narration (caractères).
        last_sync: Timestamp de dernière synchronisation.
        error: Message d'erreur si la synchronisation a échoué.
    """
    success: bool = Field(..., description="Indique si la synchronisation a réussi")
    dialogue_guide_length: int = Field(default=0, description="Longueur du guide des dialogues")
    narrative_guide_length: int = Field(default=0, description="Longueur du guide de narration")
    last_sync: Optional[str] = Field(None, description="Timestamp de dernière synchronisation (ISO format)")
    error: Optional[str] = Field(None, description="Message d'erreur si échec")


class VocabularyStatsResponse(BaseModel):
    """Réponse contenant les statistiques du vocabulaire.
    
    Attributes:
        total: Nombre total de termes.
        by_popularité: Nombre de termes par niveau de popularité.
    """
    total: int = Field(..., description="Nombre total de termes")
    by_popularité: Dict[str, int] = Field(default_factory=dict, description="Nombre par popularité")
