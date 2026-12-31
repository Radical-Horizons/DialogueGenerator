"""Contexte GDD et catalogues pour les prompts de génération de nœuds du graphe.

``build_scene_context`` (fiches de la scène et de sa recherche) pour le contexte structuré,
``load_prompt_catalogs`` pour caractéristiques / compétences / traits, puis
``PromptEngine.build_prompt``.

- Suite d'une réplique (``build``) : le contexte est résolu **une fois** par requête ; ``render``
  ne fait qu'assembler le prompt XML autour du corps propre à chaque appel LLM (un choix, une
  issue de test…), qui porte l'historique du chemin et la consigne du nœud à écrire.
- Première réplique (``build_opening``) : pas d'historique, un seul appel, donc le prompt entier.
"""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, Callable, Dict, List, Optional

from constants import Defaults
from core.context.context_builder import ContextBuilder
from core.prompt.prompt_engine import BuiltPrompt, PromptEngine, PromptInput
from services.context_budget_allocator import BudgetAllocation
from services.context_truncator import cap_context_text_to_budget
from services.dialogue_dramatic_progression import (
    DEFAULT_PROGRESSION_MAX_DEPTH,
    compose_generation_instructions,
)
from services.prompt_builder import fit_context_to_budget
from services.prompt_catalog_loader import load_prompt_catalogs
from services.prompt_settings import PromptSettings
from services.scene_dramatis import enrich_context_selections_for_scene, resolve_scene_dramatis
from services.scene_instruction_loader import augment_first_meeting_instructions
from services.scene_search_context import build_scene_context
from services.skill_catalog_service import SkillCatalogService
from services.trait_catalog_service import TraitCatalogService

if TYPE_CHECKING:
    from models.context_selection import ContextSelection
    from services.opening_request import GenerateUnityDialogueRequest

logger = logging.getLogger(__name__)

# (corps des instructions, plafond de choix transmis au LLM) -> prompt complet.
# Plafond ``None`` = mode libre (2 à 8 choix), ``0`` = feuille.
PromptRenderer = Callable[[str, Optional[int]], str]


@dataclass(frozen=True)
class GraphPromptContext:
    """Contexte GDD structuré et catalogues, résolus pour une requête de génération."""

    prompt_engine: PromptEngine
    structured_context: Any
    npc_speaker_id: str
    player_character_id: str
    skills_list: List[str]
    attributes_list: List[str]
    traits_list: List[str]
    scene_location: Optional[Dict[str, Any]] = None
    narrative_tags: Optional[List[str]] = None
    author_profile: Optional[str] = None
    game_rules: Optional[str] = None
    max_context_tokens: int = Defaults.CONTEXT_TOKENS
    llm_model_identifier: Optional[str] = None
    prompt_settings: PromptSettings = field(default_factory=PromptSettings)
    context_summary: Optional[str] = None
    """Texte des fiches, où se cherchent les termes du vocabulaire en « Automatique »."""

    def render(self, body: str, max_choices: Optional[int]) -> str:
        """Assemble le prompt complet (contrat, catalogues, contexte GDD, scène).

        Args:
            body: Historique du chemin + consigne du nœud (section instructions de scène).
            max_choices: Plafond de choix envoyé au LLM (``None`` = libre, ``0`` = feuille).

        Returns:
            Prompt XML complet.
        """
        return self.render_built(body, max_choices).raw_prompt

    def render_built(self, body: str, max_choices: Optional[int]) -> BuiltPrompt:
        """Comme ``render``, avec la structure du prompt (aperçu du tiroir Contexte).

        Args:
            body: Historique du chemin + consigne du nœud.
            max_choices: Plafond de choix envoyé au LLM.

        Returns:
            Prompt construit : texte brut et ``structured_prompt``.
        """
        return self.prompt_engine.build_prompt(
            PromptInput(
                user_instructions=body,
                npc_speaker_id=self.npc_speaker_id,
                player_character_id=self.player_character_id,
                skills_list=self.skills_list,
                attributes_list=self.attributes_list,
                traits_list=self.traits_list,
                structured_context=self.structured_context,
                scene_location=self.scene_location,
                choices_mode="free" if max_choices is None else "capped",
                max_choices=max_choices,
                narrative_tags=self.narrative_tags,
                author_profile=self.author_profile,
                game_rules=self.game_rules,
                vocabulary_config=self.prompt_settings.vocabulary_config,
                include_narrative_guides=self.prompt_settings.include_narrative_guides,
                context_summary=self.context_summary,
                max_context_tokens=self.max_context_tokens,
                llm_model_identifier=self.llm_model_identifier,
            )
        )


    def budget_cuts(self) -> BudgetAllocation:
        """Ce que le budget coupe dans ce contexte : la même répartition que ``render``."""
        return fit_context_to_budget(
            self.structured_context,
            self.max_context_tokens,
            npc_speaker_id=self.npc_speaker_id,
            player_character_id=self.player_character_id,
        )


