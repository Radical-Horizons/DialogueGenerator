"""Contexte GDD choisi par le modèle : sélection (payante), puis rendu (gratuit, sans modèle).

Les deux temps sont séparés : ``selected_elements`` porte l'id, le mode et les passages de chaque
fiche, et suffit à refaire le même contexte sans nouvelle recherche.
"""
from __future__ import annotations

import asyncio
from datetime import datetime
from typing import Any, Callable, Dict, List, Mapping, Optional

from api.schemas.context import (
    ContextSelectionResult,
    SectionFilters,
    SelectContextRequest,
    SelectContextResponse,
    SelectedElement,
    SelectedElements,
    SelectedSection,
)
from core.context.context_builder import ContextBuilder
from models.prompt_structure import (
    ContextCategory,
    ContextItem,
    ItemSection,
    PromptMetadata,
    PromptSection,
    PromptStructure,
)
from services.context_serializer.deduplicator import _is_admin_value_path
from services.context_token_reconciler import reconcile_prompt_structure_token_counts
from services.gdd_fiches_service import fold_search_text
from services.gdd_system_pages import FLAGS, SYSTEM_PAGE_SPECS, GddSystemPagesReader
from services.gdd_catalog import SYSTEM_TYPES, GddCatalog, GddEntry, UnknownFicheError
from services.gdd_passage_selector import GddPassageSelector, context_build_selection, section_title
from services.gdd_passages import keep_passages

_ORGANIZATION_MODE = "narrative"
"""Organisation des générations du graphe (``GraphPromptContextFactory``)."""

CONTEXT_TITLE = "CONTEXTE GÉNÉRAL DE LA SCÈNE"
_SUMMARY_MARKS = ("resume", "re_sume", "summary")


def index_gdd(context_builder: ContextBuilder, system_pages: GddSystemPagesReader) -> None:
    """Indexe le GDD s'il ne l'est pas encore (2 s environ, bloquant) ; sans effet si aucun GDD n'est chargé."""
    if context_builder._element_repository is not None:
        _gdd_catalog(context_builder, system_pages)


async def select_and_render_context(
    request: SelectContextRequest,
    selector: GddPassageSelector,
    context_builder: ContextBuilder,
    system_pages: GddSystemPagesReader,
    should_stop: Optional[Callable[[], bool]] = None,
) -> SelectContextResponse:
    """Choisit les fiches d'une consigne, puis construit le contexte avec elles.

    Args:
        request: Consigne et contraintes de l'auteur.
        selector: Sélecteur du modèle économique.
        context_builder: Constructeur de contexte, GDD chargé.
        system_pages: Lecteur des pages système, le même que celui du sélecteur.
        should_stop: Lu avant et après l'appel du modèle ; vrai = recherche abandonnée.

    Raises:
        ImposedAndExcludedError: Fiche à la fois imposée et exclue ; aucun appel LLM.
    """
    selection = await select_elements(request, selector, context_builder, system_pages, should_stop)
    structure = await asyncio.to_thread(
        render_selected_elements, selection.selected_elements, context_builder, system_pages
    )
    trace = selection.trace
    trace.context_tokens = structure.metadata.totalTokens
    trace.over_target_tokens = max(0, trace.context_tokens - trace.max_tokens_target)
    return SelectContextResponse(
        selected_elements=selection.selected_elements, trace=trace, context=structure.model_dump()
    )


async def select_elements(
    request: SelectContextRequest,
    selector: GddPassageSelector,
    context_builder: ContextBuilder,
    system_pages: GddSystemPagesReader,
    should_stop: Optional[Callable[[], bool]] = None,
) -> ContextSelectionResult:
    """Fait la recherche facturée et fixe les sections définitives des extraits.

    Args:
        request: Consigne et contraintes de l'auteur.
        selector: Sélecteur du modèle économique.
        context_builder: Constructeur de contexte, dont les règles donnent les champs d'un extrait.
        system_pages: Lecteur des pages système.
        should_stop: Lu avant et après l'appel du modèle ; vrai = recherche abandonnée.
    """
    def usual_fields(entry_type: str, key: str, element: SelectedElement) -> Optional[List[str]]:
        """Extrait habituel d'une fiche imposée, que le modèle n'a pas à relire."""
        try:
            return usual_excerpt_fields(entry_type, key, element, context_builder, system_pages)
        except UnknownFicheError:
            return None

    selection = await selector.select(request, usual_fields, should_stop)
    await asyncio.to_thread(_settle_excerpts, selection.selected_elements, context_builder, system_pages)
    return selection


