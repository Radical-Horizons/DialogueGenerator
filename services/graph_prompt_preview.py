"""Répartition par section du prompt d'une suite du graphe (tiroir Contexte, story 20.25).

Le prompt est celui que construit ``estimate-cost`` (donc ``generate-node``) ; ce module ne
fait que le découper dans l'ordre du board ``Contexte`` : fiche de scène, fiches liées,
chemin parcouru, profil d'auteur, instructions techniques. Les sections se comptent sur
le texte réellement rendu ; les instructions techniques prennent le reste, si bien que la
somme des sections est exactement le total du prompt.
"""

from __future__ import annotations

import logging
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, List, Mapping, Optional, Sequence

from services.dialogue_path_context import DialoguePathStep
from services.scene_dramatis import SceneDramatis, normalize_character_name
from services.scene_search_context import MergedSceneSelection
from services.token_estimation_service import count_prompt_tokens_for_model

logger = logging.getLogger(__name__)

CATEGORIES_WITH_MODE: tuple[str, ...] = (
    "characters",
    "locations",
    "items",
    "species",
    "communities",
)
CATEGORIES_WITHOUT_MODE: tuple[str, ...] = (
    "dialogues_examples",
    "narrative_structures",
    "chapters",
    "scenes",
)

SECTION_SCENE = "scene"
SECTION_LINKED = "linked"
SECTION_PATH = "path"
SECTION_AUTHOR = "author_profile"
SECTION_TECHNICAL = "technical"


@dataclass
class PreviewItem:
    """Une ligne d'une section : fiche liée ou étape du chemin."""

    name: str
    tokens: int
    role: Optional[str] = None
    category: Optional[str] = None
    mode: Optional[str] = None
    tag: Optional[str] = None
    chosen: Optional[bool] = None
    """Vrai pour une fiche ajoutée par la recherche de la scène, ou gardée par l'auteur."""
    fiche_id: Optional[str] = None
    """Id Notion, sous une recherche ou des fiches gardées : deux homonymes ont le même nom."""


@dataclass
class PreviewSection:
    """Une section du tiroir, dans l'ordre du board."""

    key: str
    label: str
    tokens: int
    items: List[PreviewItem] = field(default_factory=list)


@dataclass(frozen=True)
class PreviewInput:
    """Ce que la construction du prompt sait déjà (rien n'est recalculé ici)."""

    raw_prompt: str
    total_tokens: int
    model_id: str
    user_instructions: str
    """Consigne de l'auteur, telle qu'il l'a écrite."""
    request_selections: Mapping[str, Any]
    enriched_selections: Mapping[str, Any]
    dramatis: SceneDramatis
    path_steps: Sequence[DialoguePathStep] = ()
    structured_context: Any = None
    scene_search: Optional[MergedSceneSelection] = None
    composed_instructions: str = ""
    """La consigne avec la progression et les contraintes ajoutées : comptées avec les instructions techniques."""


def _key(name: Optional[str]) -> str:
    return normalize_character_name(str(name or ""))


def _count(text: str, model_id: str) -> int:
    return count_prompt_tokens_for_model(text, model_id)


def _parse_prompt(raw_prompt: str) -> Optional[ET.Element]:
    """Racine ``<prompt>`` du XML rendu (sans la déclaration)."""
    try:
        return ET.fromstring(raw_prompt.split("?>", 1)[-1].strip())
    except ET.ParseError:
        logger.warning("Aperçu du prompt : XML illisible, sections réduites au total")
        return None


def _element_tokens(element: Optional[ET.Element], model_id: str) -> int:
    if element is None:
        return 0
    return _count(ET.tostring(element, encoding="unicode"), model_id)


