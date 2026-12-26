"""Demande de la première réplique d'une scène, et base commune des demandes qui construisent un prompt."""
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

from constants import Defaults, ModelNames
from core.llm.unity_allowed_models import get_unity_structured_output_allowed_models
from models.context_selection import ContextSelection


class BasePromptRequest(BaseModel):
    """Base pour les requêtes de construction de prompt."""
    user_instructions: str = Field(..., min_length=1, description="Instructions spécifiques pour la scène")
    context_selections: ContextSelection = Field(..., description="Sélections de contexte GDD")
    npc_speaker_id: Optional[str] = Field(None, description="ID du PNJ interlocuteur (si None, utiliser le premier personnage sélectionné)")
    player_character_id: Optional[str] = Field(
        None,
        description="PJ jouable (Uresaïr, L'Éthérée, Vethraak, Eonundé) — voix des choices",
    )
    max_context_tokens: int = Field(
        default=Defaults.CONTEXT_TOKENS,
        ge=Defaults.MIN_CONTEXT_TOKENS,
        le=Defaults.MAX_CONTEXT_TOKENS,
        description="Nombre maximum de tokens pour le contexte",
    )
    system_prompt_override: Optional[str] = Field(None, description="Surcharge du system prompt")
    author_profile: Optional[str] = Field(None, description="Profil d'auteur global (style réutilisable entre scènes)")
    game_rules: Optional[str] = Field(None, description="Règles du jeu spécifiques à appliquer au dialogue")
    max_choices: Optional[int] = Field(None, ge=0, le=8, description="Nombre maximum de choix à générer (0-8, ou None pour laisser l'IA décider librement)")
    choices_mode: Literal["free", "capped"] = Field(default="free", description="Mode de génération des choix")
    narrative_tags: Optional[List[str]] = Field(None, description="Tags narratifs pour guider le ton (ex: tension, humour, dramatique)")
    vocabulary_config: Optional[Dict[str, str]] = Field(None, description="Configuration du vocabulaire par niveau")
    include_narrative_guides: bool = Field(default=True, description="Inclure les guides narratifs dans le prompt")
    scene_type: Optional[str] = Field(
        None,
        description=(
            "Type de scène (first_meeting, conversation, …) — influence les beats dramatiques "
            "et l'ancrage première rencontre in-game"
        ),
    )
    organization_mode: Optional[str] = Field(
        "narrative",
        description="Mode d'organisation du contexte GDD (default, narrative, minimal)",
    )
    previous_dialogue_preview: Optional[str] = Field(
        None, description="Ignoré : dialogue précédent, encore accepté des onglets ouverts avant son retrait"
    )
    in_game_flags: Optional[List[Dict[str, Any]]] = Field(None, description="Flags in-game sélectionnés pour la génération réactive")
    llm_model_identifier: str = Field(
        default=ModelNames.GPT_5_MINI,
        description="Identifiant du modèle LLM (estimation tokens / coût / comptage prompt)",
    )
    # Plafond API — doit couvrir le slider UI (COMPLETION_TOKENS_LIMITS.MAX) ; voir .claude/rules/api_validation_errors.md
    max_completion_tokens: Optional[int] = Field(
        default=None,
        ge=100,
        le=Defaults.MAX_COMPLETION_TOKENS,
        description="Nombre maximum de tokens de completion à utiliser pour l'estimation de coût",
    )

    reasoning_effort: Optional[
        Literal["none", "minimal", "low", "medium", "high", "xhigh", "max"]
    ] = Field(
        None,
        description=(
            "Niveau de raisonnement GPT-5.6 (none=rapide, max=exploration maximale). "
            "« minimal » reste accepté pour compatibilité UI."
        ),
    )

    @field_validator('max_context_tokens')
    @classmethod
    def validate_max_context_tokens(cls, v: int) -> int:
        """Valide que max_context_tokens est dans les limites autorisées (règle métier)."""
        if v < Defaults.MIN_CONTEXT_TOKENS:
            raise ValueError(
                f"max_context_tokens doit être au minimum {Defaults.MIN_CONTEXT_TOKENS} (reçu: {v})"
            )
        if v > Defaults.MAX_CONTEXT_TOKENS:
            raise ValueError(f"max_context_tokens ne peut pas dépasser {Defaults.MAX_CONTEXT_TOKENS} (reçu: {v})")
        return v


class GenerateUnityDialogueRequest(BasePromptRequest):
    """Demande de la première réplique d'une scène (sans parent)."""
    dialogue_id: Optional[str] = Field(
        None,
        description=(
            "Dialogue auquel rattacher le nœud créé : son record d'usage est annoté "
            "(coût par nœud, prompt historique, conversations IA)."
        ),
    )
    variant: bool = Field(
        False,
        description=(
            "Job d'ouverture : autre option d'une première réplique déjà écrite "
            "(type « Variante » au suivi d'usage)"
        ),
    )

    @field_validator("llm_model_identifier", mode="before")
    @classmethod
    def validate_llm_model_identifier_for_structured_output(cls, v: str) -> str:
        """Restreint les modèles autorisés pour garantir le structured output.

        Objectif: fiabiliser la génération Unity (Structured Output obligatoire) sur les
        modèles validés en prod. D'autres modèles peuvent être proposés ailleurs dans
        l'app (tests/coûts), mais cette route doit rester robuste.
        """
        allowed = get_unity_structured_output_allowed_models()
        normalized = ModelNames.normalize_model_id(v)
        if normalized not in allowed:
            raise ValueError(
                "Modèle non supporté pour la génération Unity (structured output requis). "
                f"Modèles autorisés: {', '.join(sorted(allowed))}. "
                f"Reçu: {v}"
            )
        return normalized
    
    @field_validator('context_selections', mode='after')
    @classmethod
    def validate_at_least_one_character(cls, v: ContextSelection) -> ContextSelection:
        """Valide qu'au moins un personnage est sélectionné (règle métier Unity).
        
        Raises:
            ValueError: Si aucun personnage n'est sélectionné.
        """
        all_characters = (v.characters_full or []) + (v.characters_excerpt or [])
        if v.scene_protagonists:
            all_characters.extend(
                str(name)
                for name in v.scene_protagonists.values()
                if isinstance(name, str) and name.strip()
            )
        if not all_characters:
            raise ValueError("Au moins un personnage doit être sélectionné pour générer un dialogue Unity")
        return v
    
    @field_validator('max_completion_tokens', mode='before')
    @classmethod
    def validate_max_completion_tokens(cls, v: Optional[int]) -> Optional[int]:
        """Valide que max_completion_tokens est dans les limites autorisées (règle métier).
        
        Recommandation OpenAI: 25000 tokens minimum pour reasoning summary.
        Limite max alignée avec Defaults.MAX_COMPLETION_TOKENS (capacités modèles récents).
        """
        if v is not None:
            if v < 100:
                raise ValueError(f"max_completion_tokens doit être au minimum 100 (reçu: {v})")
            if v > Defaults.MAX_COMPLETION_TOKENS:
                raise ValueError(
                    f"max_completion_tokens ne peut pas dépasser {Defaults.MAX_COMPLETION_TOKENS} (reçu: {v})"
                )
        return v