def render_selected_elements(
    selected_elements: SelectedElements,
    context_builder: ContextBuilder,
    system_pages: GddSystemPagesReader,
) -> PromptStructure:
    """Construit le contexte d'une sélection, sans appel LLM (bloquant).

    Le « dialogue précédent » que garde le ``ContextBuilder`` partagé vient d'une autre génération :
    il est retiré. Les pages système suivent les fiches narratives ; une fiche absente du GDD est
    omise. Les tokens sont comptés sur le résultat.

    Args:
        selected_elements: Fiches choisies, éventuellement relues d'une réponse JSON.
        context_builder: Constructeur de contexte, GDD chargé.
        system_pages: Lecteur des pages système.
    """
    structure = context_builder.build_context_json(
        scene_instruction="", organization_mode=_ORGANIZATION_MODE, **context_build_selection(selected_elements)
    )
    categories = [category for section in structure.sections for category in section.categories or []]
    categories += system_categories(selected_elements, context_builder, system_pages)
    sections = (
        [PromptSection(type="context", title=CONTEXT_TITLE, content="", categories=categories)] if categories else []
    )
    return reconcile_prompt_structure_token_counts(
        PromptStructure(
            sections=sections,
            metadata=PromptMetadata(
                totalTokens=0, generatedAt=datetime.now().isoformat(), organizationMode=_ORGANIZATION_MODE
            ),
        )
    )


# --- Extraits ---


def _settle_excerpts(
    selected_elements: SelectedElements, context_builder: ContextBuilder, system_pages: GddSystemPagesReader
) -> None:
    """Écrit les sections de chaque extrait : champs habituels, plus les ajouts sur une fiche imposée.

    Un extrait laissé sans sections passerait par le cache précompilé, dont la version relue n'a pas
    toujours les mêmes champs que la première : le même contexte ne se referait pas à l'identique.
    Les sections d'une fiche que le modèle a choisie lui-même restent telles quelles. Chaque fiche
    reçoit aussi son nom et ses sections nommées, celles hors de l'extrait habituel à part : une fois
    écrites dans ``include``, plus rien ne les distinguerait.
    """
    for entry_type, group in selected_elements.items():
        for key, element in group.items():
            added = _settle_excerpt(entry_type, key, element, context_builder, system_pages)
            element.sections = _named_sections(element, added, context_builder, system_pages)
            element.name = selected_page_name(element, context_builder, system_pages)


def _settle_excerpt(
    entry_type: str,
    key: str,
    element: SelectedElement,
    context_builder: ContextBuilder,
    system_pages: GddSystemPagesReader,
) -> List[str]:
    """Fixe les sections d'une fiche ; rend celles que le modèle a prises hors de l'extrait habituel."""
    filters = element.section_filters
    imposed = element.justification.reason == "hint_explicit"
    element.sections_chosen = filters is not None and not imposed
    if element.mode != "excerpt":
        return []
    try:
        usual = usual_excerpt_fields(entry_type, key, element, context_builder, system_pages)
    except UnknownFicheError:
        # Page retirée du GDD pendant la recherche : le rendu l'omettra.
        return []
    if filters is not None and not imposed:
        return [path for path in filters.include if usual is not None and path not in usual]
    if not usual:
        # ``None`` : l'extrait de cette fiche est déjà la fiche entière.
        element.section_filters = None
        return []
    asked = filters or SectionFilters()
    added = [path for path in asked.include if path not in asked.exclude and path not in usual]
    element.section_filters = SectionFilters(include=[*usual, *added], reason=asked.reason, passages=asked.passages)
    element.sections_chosen = bool(added)
    return added


def _named_sections(
    element: SelectedElement,
    added: List[str],
    context_builder: ContextBuilder,
    system_pages: GddSystemPagesReader,
) -> List[SelectedSection]:
    """Sections envoyées d'une fiche, titrées ; vide si elle part entière."""
    filters = element.section_filters
    if filters is None or not (filters.include or filters.exclude):
        return []
    try:
        entry = _gdd_catalog(context_builder, system_pages).resolve(element.id)
    except UnknownFicheError:
        return []
    paths = filters.include or [path for path in entry.fields if not _is_admin_value_path(path)]
    return [
        SelectedSection(path=path, title=section_title(entry, path), added=path in added)
        for path in dict.fromkeys(paths)
        if path != "Nom" and path in entry.fields and path not in filters.exclude
    ]