class GraphPromptContextFactory:
    """Résout le contexte GDD et les catalogues d'une génération de réplique."""

    def __init__(
        self,
        context_builder: ContextBuilder,
        prompt_engine: PromptEngine,
        skill_service: SkillCatalogService,
        trait_service: TraitCatalogService,
    ) -> None:
        """Injecte les services du prompt.

        Args:
            context_builder: Constructeur de contexte GDD (singleton du container).
            prompt_engine: Moteur de prompt (singleton du container).
            skill_service: Catalogue des compétences.
            trait_service: Catalogue des traits.
        """
        self._context_builder = context_builder
        self._prompt_engine = prompt_engine
        self._skill_service = skill_service
        self._trait_service = trait_service

    def default_system_prompt(self) -> str:
        """System prompt des suites (``config/system_prompts``).

        Sans lui, elles retombaient sur le gabarit générique de ``llm_config.json``, que garde
        l'ouverture sans surcharge.

        Raises:
            SystemPromptMissingError: Prompt vide ou illisible ; l'estimation, qui précède tout
                appel, le lit déjà et refuse donc la génération.
        """
        return self._prompt_engine.system_prompt_template

    def build(
        self,
        context_selections: Dict[str, Any],
        *,
        npc_speaker_id: str,
        player_character_id: str,
        scene_instruction: str,
        narrative_tags: Optional[List[str]] = None,
        author_profile: Optional[str] = None,
        game_rules: Optional[str] = None,
        llm_model_identifier: Optional[str] = None,
        max_context_tokens: int = Defaults.CONTEXT_TOKENS,
        prompt_settings: Optional[PromptSettings] = None,
    ) -> GraphPromptContext:
        """Construit le contexte (bloquant : à appeler hors boucle event).

        Args:
            context_selections: Sélection déjà enrichie pour la scène (PJ, PNJ, extrait).
            npc_speaker_id: PNJ qui parle dans ``line``.
            player_character_id: PJ qui parle dans ``choices``.
            scene_instruction: Consigne de l'auteur (sert au tri du contexte).
            narrative_tags: Tags de ton éventuels.
            author_profile: Directives d'auteur éventuelles.
            game_rules: Règles du jeu des Réglages (``<contract><game_rules>``).
            llm_model_identifier: Modèle (comptage de tokens du prompt).
            max_context_tokens: Budget du bloc contexte GDD.
            prompt_settings: Champs, organisation, vocabulaire et guides des Réglages.

        Returns:
            Contexte prêt à être rendu autour de chaque corps de prompt.
        """
        from models.context_selection import ContextSelection

        settings = prompt_settings or PromptSettings()
        selection = ContextSelection.model_validate(context_selections)
        structured_context = build_scene_context(
            self._context_builder,
            selection,
            scene_instruction=scene_instruction,
            organization_mode=settings.organization_mode,
            max_tokens=max_context_tokens,
            field_configs=settings.chosen_fields(self._context_builder.context_config),
        )
        skills_list, attributes_list, traits_list = load_prompt_catalogs(
            self._skill_service, self._trait_service
        )
        logger.debug(
            "Contexte graphe résolu : PNJ=%s, PJ=%s, %d compétences, %d traits",
            npc_speaker_id,
            player_character_id,
            len(skills_list),
            len(traits_list),
        )
        return GraphPromptContext(
            prompt_engine=self._prompt_engine,
            structured_context=structured_context,
            npc_speaker_id=npc_speaker_id,
            player_character_id=player_character_id,
            skills_list=skills_list,
            attributes_list=attributes_list,
            traits_list=traits_list,
            scene_location=selection.scene_location,
            narrative_tags=narrative_tags,
            author_profile=author_profile,
            game_rules=game_rules,
            max_context_tokens=max_context_tokens,
            llm_model_identifier=llm_model_identifier,
            prompt_settings=settings,
            context_summary=(
                self._context_summary(structured_context, selection, max_context_tokens, npc_speaker_id)
                if settings.reads_context_for_vocabulary()
                else None
            ),
        )

    def _context_summary(
        self, structured_context: Any, selection: ContextSelection, max_context_tokens: int, npc_speaker_id: str
    ) -> str:
        """Texte des fiches envoyées, où se cherche le vocabulaire ; le prompt, lui, garde la structure."""
        return cap_context_text_to_budget(
            self._context_builder.serialize_context_to_text(structured_context),
            max_context_tokens,
            protect_entity_names=[npc_speaker_id],
            all_entity_names=[*selection.characters_full, *selection.characters_excerpt],
        )

    def build_opening(self, request: GenerateUnityDialogueRequest) -> BuiltPrompt:
        """Construit le prompt de la première réplique d'une scène (bloquant : hors boucle event).

        Args:
            request: Demande d'ouverture ; au moins un personnage, garanti par son schéma.

        Returns:
            Prompt complet, tel que le modèle le recevra.
        """
        dramatis = resolve_scene_dramatis(
            player_character_id=request.player_character_id,
            npc_speaker_id=request.npc_speaker_id,
            context_selections=request.context_selections.model_dump(),
            character_catalog=self._context_builder.get_characters_names(),
        )
        selection = enrich_context_selections_for_scene(
            request.context_selections, dramatis, context_builder=self._context_builder
        )
        instructions = request.user_instructions.strip()
        if request.scene_type == "first_meeting" and "--- Référence canonique" not in instructions:
            instructions = augment_first_meeting_instructions(
                instructions,
                npc_speaker_id=dramatis.npc_speaker_id,
                context_builder=self._context_builder,
            )
        instructions = compose_generation_instructions(
            instructions,
            depth=0,
            max_depth=DEFAULT_PROGRESSION_MAX_DEPTH,
            is_start=True,
            scene_type=request.scene_type,
        )
        structured_context = build_scene_context(
            self._context_builder,
            selection,
            scene_instruction=instructions,
            organization_mode=request.organization_mode,
            max_tokens=request.max_context_tokens,
            field_configs=request.chosen_fields(self._context_builder.context_config),
        )
        skills_list, attributes_list, traits_list = load_prompt_catalogs(
            self._skill_service, self._trait_service
        )
        return self._prompt_engine.build_prompt(
            PromptInput(
                user_instructions=instructions,
                npc_speaker_id=dramatis.npc_speaker_id,
                player_character_id=dramatis.player_character_id,
                skills_list=skills_list,
                attributes_list=attributes_list,
                traits_list=traits_list,
                context_summary=self._context_summary(
                    structured_context, selection, request.max_context_tokens, dramatis.npc_speaker_id
                ),
                structured_context=structured_context,
                scene_location=selection.scene_location,
                max_choices=request.max_choices,
                choices_mode=request.choices_mode,
                narrative_tags=request.narrative_tags,
                author_profile=request.author_profile,
                game_rules=request.game_rules,
                vocabulary_config=request.vocabulary_config,
                include_narrative_guides=request.include_narrative_guides,
                in_game_flags=request.in_game_flags,
                max_context_tokens=request.max_context_tokens,
                llm_model_identifier=request.llm_model_identifier,
            )
        )


class MemoizedPromptContextFactory:
    """Même contrat que la fabrique, sans reconstruire deux fois le même contexte.

    Sert à estimer un lot : ses parents partagent presque toujours la fiche de scène.
    Durée de vie : une estimation (le GDD peut changer ensuite).
    """

    def __init__(self, factory: GraphPromptContextFactory) -> None:
        """Enveloppe la fabrique réelle."""
        self._factory = factory
        self._built: Dict[str, GraphPromptContext] = {}

    def default_system_prompt(self) -> str:
        """System prompt de la fabrique enveloppée."""
        return self._factory.default_system_prompt()

    def build(self, context_selections: Dict[str, Any], **kwargs: Any) -> GraphPromptContext:
        """Comme ``GraphPromptContextFactory.build``, mémorisé par arguments."""
        key = json.dumps(
            [context_selections, kwargs], sort_keys=True, ensure_ascii=False, default=str
        )
        if key not in self._built:
            self._built[key] = self._factory.build(context_selections, **kwargs)
        return self._built[key]