def _structured_item_sizes(structured_context: Any) -> Dict[str, int]:
    """Taille de chaque fiche du contexte structuré, avant plafond (clé = nom normalisé)."""
    sizes: Dict[str, int] = {}
    for section in getattr(structured_context, "sections", None) or []:
        for category in getattr(section, "categories", None) or []:
            for item in getattr(category, "items", None) or []:
                metadata = getattr(item, "metadata", None) or {}
                name = metadata.get("name") or metadata.get("real_name") or getattr(item, "name", "")
                sizes[_key(name)] = int(getattr(item, "tokenCount", None) or 0)
    return sizes


def _rendered_fiche_tokens(
    context: Optional[ET.Element],
    context_tokens: int,
    structured_context: Any,
    model_id: str,
) -> Dict[str, int]:
    """Tokens de chaque fiche telle qu'elle est rendue dans ``<context>``.

    Forme XML : chaque fiche est comptée sur son élément. Forme plate (plafond dépassé, un
    seul ``<gdd_context>``) : le total du bloc est réparti au prorata des fiches.
    """
    if context is None:
        return {}
    rendered: Dict[str, int] = {}
    for category in context:
        for item in category:
            name = item.get("name")
            if name:
                rendered[_key(name)] = _element_tokens(item, model_id)
    if rendered:
        return rendered
    sizes = _structured_item_sizes(structured_context)
    total = sum(sizes.values())
    if not total:
        return {}
    return {name: round(context_tokens * size / total) for name, size in sizes.items()}


def _names(selections: Mapping[str, Any], key: str) -> List[str]:
    value = selections.get(key) or []
    return [str(name) for name in value if str(name).strip()]


def _scene_place_keys(enriched: Mapping[str, Any]) -> set[str]:
    location = enriched.get("scene_location") or {}
    if not isinstance(location, Mapping):
        return set()
    return {_key(location.get(k)) for k in ("lieu", "sous_lieu") if location.get(k)}


def _linked_items(
    source: PreviewInput,
    fiche_tokens: Mapping[str, int],
) -> List[PreviewItem]:
    """Une ligne par fiche envoyée, avec son rôle dans la scène et son mode."""
    enriched = source.enriched_selections
    npc = _key(source.dramatis.npc_speaker_id)
    pc = _key(source.dramatis.player_character_id)
    places = _scene_place_keys(enriched)

    items: List[PreviewItem] = []
    seen: set[tuple[str, str]] = set()

    def role_of(category: str, name_key: str) -> str:
        if category == "characters":
            if name_key == npc:
                return "PNJ"
            if name_key == pc:
                return "PJ"
        if category == "locations" and name_key in places:
            return "LIEU"
        return "LIÉE"

    for category in CATEGORIES_WITH_MODE:
        for mode in ("full", "excerpt"):
            for name in _names(enriched, f"{category}_{mode}"):
                name_key = _key(name)
                if (category, name_key) in seen:
                    continue
                seen.add((category, name_key))
                items.append(
                    PreviewItem(
                        name=name,
                        tokens=fiche_tokens.get(name_key, 0),
                        role=role_of(category, name_key),
                        category=category,
                        mode=mode,
                    )
                )
    for category in CATEGORIES_WITHOUT_MODE:
        for name in _names(enriched, category):
            items.append(
                PreviewItem(
                    name=name,
                    tokens=fiche_tokens.get(_key(name), 0),
                    role="LIÉE",
                    category=category,
                )
            )
    order = {"PNJ": 0, "PJ": 1, "LIEU": 2, "LIÉE": 3}
    items.sort(key=lambda item: order.get(item.role or "", 9))
    if source.scene_search is None:
        return items
    for item in items:
        # Sous une recherche, une fiche imposée part en extrait complété, PNJ compris, ou en COMPLET.
        category = item.category or ""
        item.fiche_id = source.scene_search.scene_ids.get(category, {}).get(item.name)
        if item.mode is not None:
            item.mode = source.scene_search.element_modes.get(category, {}).get(item.name, item.mode)
    return items + [
        PreviewItem(
            name=fiche.name,
            tokens=fiche_tokens.get(_key(fiche.name), 0),
            role="LIÉE",
            category=fiche.category,
            mode=fiche.mode,
            chosen=True,
            fiche_id=fiche.id,
        )
        for fiche in source.scene_search.chosen
    ]


