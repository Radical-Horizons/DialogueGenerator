"""Fusion d'une recherche dans le GDD avec les fiches d'une scène (stories 15.4 et 15.5).

Un seul endroit construit le contexte d'une génération : :func:`build_scene_context`. Sans recherche
ni fiche gardée, il appelle le ``ContextBuilder`` exactement comme avant. Avec une recherche :

- une fiche imposée au lancement et toujours dans la scène part en extrait, plus les sections que le
  modèle y a ajoutées ; retirée de la scène, elle ne part plus ;
- une fiche choisie par le modèle part avec ses sections, sauf si l'auteur l'a ajoutée lui-même
  depuis : sa règle l'emporte ;
- une fiche que l'auteur veut en entier (``full_ids``) part sans filtre, la région du lieu comprise ;
- les flags et règles du jeu suivent les fiches ; ni figurant, ni dialogue d'une autre génération.

Des fiches gardées sans recherche (``searched`` faux) s'ajoutent à un contexte pour le reste inchangé.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Mapping, Optional, Set, Tuple

from api.schemas.context_selection import SectionFilters, SelectedElement, SelectedElements
from api.schemas.dialogue import ContextSelection
from core.context.context_builder import ContextBuilder
from models.prompt_structure import PromptMetadata, PromptSection, PromptStructure
from services.context_token_reconciler import reconcile_prompt_structure_token_counts
from services.element_resolver import ElementResolver
from services.gdd_notion_sync_utils import normalize_notion_id
from services.gdd_relation_resolver import looks_like_notion_uuid
from services.gdd_tools_provider import SYSTEM_TYPES
from services.scene_dramatis import normalize_character_name
from services.selected_context_service import (
    CONTEXT_TITLE,
    system_categories,
    selected_page_name,
    usual_excerpt_fields,
)

_IMPOSED = "hint_explicit"


@dataclass(frozen=True)
class ChosenFiche:
    """Fiche ajoutée au contexte par la recherche, sous son nom affiché."""

    category: str
    name: str
    mode: str
    id: str


@dataclass
class MergedSceneSelection:
    """Fiches d'une scène et de sa recherche, prêtes pour ``build_context_json``."""

    selected_elements: Dict[str, Any]
    element_modes: Dict[str, Dict[str, str]]
    section_filters: Dict[str, Dict[str, SectionFilters]]
    system_elements: SelectedElements = field(default_factory=dict)
    chosen: List[ChosenFiche] = field(default_factory=list)
    scene_ids: Dict[str, Dict[str, str]] = field(default_factory=dict)
    """Id de page de chaque fiche de la scène, par catégorie puis nom."""


def build_scene_context(
    context_builder: ContextBuilder,
    selection: ContextSelection,
    *,
    scene_instruction: str,
    organization_mode: str,
    max_tokens: int,
    previous_dialogue_preview: Optional[str] = None,
    field_configs: Optional[Dict[str, List[str]]] = None,
) -> PromptStructure:
    """Construit le contexte GDD d'une génération (bloquant : à appeler hors boucle event).

    Args:
        context_builder: Constructeur de contexte partagé, GDD chargé.
        selection: Sélection enrichie pour la scène (PJ, PNJ, lieu).
        scene_instruction: Consigne de la scène.
        organization_mode: Mode d'organisation des fiches.
        max_tokens: Plafond du contexte.
        previous_dialogue_preview: Dialogue précédent fourni par la requête.
        field_configs: Champs par type d'élément.
    """
    service_dict = selection.to_service_dict()
    common: Dict[str, Any] = {
        "previous_dialogue_preview": previous_dialogue_preview,
        "scene_instruction": scene_instruction,
        "field_configs": field_configs,
        "organization_mode": organization_mode,
        "max_tokens": max_tokens,
        "include_dialogue_type": True,
    }
    if selection.gdd_search is None:
        return context_builder.build_context_json_with_previous_dialogue(
            selected_elements=service_dict, element_modes=service_dict.get("_element_modes"), **common
        )
    merged = merge_scene_search(selection, context_builder)
    structure = context_builder.build_context_json_with_previous_dialogue(
        selected_elements=merged.selected_elements,
        element_modes=merged.element_modes,
        section_filters=merged.section_filters,
        **common,
    )
    keep_previous = bool(previous_dialogue_preview) or not selection.gdd_search.searched
    return _with_system_pages(structure, merged, context_builder, keep_previous=keep_previous)


