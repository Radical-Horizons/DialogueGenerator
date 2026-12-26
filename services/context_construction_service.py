"""Service de construction du contexte GDD pour les prompts."""
import logging
from typing import Any, Dict, Iterator, List, Mapping, Optional, Tuple, TypeVar, TYPE_CHECKING
from dataclasses import dataclass
from datetime import datetime

from services.context_field_manager import has_section_filters, list_field_paths
from services.gdd_relation_resolver import looks_like_notion_uuid

if TYPE_CHECKING:
    from models.context_selection import SectionFilters
    from services.element_resolver import ElementResolver
    from services.context_field_manager import ContextFieldManager
    from services.context_organizer import ContextOrganizer
    from models.prompt_structure import ContextCategory, ContextItem, PromptStructure

logger = logging.getLogger(__name__)

_Setting = TypeVar("_Setting")

SectionFiltersByElement = Mapping[str, Mapping[str, Optional["SectionFilters"]]]
"""Catégorie → nom de fiche (ou id de page) → champs gardés ou retirés, comme ``element_modes``."""


def _setting_for_element(
    settings: Optional[Mapping[str, Mapping[str, _Setting]]],
    category_key: str,
    name: str,
    canonical_name: str,
) -> Optional[_Setting]:
    """Réglage d'une fiche, cherché par le nom demandé puis par son nom canonique."""
    by_name = (settings or {}).get(category_key) or {}
    return by_name[name] if name in by_name else by_name.get(canonical_name)


def _canonical_name(element_data: Mapping[str, Any], requested: str) -> str:
    """Nom affiché d'une fiche ; une fiche demandée par id ne s'affiche jamais sous cet id."""
    if element_data.get("Nom"):
        return str(element_data["Nom"])
    if looks_like_notion_uuid(requested):
        return str(element_data.get("Titre") or element_data.get("ID") or requested)
    return requested


@dataclass(frozen=True)
class _RenderSettings:
    """Ce que la demande impose à toutes ses fiches."""

    field_configs: Optional[Dict[str, List[str]]]
    organization_mode: str
    include_dialogue_type: bool
    element_modes: Optional[Dict[str, Dict[str, str]]]
    section_filters: Optional[SectionFiltersByElement]
    organizer: 'ContextOrganizer'


