"""Suggestions de templates selon le scénario (Story 6.9)."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Any, Callable, List, Mapping, Optional, Sequence

from models.template import PrebuiltTemplate, Template, TemplateSuggestionItem
from services.job_ownership import template_owner_key
from services.scene_instruction_loader import extract_rencontre_initiale
from services.template_service import TemplateService
from services.owned_item_access import OwnedItemAccessService
from services.template_suggestion_score import (
    MAX_SUGGESTIONS,
    SuggestionCandidateFeatures,
    SuggestionQuery,
    SuggestionScore,
    has_first_meeting_flag,
    score_candidate,
)

logger = logging.getLogger(__name__)
FlagNamesLoader = Callable[[], Sequence[str]]
#: Fiche GDD d'un personnage, par son nom.
CharacterLoader = Callable[[str], Optional[dict[str, Any]]]


def _normalize_scene_type(scene_type: str) -> str:
    """Ignore le placeholder ``Generic`` du formulaire (non branché)."""
    cleaned = (scene_type or "").strip()
    if not cleaned or cleaned.casefold() == "generic":
        return ""
    return cleaned


def _has_suggestion_signals(query: SuggestionQuery) -> bool:
    """True s'il existe au moins un signal de scénario (état vide sinon)."""
    if (query.instructions or "").strip():
        return True
    if (query.scene_type or "").strip():
        return True
    if any(str(item).strip() for item in query.characters):
        return True
    if any(str(item).strip() for item in query.locations):
        return True
    return query.has_rencontre_initiale


@dataclass(frozen=True)
class _RankedItem:
    """Candidat scoré en attente de tri."""

    score: SuggestionScore
    item: TemplateSuggestionItem


class TemplateSuggestionService:
    """Assemble les candidats lisibles et les note."""

    def __init__(
        self,
        *,
        access_service: OwnedItemAccessService,
        character_loader: CharacterLoader,
        flag_names_loader: FlagNamesLoader | None = None,
    ) -> None:
        """Injecte le service d'accès, la lecture des fiches et du catalogue de flags GDD."""
        self._sharing = access_service
        self._character_loader = character_loader
        self._flag_names_loader = flag_names_loader or tuple

    def suggest(
        self,
        *,
        current_user: Mapping[str, object],
        template_service: TemplateService,
        instructions: str,
        scene_type: str,
        characters: List[str],
        locations: List[str],
    ) -> List[TemplateSuggestionItem]:
        """Classe les templates visibles, puis les fiches livrées que rien de visible ne porte déjà."""
        query = SuggestionQuery(
            instructions=instructions or "",
            scene_type=_normalize_scene_type(scene_type),
            characters=tuple(characters or ()),
            locations=tuple(locations or ()),
            has_rencontre_initiale=(
                any(
                    extract_rencontre_initiale(self._character_loader(name))
                    for name in characters or ()
                )
                or has_first_meeting_flag(characters or (), self._flag_names_loader())
            ),
        )
        if not _has_suggestion_signals(query):
            return []
        visible = self._sharing.list_visible(
            template_service.list_templates(),
            current_user,
        )

        pending: list[_RankedItem] = []
        for template in visible:
            ranked = self._score_custom(template, query)
            if ranked is not None:
                pending.append(ranked)

        visible_names = {template.name.strip() for template in visible}
        for prebuilt in template_service.list_prebuilt_templates():
            if prebuilt.name.strip() in visible_names:
                continue
            ranked = self._score_prebuilt(prebuilt, query)
            if ranked is not None:
                pending.append(ranked)

        pending.sort(
            key=lambda entry: (-entry.score.score, entry.item.name.casefold(), entry.item.id)
        )
        result = [entry.item for entry in pending[:MAX_SUGGESTIONS]]
        logger.info(
            "Suggestions templates: %s résultats (user=%s)",
            len(result),
            template_owner_key(current_user),
        )
        return result

    def _score_custom(
        self,
        template: Template,
        query: SuggestionQuery,
    ) -> Optional[_RankedItem]:
        """Score un custom visible."""
        features = SuggestionCandidateFeatures(
            name=template.name,
            description=template.description,
            category=template.category,
            scene_type_hint="",
            scene_type=template.configuration.sceneType,
            instructions=template.configuration.instructions,
            characters=tuple(template.configuration.characters),
            locations=tuple(template.configuration.locations),
        )
        scored = score_candidate(features, query)
        if scored.score <= 0:
            return None
        item = TemplateSuggestionItem(
            source="custom",
            id=template.id,
            name=template.name,
            description=template.description,
            category=template.category,
            icon=template.icon,
            score=scored.score,
            reasons=list(scored.reasons),
            configuration=template.configuration,
            relation=template.relation,
        )
        return _RankedItem(score=scored, item=item)

    def _score_prebuilt(
        self,
        prebuilt: PrebuiltTemplate,
        query: SuggestionQuery,
    ) -> Optional[_RankedItem]:
        """Score une fiche pré-built."""
        features = SuggestionCandidateFeatures(
            name=prebuilt.name,
            description=prebuilt.description,
            category=prebuilt.category,
            scene_type_hint=prebuilt.sceneTypeHint,
            scene_type=prebuilt.configuration.sceneType,
            instructions=prebuilt.configuration.instructions,
            characters=tuple(prebuilt.configuration.characters),
            locations=tuple(prebuilt.configuration.locations),
        )
        scored = score_candidate(features, query)
        if scored.score <= 0:
            return None
        item = TemplateSuggestionItem(
            source="prebuilt",
            id=prebuilt.id,
            name=prebuilt.name,
            description=prebuilt.description,
            category=prebuilt.category,
            icon=prebuilt.icon,
            score=scored.score,
            reasons=list(scored.reasons),
            configuration=prebuilt.configuration,
            sceneTypeHint=prebuilt.sceneTypeHint,
            gddSystem=prebuilt.gddSystem,
            objectif=prebuilt.objectif,
            casUsage=prebuilt.casUsage,
            examples=list(prebuilt.examples),
            addedAt=prebuilt.addedAt,
        )
        return _RankedItem(score=scored, item=item)