def usual_excerpt_fields(
    entry_type: str,
    key: str,
    element: SelectedElement,
    context_builder: ContextBuilder,
    system_pages: GddSystemPagesReader,
) -> Optional[List[str]]:
    """Champs de l'extrait habituel d'une fiche ou d'une page ; ``None`` si cet extrait est la fiche entière.

    Raises:
        UnknownFicheError: Page système absente du GDD.
    """
    if entry_type in SYSTEM_TYPES:
        return _usual_page_fields(_gdd_catalog(context_builder, system_pages).resolve(element.id))
    resolver = context_builder._element_resolver
    fields = context_builder._context_field_manager
    construction = context_builder._context_construction_service
    if resolver is None or fields is None or construction is None:
        raise RuntimeError("GDD non chargé : appelez load_gdd_files() d'abord.")
    record = resolver.resolve_element_data(entry_type, element.id) or resolver.resolve_element_data(entry_type, key)
    if record is None:
        return []
    return fields.resolve_fields_for_element(
        resolver.get_element_type(entry_type), record, "excerpt", relation_index=construction._relation_index
    )


def has_lost_sections(
    entry_type: str,
    key: str,
    element: SelectedElement,
    context_builder: ContextBuilder,
    system_pages: GddSystemPagesReader,
) -> bool:
    """Vrai si aucune des sections choisies d'une fiche n'a plus de texte ; faux si elle a quitté le GDD.

    Args:
        entry_type: Type de la fiche, page système comprise.
        key: Clé de la fiche dans la sélection.
        element: Fiche choisie.
        context_builder: Constructeur de contexte, GDD chargé.
        system_pages: Lecteur des pages système.
    """
    filters = element.section_filters
    if filters is None or entry_type == FLAGS:
        # Un flag part toujours entier.
        return False
    fields = context_builder._context_field_manager
    construction = context_builder._context_construction_service
    if fields is None or construction is None:
        raise RuntimeError("GDD non chargé : appelez load_gdd_files() d'abord.")
    if entry_type not in SYSTEM_TYPES:
        record = context_builder.element_resolver.resolve_element_data(entry_type, element.id)
        record = record or context_builder.element_resolver.resolve_element_data(entry_type, key)
        return record is not None and fields.has_lost_sections(record, filters, construction._relation_index)
    catalog = _gdd_catalog(context_builder, system_pages)
    try:
        entry = catalog.resolve(element.id)
    except UnknownFicheError:
        return False
    asked = [path for path in filters.include if path != "Nom"]
    relation_index = construction._relation_index or {}
    return bool(asked) and not any(
        path in entry.fields
        and not _is_admin_value_path(path)
        and _chosen_text(catalog, entry, path, relation_index, filters)
        for path in asked
    )


# --- Pages système ---


def _gdd_catalog(context_builder: ContextBuilder, system_pages: GddSystemPagesReader) -> GddCatalog:
    """Accès aux fiches par le corpus déjà indexé pour la sélection."""
    if context_builder._element_repository is None:
        raise RuntimeError("GDD non chargé : appelez load_gdd_files() d'abord.")
    return GddCatalog(context_builder._element_repository, system_pages)


def selected_page_name(
    element: SelectedElement, context_builder: ContextBuilder, system_pages: GddSystemPagesReader
) -> Optional[str]:
    """Nom d'une fiche, d'un flag ou d'une page système choisis ; ``None`` si la page a quitté le GDD."""
    try:
        return _gdd_catalog(context_builder, system_pages).resolve(element.id).name
    except UnknownFicheError:
        return None