def merge_scene_search(selection: ContextSelection, context_builder: ContextBuilder) -> MergedSceneSelection:
    """Applique les règles de fusion à une sélection enrichie.

    Args:
        selection: Sélection de la scène, avec ou sans recherche.
        context_builder: Constructeur de contexte, GDD chargé.
    """
    service_dict = selection.to_service_dict()
    modes = {category: dict(group) for category, group in (service_dict.pop("_element_modes", None) or {}).items()}
    merged = MergedSceneSelection(selected_elements=service_dict, element_modes=modes, section_filters={})
    search = selection.gdd_search
    if search is None:
        return merged
    whole = {_page_key(page_id) for page_id in search.full_ids}
    resolver = context_builder.element_resolver
    authored: Dict[str, Dict[str, str]] = {}
    for category in ElementResolver.CATEGORY_TO_ELEMENT_CATEGORY:
        for name in service_dict.get(category) or []:
            key = _fiche_key(resolver.resolve_element_data(category, name), name)
            authored.setdefault(category, {})[key] = name
            if looks_like_notion_uuid(key):
                merged.scene_ids.setdefault(category, {})[name] = key
    for category, group in search.selected_elements.items():
        if category in SYSTEM_TYPES:
            for key, element in group.items():
                page_name = selected_page_name(element, context_builder, context_builder.system_pages)
                if page_name is not None and element.justification.reason != _IMPOSED:
                    mode, filters = _sent_as(element, whole)
                    sent = element.model_copy(update={"mode": mode, "section_filters": filters})
                    merged.system_elements.setdefault(category, {})[key] = sent
                    merged.chosen.append(ChosenFiche(category, page_name, mode, element.id))
            continue
        if category not in ElementResolver.CATEGORY_TO_ELEMENT_CATEGORY:
            continue
        for key, element in group.items():
            wanted = element.id if looks_like_notion_uuid(element.id) else key
            record = resolver.resolve_element_data(category, wanted)
            if record is None:
                # Fiche retirée du GDD depuis la recherche.
                continue
            name = authored.get(category, {}).get(_fiche_key(record, key))
            imposed = element.justification.reason == _IMPOSED
            if name is None:
                if not imposed:
                    mode, filters = _sent_as(element, whole)
                    _send(merged, category, wanted, mode, filters)
                    merged.chosen.append(ChosenFiche(category, _display_name(record, key), mode, element.id))
            elif imposed:
                _send(merged, category, name, element.mode, element.section_filters)
            elif category == "locations" and name == search.added_region:
                if _page_key(element.id) in whole:
                    _send(merged, category, name, "full", None)
                else:
                    _send(merged, category, name, "excerpt", _region_filters(name, element, context_builder))
    if search.searched:
        # Sans recherche, une fiche de la scène garde le mode que l'auteur lui donne dans la fiche de scène.
        for category, names in authored.items():
            for key, name in names.items():
                if key in whole:
                    _send(merged, category, name, "full", None)
    return merged


def chosen_fiche_names(context_selections: Mapping[str, Any]) -> Dict[str, List[str]]:
    """Fiches narratives choisies par le modèle, nommées, d'une sélection telle que le front l'envoie.

    Sert aux contrôles qui lisent les noms sans construire de contexte. Un homonyme, désigné par son
    id seul, est omis ; les flags et règles aussi, qui ne se citent pas dans une réplique.
    """
    search = context_selections.get("gdd_search")
    elements = search.get("selected_elements") if isinstance(search, dict) else None
    names: Dict[str, List[str]] = {}
    for category, group in (elements if isinstance(elements, dict) else {}).items():
        if category in SYSTEM_TYPES or not isinstance(group, dict):
            continue
        for key, element in group.items():
            justification = element.get("justification") if isinstance(element, dict) else None
            reason = justification.get("reason") if isinstance(justification, dict) else None
            if reason != _IMPOSED and not looks_like_notion_uuid(key):
                names.setdefault(category, []).append(key)
    return names


def _send(
    merged: MergedSceneSelection, category: str, name: str, mode: str, filters: Optional[SectionFilters]
) -> None:
    """Range une fiche dans la sélection fusionnée, après celles de l'auteur."""
    names = list(merged.selected_elements.get(category) or [])
    if name not in names:
        names.append(name)
    merged.selected_elements[category] = names
    merged.element_modes.setdefault(category, {})[name] = mode
    if filters is not None:
        merged.section_filters.setdefault(category, {})[name] = filters
    else:
        merged.section_filters.get(category, {}).pop(name, None)


def _sent_as(element: SelectedElement, whole: Set[str]) -> Tuple[str, Optional[SectionFilters]]:
    """Mode et sections d'une fiche choisie : entière si l'auteur l'a mise en COMPLET."""
    return ("full", None) if _page_key(element.id) in whole else (element.mode, element.section_filters)


def _page_key(page_id: str) -> str:
    """Id de page comparable, avec ou sans tirets."""
    return normalize_notion_id(page_id) if looks_like_notion_uuid(page_id) else page_id


def _region_filters(
    name: str, element: SelectedElement, context_builder: ContextBuilder
) -> Optional[SectionFilters]:
    """Extrait habituel de la région du lieu, plus les sections que le modèle y a choisies."""
    filters = element.section_filters
    if filters is None:
        return None
    usual = usual_excerpt_fields("locations", name, element, context_builder)
    if not usual:
        return None
    added = [path for path in filters.include if path not in usual and path not in filters.exclude]
    return SectionFilters(include=[*usual, *added], reason=filters.reason)


def _with_system_pages(
    structure: PromptStructure,
    merged: MergedSceneSelection,
    context_builder: ContextBuilder,
    *,
    keep_previous: bool,
) -> PromptStructure:
    """Ajoute flags et règles après les fiches et retire le dialogue d'une autre génération.

    Le ``ContextBuilder`` est partagé : le dialogue précédent qu'il garde n'est celui de la requête
    que si elle vient de le poser.
    """
    fiches = [section for section in structure.sections if section.categories]
    previous = [section for section in structure.sections if not section.categories] if keep_previous else []
    pages = system_categories(merged.system_elements, context_builder, context_builder.system_pages)
    if pages:
        categories = [category for section in fiches for category in section.categories or []]
        fiches = [PromptSection(type="context", title=CONTEXT_TITLE, content="", categories=[*categories, *pages])]
    metadata: PromptMetadata = structure.metadata
    return reconcile_prompt_structure_token_counts(
        PromptStructure(sections=[*previous, *fiches], metadata=metadata)
    )


def _fiche_key(record: Optional[Mapping[str, Any]], name: str) -> str:
    """Identité d'une fiche : son id de page, sinon son nom comparable."""
    raw_id = str((record or {}).get("notion_page_id") or "")
    if looks_like_notion_uuid(raw_id):
        return normalize_notion_id(raw_id)
    return normalize_character_name(_display_name(record, name))


def _display_name(record: Optional[Mapping[str, Any]], fallback: str) -> str:
    """Nom affiché d'une fiche."""
    return str((record or {}).get("Nom") or (record or {}).get("Titre") or fallback)