def _path_items(
    steps: Iterable[DialoguePathStep],
    section_tokens: int,
    model_id: str,
    player_label: str,
) -> List[PreviewItem]:
    """Étapes du chemin, puis le reste de la scène cité en référence."""
    items: List[PreviewItem] = []
    for step in steps:
        items.append(
            PreviewItem(
                name=step.speaker,
                tokens=_count(step.line, model_id),
                tag="RÉPLIQUE",
            )
        )
        if step.player_choice_after:
            items.append(
                PreviewItem(
                    name=player_label,
                    tokens=_count(step.player_choice_after, model_id),
                    tag=(
                        f"RÉPONSE · {step.test_outcome_after.upper()}"
                        if step.test_outcome_after
                        else "RÉPONSE"
                    ),
                )
            )
    rest = section_tokens - sum(item.tokens for item in items)
    if rest > 0:
        items.append(PreviewItem(name="Reste de la scène", tokens=rest, tag="RÉFÉRENCE"))
    return items


def split_prompt_sections(source: PreviewInput) -> List[PreviewSection]:
    """Découpe le prompt en sections du board ; Σ tokens = ``source.total_tokens``.

    Args:
        source: Prompt rendu, total et ce qui a servi à le construire.

    Returns:
        Fiche de scène, fiches liées, chemin parcouru, profil d'auteur, instructions
        techniques (system prompt, contrat, catalogues, guides et reste).
    """
    model_id = source.model_id
    root = _parse_prompt(source.raw_prompt)
    contract = root.find("contract") if root is not None else None
    context = root.find("context") if root is not None else None
    scene_instructions = root.find("scene_instructions") if root is not None else None

    instructions_tokens = _count(source.user_instructions or "", model_id)
    tone_tokens = _element_tokens(
        contract.find("narrative_tone") if contract is not None else None, model_id
    )
    scene_tokens = instructions_tokens + tone_tokens
    author_tokens = _element_tokens(
        contract.find("author_directives") if contract is not None else None, model_id
    )
    added_rules_tokens = max(0, _count(source.composed_instructions, model_id) - instructions_tokens)
    path_tokens = max(
        0, _element_tokens(scene_instructions, model_id) - instructions_tokens - added_rules_tokens
    )
    context_tokens = _element_tokens(context, model_id)

    fiche_tokens = _rendered_fiche_tokens(
        context, context_tokens, source.structured_context, model_id
    )
    linked = _linked_items(source, fiche_tokens)

    counted = scene_tokens + context_tokens + path_tokens + author_tokens
    if counted > source.total_tokens:
        # Les sections comptées à part ne peuvent dépasser le tout (frontières de tokens).
        ratio = source.total_tokens / counted if counted else 0
        scene_tokens = round(scene_tokens * ratio)
        context_tokens = round(context_tokens * ratio)
        path_tokens = round(path_tokens * ratio)
        author_tokens = round(author_tokens * ratio)
    technical_tokens = (
        source.total_tokens - scene_tokens - context_tokens - path_tokens - author_tokens
    )
    if technical_tokens < 0:
        context_tokens = max(0, context_tokens + technical_tokens)
        technical_tokens = 0

    return [
        PreviewSection(SECTION_SCENE, "FICHE DE SCÈNE", scene_tokens),
        PreviewSection(SECTION_LINKED, "FICHES LIÉES", context_tokens, linked),
        PreviewSection(
            SECTION_PATH,
            "CHEMIN PARCOURU",
            path_tokens,
            _path_items(
                source.path_steps,
                path_tokens,
                model_id,
                source.dramatis.player_character_id,
            ),
        ),
        PreviewSection(SECTION_AUTHOR, "PROFIL D'AUTEUR", author_tokens),
        PreviewSection(SECTION_TECHNICAL, "INSTRUCTIONS TECHNIQUES", technical_tokens),
    ]