def system_categories(
    selected_elements: SelectedElements, context_builder: ContextBuilder, system_pages: GddSystemPagesReader
) -> List[ContextCategory]:
    """Catégories des flags et pages système choisis, dans l'ordre de ``SYSTEM_PAGE_SPECS``."""
    chosen = [(spec.key, selected_elements[spec.key]) for spec in SYSTEM_PAGE_SPECS if selected_elements.get(spec.key)]
    if not chosen:
        return []
    catalog = _gdd_catalog(context_builder, system_pages)
    construction = context_builder._context_construction_service
    relation_index = (construction._relation_index if construction else None) or {}
    categories: List[ContextCategory] = []
    for entry_type, group in chosen:
        items: List[ContextItem] = []
        for element in group.values():
            try:
                entry = catalog.resolve(element.id)
            except UnknownFicheError:
                continue
            items.append(_system_item(catalog, entry, element, len(items) + 1, relation_index))
        if items:
            categories.append(
                ContextCategory(type=entry_type, title=entry_type.replace("_", " ").upper(), items=items)
            )
    return categories


def _system_item(
    catalog: GddCatalog,
    entry: GddEntry,
    element: SelectedElement,
    rank: int,
    relation_index: Mapping[str, str],
) -> ContextItem:
    """Fiche d'un flag ou d'une page : ses propriétés ensemble, puis une section par section Notion."""
    texts = {
        path: _chosen_text(catalog, entry, path, relation_index, element.section_filters)
        for path in _system_fields(entry, element)
    }
    properties: Dict[str, Any] = {
        path.removeprefix("values."): text
        for path, text in texts.items()
        if text and not path.startswith("sections.")
    }
    sections = [ItemSection(title="Propriétés", content="", raw_content=properties)]
    sections += [
        ItemSection(title=section_title(entry, path), content=text)
        for path, text in texts.items()
        if text and path.startswith("sections.")
    ]
    return ContextItem(
        id=f"{entry.type.upper()}_{rank}",
        name=entry.name,
        sections=sections,
        metadata={"element_name": entry.name, "real_name": entry.name, "mode": element.mode},
    )


def _chosen_text(
    catalog: GddCatalog,
    entry: GddEntry,
    path: str,
    relation_index: Mapping[str, str],
    filters: Optional[SectionFilters],
) -> str:
    """Texte d'un champ, réduit à ses passages choisis s'il en a."""
    text = _field_text(catalog, entry, path, relation_index)
    passages = filters.passages.get(path) if filters is not None else None
    return keep_passages(text, passages) if passages else text


def _field_text(catalog: GddCatalog, entry: GddEntry, path: str, relation_index: Mapping[str, str]) -> str:
    """Texte d'un champ ; une relation donne les noms connus du GDD entier, comme sur une fiche narrative."""
    targets = entry.relations.get(path)
    if targets is None:
        return entry.fields.get(path, "")
    names = [relation_index.get(target) or _entry_name(catalog, target) for target in targets]
    return ", ".join(dict.fromkeys(name for name in names if name))


def _entry_name(catalog: GddCatalog, entry_id: str) -> str:
    """Nom d'une fiche du corpus, vide si elle n'y est pas."""
    try:
        return catalog.resolve(entry_id).name
    except UnknownFicheError:
        return ""


def _system_fields(entry: GddEntry, element: SelectedElement) -> List[str]:
    """Champs à rendre : tout pour un flag ou une page entière, sinon les sections choisies ou le résumé.

    Les propriétés de suivi de production n'entrent jamais dans le contexte.
    """
    fields = [path for path in entry.fields if not _is_admin_value_path(path)]
    if entry.type == FLAGS:
        return fields
    filters = element.section_filters or SectionFilters()
    kept = [path for path in filters.include if path in entry.fields]
    if not kept:
        kept = list(entry.fields) if element.mode == "full" else _usual_page_fields(entry)
    return [
        path for path in fields if path == "Nom" or (path in kept and path not in filters.exclude)
    ]


def _usual_page_fields(entry: GddEntry) -> List[str]:
    """Extrait habituel d'une page : son nom et son résumé, à défaut sa première section."""
    sections = [path for path in entry.fields if path.startswith("sections.")]
    values = [path for path in entry.fields if path.startswith("values.")]
    summary = [path for path in sections if _is_summary(path)] or [path for path in values if _is_summary(path)]
    return ["Nom", *(summary or sections[:1])]


def _is_summary(path: str) -> bool:
    """Vrai si ce champ est un résumé, d'après son nom."""
    folded = fold_search_text(path)
    return any(mark in folded for mark in _SUMMARY_MARKS)