class ContextConstructionService:
    """Service de construction du contexte GDD pour les prompts.
    
    Responsabilité unique : construction du contexte à partir des éléments sélectionnés.
    Respecte le principe SRP : uniquement construction de contexte.
    """
    
    _logged_missing_elements: set[str] = set()
    
    def __init__(
        self,
        element_resolver: Optional['ElementResolver'] = None,
        context_field_manager: Optional['ContextFieldManager'] = None,
        relation_index: Optional[Dict[str, str]] = None,
    ):
        """Initialise le service de construction de contexte.
        
        Args:
            element_resolver: Resolver d'éléments pour résolution par nom.
            context_field_manager: Manager de champs pour configuration.
            relation_index: Index cross-catégorie UUID → Nom pour résoudre les UUIDs dans
                les champs ``values.*`` lors de la construction du contexte LLM.
        """
        self._element_resolver = element_resolver
        self._context_field_manager = context_field_manager
        self._context_builder: Optional[Any] = None
        self._relation_index: Optional[Dict[str, str]] = relation_index
    
    def _get_field_manager(self) -> 'ContextFieldManager':
        """Retourne le ContextFieldManager, en levant une erreur si non initialisé.
        
        Returns:
            ContextFieldManager instance.
            
        Raises:
            RuntimeError: Si le manager n'est pas initialisé.
        """
        if self._context_field_manager is None:
            raise RuntimeError(
                "ContextFieldManager n'est pas initialisé. "
                "Appelez load_gdd_files() avant d'utiliser les méthodes de construction de contexte."
            )
        return self._context_field_manager
    
    def _with_scene_protagonists_as_characters(
        self,
        selected_elements: Dict[str, Any],
        element_modes: Optional[Dict[str, Dict[str, str]]],
    ) -> tuple[Dict[str, Any], Optional[Dict[str, Dict[str, str]]]]:
        """Ajoute les protagonistes de scène à la sélection personnages effective."""
        scene_protagonists = selected_elements.get("_scene_protagonists")
        if not isinstance(scene_protagonists, dict):
            return selected_elements, element_modes

        out = dict(selected_elements)
        characters = list(out.get("characters") or [])
        modes = {k: dict(v) for k, v in (element_modes or {}).items()}
        character_modes = modes.setdefault("characters", {})

        for raw_name in scene_protagonists.values():
            if not isinstance(raw_name, str):
                continue
            name = raw_name.strip()
            if not name or name in characters:
                continue
            characters.append(name)
            character_modes.setdefault(name, "full")

        if characters:
            out["characters"] = characters
        return out, modes if modes else element_modes
    
    def _build_context_item(
        self,
        element_data: Dict[str, Any],
        element_type: str,
        element_label: str,
        idx: int,
        name: str,
        filtered_fields: Optional[List[str]],
        field_labels_map: Dict[str, str],
        organization_mode: str,
        element_mode: str,
        organizer: 'ContextOrganizer',
    ) -> Optional[Any]:
        """Construit le ``ContextItem`` d'une fiche.
        
        Args:
            element_data: Données de l'élément.
            element_type: Type d'élément.
            element_label: Label de l'élément (PNJ, LIEU, etc.).
            idx: Index de l'élément dans la catégorie.
            name: Nom réel de l'élément.
            filtered_fields: Champs filtrés (None pour extraire tous les champs).
            field_labels_map: Map des labels.
            organization_mode: Mode d'organisation.
            element_mode: Mode de l'élément.
            organizer: Instance de ContextOrganizer.
            
        Returns:
            ContextItem ou None si contenu vide.
        """
        # Si filtered_fields est None, extraire tous les champs disponibles depuis element_data
        fields_to_use = filtered_fields
        if not fields_to_use and element_data:
            fields_to_use = list_field_paths(element_data)
            if logger.isEnabledFor(logging.DEBUG):
                logger.debug(f"Champs extraits automatiquement pour {element_type} '{name}': {len(fields_to_use)} champs")
        
        # Toujours créer des sections structurées via organize_context_json
        # (plus de fallback INFORMATIONS)
        context_item = organizer.organize_context_json(
            element_data=element_data,
            element_type=element_type,
            fields_to_include=fields_to_use or [],
            organization_mode=organization_mode,
            field_labels_map=field_labels_map,
            element_mode=element_mode
        )

        # En mode excerpt, appliquer la troncature par champ sur le contenu textuel
        # de chaque ItemSection (le path JSON n'a pas accès à truncation_map directement).
        if context_item and element_mode == "excerpt":
            field_manager = self._get_field_manager()
            trunc_map = field_manager.get_excerpt_truncation_map(element_type)
            if trunc_map:
                for item_section in context_item.sections:
                    if not item_section.content:
                        continue
                    # Troncature par section (pas par champ individuel ici — on applique
                    # le max par section en utilisant la somme des troncatures des champs voix
                    # qui y tombent). Simple heuristique : cap section à 1500 chars.
                    if len(item_section.content) > 1500:
                        cut = item_section.content[:1500]
                        last_nl = cut.rfind("\n")
                        item_section.content = (cut[:last_nl] if last_nl > 1200 else cut) + "\n... (extrait)"

        if context_item:
            # Définir l'ID et le nom affiché (nom canonique de la fiche GDD)
            context_item.id = f"{element_label}_{idx}"
            context_item.name = name
            # Ajouter le nom réel dans les métadonnées
            if context_item.metadata:
                context_item.metadata["real_name"] = name
                context_item.metadata["mode"] = element_mode
            else:
                context_item.metadata = {"real_name": name, "mode": element_mode}
            context_item.tokenCount = int(
                context_item.tokenCount
                or sum(section.tokenCount or 0 for section in context_item.sections)
            )
        
        return context_item
    
    def _build_categories(
        self, selected_elements: Dict[str, Any], settings: _RenderSettings
    ) -> List['ContextCategory']:
        """Rend les fiches choisies, catégorie par catégorie ; une catégorie sans fiche n'y est pas."""
        from models.prompt_structure import ContextCategory

        resolver = self._element_resolver
        if resolver is None:
            return []
        categories: List[ContextCategory] = []
        for category_key, names in resolver.prioritize_elements(selected_elements).items():
            if not isinstance(names, list):
                continue
            items: List[ContextItem] = []
            for name, canonical_name, record in self._chosen_records(resolver, category_key, names):
                item = self._render_item(
                    resolver, category_key, name, canonical_name, record, len(items) + 1, settings
                )
                if item is not None:
                    items.append(item)
            if items:
                categories.append(ContextCategory(
                    type=category_key,
                    title=category_key.replace('_', ' ').upper(),
                    items=items,
                    tokenCount=sum(item.tokenCount or 0 for item in items),
                ))
        return categories

    @classmethod
    def _chosen_records(
        cls, resolver: 'ElementResolver', category_key: str, names: List[str]
    ) -> Iterator[Tuple[str, str, Dict[str, Any]]]:
        """Fiches demandées, une fois chacune : nom demandé, nom affiché, données."""
        seen_names: set[str] = set()
        seen_page_ids: set[str] = set()
        for name in names:
            record = resolver.resolve_element_data(category_key, name)
            if not record:
                missing_key = f"{category_key}:{name}"
                if missing_key not in cls._logged_missing_elements:
                    cls._logged_missing_elements.add(missing_key)
                    logger.warning(
                        f"Aucune donnée trouvée pour l'élément '{name}' dans la catégorie '{category_key}'."
                    )
                continue
            canonical_name = _canonical_name(record, name)
            page_id = str(record.get("notion_page_id") or "")
            # Un homonyme demandé par son id est une autre fiche ; par nom, un nom ne sort qu'une fois.
            asked_by_id = bool(page_id) and looks_like_notion_uuid(name)
            if (page_id and page_id in seen_page_ids) or (not asked_by_id and canonical_name in seen_names):
                continue
            seen_page_ids.add(page_id)
            if not asked_by_id:
                seen_names.add(canonical_name)
            yield name, canonical_name, record

    def _render_item(
        self,
        resolver: 'ElementResolver',
        category_key: str,
        name: str,
        canonical_name: str,
        record: Dict[str, Any],
        rank: int,
        settings: _RenderSettings,
    ) -> Optional['ContextItem']:
        """Rend une fiche, depuis le cache précompilé s'il l'a ; ``None`` si elle n'a rien à dire."""
        element_type = resolver.get_element_type(category_key)
        element_label = resolver.get_element_label(category_key)
        element_mode = _setting_for_element(settings.element_modes, category_key, name, canonical_name) or "full"
        filters = _setting_for_element(settings.section_filters, category_key, name, canonical_name)
        record = self._get_field_manager().chosen_record(record, filters, self._relation_index)
        fields, field_labels_map = self.resolve_render_fields(
            element_type,
            record,
            element_mode,
            (settings.field_configs or {}).get(element_type),
            include_dialogue_type=settings.include_dialogue_type,
            section_filters=filters,
        )
        if fields is not None and not fields:
            return None

        # Les variantes précompilées sont sans filtre, et compilées avec le type de dialogue.
        precompiled = settings.include_dialogue_type and not has_section_filters(filters)
        if precompiled and self._context_builder is not None:
            cached = self._load_precompiled_item(
                category_key, canonical_name, record, element_mode, element_label, rank, settings
            )
            if cached is not None:
                return cached

        # « minimal » ne garde que les champs essentiels du type : il retirerait des sections
        # choisies une à une.
        chosen_sections = filters is not None and filters.include
        item = self._build_context_item(
            element_data=record,
            element_type=element_type,
            element_label=element_label,
            idx=rank,
            name=canonical_name,
            filtered_fields=fields,
            field_labels_map=field_labels_map,
            organization_mode=(
                "default"
                if settings.organization_mode == "minimal" and chosen_sections
                else settings.organization_mode
            ),
            element_mode=element_mode,
            organizer=settings.organizer,
        )
        if item is not None and precompiled and self._context_builder is not None:
            from services.gdd_context_precompile import persist_context_item_variant

            persist_context_item_variant(
                self._context_builder,
                category_key=category_key,
                record=record,
                organization_mode=settings.organization_mode,
                element_mode=element_mode,
                field_configs=settings.field_configs,
            )
        return item

    @staticmethod
    def _load_precompiled_item(
        category_key: str,
        canonical_name: str,
        record: Dict[str, Any],
        element_mode: str,
        element_label: str,
        rank: int,
        settings: _RenderSettings,
    ) -> Optional['ContextItem']:
        """Variante du cache disque ; illisible, elle se recompile comme une absente."""
        from services.gdd_context_precompile import try_load_cached_context_item

        try:
            return try_load_cached_context_item(
                category_key=category_key,
                canonical_name=canonical_name,
                element_data=record,
                organization_mode=settings.organization_mode,
                element_mode=element_mode,
                field_configs=settings.field_configs,
                element_label=element_label,
                idx=rank,
            )
        except (OSError, TypeError, ValueError) as cache_exc:
            logger.debug(
                "Cache précompile non utilisé pour %s/%s: %s", category_key, canonical_name, cache_exc
            )
            return None

    def resolve_render_fields(
        self,
        element_type: str,
        element_data: Dict[str, Any],
        element_mode: str,
        fields_to_include: Optional[List[str]],
        *,
        include_dialogue_type: bool = True,
        section_filters: Optional["SectionFilters"] = None,
    ) -> Tuple[Optional[List[str]], Dict[str, str]]:
        """Champs d'une fiche et leurs libellés, pour le rendu direct comme pour le cache précompilé.

        Un seul choix des champs : le cache qui refaisait le sien perdait le résumé d'un extrait.

        Returns:
            Champs à rendre (``None`` = fiche entière, liste vide = rien à rendre) et libellés.
        """
        field_manager = self._get_field_manager()
        fields: Optional[List[str]]
        if element_mode == "excerpt" or has_section_filters(section_filters):
            fields = field_manager.resolve_fields_for_element(
                element_type,
                element_data,
                element_mode,
                fields_to_include,
                include_dialogue_type=include_dialogue_type,
                section_filters=section_filters,
                relation_index=self._relation_index,
            )
        else:
            configured = field_manager.get_field_config_for_mode(element_type, element_mode, fields_to_include)
            fields = (
                field_manager.filter_fields_by_condition_flags(
                    element_type, configured, include_dialogue_type=include_dialogue_type
                )
                if configured
                else None
            )
        if not fields:
            return fields, {}
        return fields, field_manager.get_field_labels_map(element_type, fields)

    def build_context_json(
        self,
        selected_elements: dict[str, list[str]],
        scene_instruction: str,
        field_configs: Optional[Dict[str, List[str]]] = None,
        organization_mode: str = "default",
        max_tokens: int = 70000,
        include_dialogue_type: bool = True,
        element_modes: Optional[Dict[str, Dict[str, str]]] = None,
        section_filters: Optional[SectionFiltersByElement] = None,
    ) -> 'PromptStructure':
        """Construit un contexte structuré en JSON avec champs personnalisés.
        
        Args:
            selected_elements: Éléments sélectionnés par type.
            scene_instruction: Non lue ici, comme ``max_tokens`` : le budget se tient au prompt.
            field_configs: Configuration des champs par type d'élément.
            organization_mode: Mode d'organisation ("default", "narrative", "minimal").
            max_tokens: Voir ``scene_instruction``.
            include_dialogue_type: Inclure le type de dialogue.
            element_modes: Modes par élément (ex: {"characters": {"PNJ 1": "full"}}).
            section_filters: Champs gardés ou retirés par élément, dans la même forme ; une fiche
                absente suit les champs habituels de son mode.
            
        Returns:
            PromptStructure avec sections et catégories organisées.
        """
        from models.prompt_structure import PromptMetadata, PromptSection, PromptStructure
        from services.context_organizer import ContextOrganizer

        selected_elements, element_modes = self._with_scene_protagonists_as_characters(
            selected_elements, element_modes
        )
        categories = self._build_categories(
            selected_elements,
            _RenderSettings(
                field_configs=field_configs,
                organization_mode=organization_mode,
                include_dialogue_type=include_dialogue_type,
                element_modes=element_modes,
                section_filters=section_filters,
                organizer=ContextOrganizer(relation_index=self._relation_index),
            ),
        )

        sections = []
        if categories:
            sections.append(PromptSection(
                type="context",
                title="CONTEXTE GÉNÉRAL DE LA SCÈNE",
                content="",  # Le contenu sera généré par sérialisation
                tokenCount=sum(category.tokenCount or 0 for category in categories),
                categories=categories
            ))
        
        # Créer la structure complète puis réconcilier les tokenCount (1× tiktoken, somme = total)
        metadata = PromptMetadata(
            totalTokens=0,
            generatedAt=datetime.now().isoformat(),
            organizationMode=organization_mode
        )

        structure = PromptStructure(
            sections=sections,
            metadata=metadata
        )

        from services.context_token_reconciler import reconcile_prompt_structure_token_counts

        return reconcile_prompt_structure_token_counts(structure)
