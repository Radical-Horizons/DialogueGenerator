"""Service pour gérer la configuration et le filtrage des champs de contexte."""
import logging
from typing import Any, Dict, List, Mapping, Optional, Sequence, TYPE_CHECKING

from services.context_serializer.deduplicator import FieldDeduplicator
from services.context_value_cleaner import clean_context_value
from services.gdd_passages import keep_record_passages
from services.gdd_sections_split import extract_gdd_field_value

if TYPE_CHECKING:
    from models.context_selection import SectionFilters
    from core.context.context_builder import ContextBuilder

logger = logging.getLogger(__name__)

# Repli excerpt lorsque les chemins config n'ont pas de valeur sur la fiche (structure Notion shard).
_EXCERPT_FALLBACK_PATHS: Dict[str, tuple[str, ...]] = {
    "character": (
        "Introduction.Résumé de la fiche",
        "Nom",
    ),
    "location": (
        "Introduction.Résumé de la fiche",
        "Nom",
        "Description",
    ),
    "item": ("Introduction.Résumé de la fiche", "Nom"),
    "species": ("Introduction.Résumé de la fiche", "Nom"),
    "community": ("Introduction.Résumé de la fiche", "Nom"),
}

_NAME_FIELD = "Nom"
_VIRTUAL_SECTION_PREFIX = "sections._general."


def list_field_paths(data: Mapping[str, Any], prefix: str = "") -> List[str]:
    """Chemins de tous les champs d'une fiche, dans son ordre.

    Seules les valeurs terminales ont un chemin, pas les dictionnaires intermédiaires : sinon
    « Background » et « Background.Contexte » rendraient deux fois le même texte. Champs
    techniques, métadonnées de l'interface et valeurs absentes sont omis.

    Args:
        data: Fiche, ou partie de fiche.
        prefix: Chemin de ``data`` dans la fiche.
    """
    paths: List[str] = []
    for key, value in data.items():
        if key.startswith("_") or value is None:
            continue
        if not prefix and key in ("section_titles", "notion_page_id"):
            continue
        path = f"{prefix}.{key}" if prefix else key
        if isinstance(value, dict):
            paths.extend(list_field_paths(value, path))
        elif isinstance(value, list) and any(isinstance(item, dict) for item in value):
            for item in value:
                if isinstance(item, dict):
                    paths.extend(list_field_paths(item, path))
        else:
            paths.append(path)
    return paths


def has_section_filters(section_filters: Optional["SectionFilters"]) -> bool:
    """Vrai si les filtres demandent quelque chose ; deux listes vides valent ``None``."""
    return section_filters is not None and bool(section_filters.include or section_filters.exclude)


def _is_covered(path: str, targets: Sequence[str]) -> bool:
    """Vrai si ``path`` est l'un des chemins visés, ou un champ sous l'un d'eux."""
    return any(path == target or path.startswith(f"{target}.") for target in targets)


class ContextFieldManager:
    """Gère la configuration et le filtrage des champs de contexte.
    
    Centralise la logique de gestion des champs :
    - Obtention des champs selon le mode (full/excerpt)
    - Filtrage selon les condition_flags
    - Récupération des labels depuis context_config.json
    - Validation des champs via ContextFieldValidator
    """
    
    def __init__(self, context_config: Dict[str, Any], context_builder: 'ContextBuilder'):
        """Initialise le gestionnaire de champs.
        
        Args:
            context_config: Configuration chargée depuis context_config.json.
            context_builder: Instance de ContextBuilder pour accéder au validateur.
        """
        self.context_config = context_config
        self.context_builder = context_builder
    
    def get_field_config_for_mode(
        self, 
        element_type: str, 
        mode: str, 
        custom_fields: Optional[List[str]] = None
    ) -> Optional[List[str]]:
        """Obtient la configuration de champs selon le mode (full/excerpt).
        
        Args:
            element_type: Type d'élément (character, location, etc.)
            mode: Mode de sélection ('full' ou 'excerpt')
            custom_fields: Champs personnalisés fournis (optionnel, depuis field_configs)
            
        Returns:
            Liste des chemins de champs à inclure, ou None pour utiliser la config par défaut.
        """
        if mode == "full":
            # Mode full (normal): suivre field_configs si fourni, sinon utiliser tous les champs
            return custom_fields
        
        # Mode excerpt: utiliser les champs explicitement marqués, puis les anciens labels,
        # puis un extrait minimal basé sur la priorité 1 si aucune config dédiée n'existe.
        config_for_type = self.context_config.get(element_type.lower(), {})
        excerpt_fields: List[str] = []
        priority_one_fields: List[str] = []
        
        # Parcourir toutes les priorités (1, 2, 3) pour trouver les champs d'extrait.
        for priority_level, fields in config_for_type.items():
            for field_config in fields:
                label = field_config.get("label", "")
                path = field_config.get("path", "")
                if priority_level == "1" and path:
                    priority_one_fields.append(path)
                
                if field_config.get("is_excerpt") is True and path:
                    excerpt_fields.append(path)
                    continue

                # Compatibilité avec l'ancienne convention de libellé.
                if "(extrait)" in label.lower() and path:
                    excerpt_fields.append(path)
        
        if excerpt_fields:
            return list(dict.fromkeys(excerpt_fields))
        if priority_one_fields:
            return list(dict.fromkeys(priority_one_fields))
        return custom_fields

    @staticmethod
    def _field_has_content(element_data: Dict[str, Any], field_path: str) -> bool:
        """True si le chemin produit une valeur non vide sur cette fiche."""
        value = extract_gdd_field_value(element_data, field_path)
        if value is None:
            return False
        if isinstance(value, str):
            return bool(value.strip())
        if isinstance(value, (list, dict)):
            return len(value) > 0
        return True

    @staticmethod
    def _discover_summary_section_paths(element_data: Dict[str, Any]) -> List[str]:
        """Repère les sections résumé (clés ``re_sume*``, ``resume*``) dans les fiches shard."""
        sections = element_data.get("sections")
        if not isinstance(sections, dict):
            return []
        paths: List[str] = []
        for key in sections:
            key_lower = str(key).lower()
            if "resume" in key_lower or "re_sume" in key_lower or "summary" in key_lower:
                paths.append(f"sections.{key}")
        return paths

    def _fields_with_content(
        self,
        element_data: Dict[str, Any],
        field_paths: List[str],
    ) -> List[str]:
        """Conserve uniquement les chemins qui ont une valeur sur ``element_data``."""
        return [path for path in field_paths if self._field_has_content(element_data, path)]

    def has_static_rules(self, element_type: str) -> bool:
        """Vrai si ce type a des champs d'extrait (configuration ou repli) ; faux pour un chapitre, une scène…"""
        key = element_type.lower()
        return bool(self.context_config.get(key)) or key in _EXCERPT_FALLBACK_PATHS

    def _fields_for_mode(
        self,
        element_type: str,
        element_data: Dict[str, Any],
        mode: str,
        custom_fields: Optional[List[str]],
        relation_index: Optional[Mapping[str, str]],
    ) -> Optional[List[str]]:
        """Champs que le mode donne à cette fiche, avant tout filtre ; ``None`` = la fiche entière."""
        if mode == "full":
            return self._fields_with_content(element_data, custom_fields) if custom_fields else None

        if not self.has_static_rules(element_type):
            summary = self._rendered_fields(
                element_data, self._discover_summary_section_paths(element_data), relation_index
            )
            return [_NAME_FIELD, *summary] if summary else None

        candidate_paths: List[str] = []
        configured = self.get_field_config_for_mode(element_type, "excerpt", custom_fields) or []
        candidate_paths.extend(configured)
        candidate_paths.extend(_EXCERPT_FALLBACK_PATHS.get(element_type.lower(), ()))
        candidate_paths.extend(self._discover_summary_section_paths(element_data))
        return self._fields_with_content(element_data, list(dict.fromkeys(candidate_paths)))

    def resolve_fields_for_element(
        self,
        element_type: str,
        element_data: Dict[str, Any],
        mode: str,
        custom_fields: Optional[List[str]] = None,
        include_dialogue_type: bool = True,
        section_filters: Optional["SectionFilters"] = None,
        relation_index: Optional[Mapping[str, str]] = None,
    ) -> Optional[List[str]]:
        """Résout les champs à inclure pour une fiche, avec repli excerpt si config vide.

        Args:
            element_type: Type d'élément (character, location, …).
            element_data: Données GDD de la fiche.
            mode: ``full`` ou ``excerpt``.
            custom_fields: Surcharge champs (mode full).
            include_dialogue_type: Inclure les champs conditionnés au type de dialogue.
            section_filters: Champs gardés ou retirés sur cette fiche. Un champ filtré se vérifie
                sur la fiche elle-même : la validation par type ne connaît que cinq types.
            relation_index: Index ``{uuid: Nom}`` du rendu ; une relation sans nom connu n'a pas de contenu.

        Returns:
            Liste de chemins prêts pour l'organizer, ou ``None`` pour la fiche entière : mode full
            sans choix de champs, ou extrait d'un type sans règles dont la fiche n'a pas de résumé.
        """
        mode_fields = self._fields_for_mode(element_type, element_data, mode, custom_fields, relation_index)
        if section_filters is not None and has_section_filters(section_filters):
            return self._resolve_filtered_fields(
                element_type,
                element_data,
                mode,
                mode_fields,
                section_filters,
                include_dialogue_type,
                relation_index,
            )
        if mode_fields is None or (mode == "full" and not mode_fields):
            return None
        if mode != "full" and not self.has_static_rules(element_type):
            return mode_fields
        if not mode_fields:
            logger.warning(
                "Mode excerpt sans contenu pour %s '%s' — aucun champ exploitable.",
                element_type,
                element_data.get("Nom", "?"),
            )
            return []
        return self.filter_fields_by_condition_flags(
            element_type, mode_fields, include_dialogue_type=include_dialogue_type
        )

    def has_lost_sections(
        self,
        element_data: Dict[str, Any],
        section_filters: Optional["SectionFilters"],
        relation_index: Optional[Mapping[str, str]] = None,
    ) -> bool:
        """Vrai si un filtre garde des sections ou des passages et qu'aucun n'a plus de contenu sur la fiche.

        Lu avant ``exclude`` : un filtre qui s'annule lui-même n'est pas périmé, il ne laisse que ``Nom``.

        Args:
            element_data: Données GDD de la fiche.
            section_filters: Champs gardés ou retirés ; ``None`` = aucun filtre.
            relation_index: Index ``{uuid: Nom}`` du rendu.
        """
        if section_filters is None or all(path == _NAME_FIELD for path in section_filters.include):
            return False
        element_data = keep_record_passages(element_data, section_filters, relation_index)
        asked = [path for path in self._expand_paths(element_data, section_filters.include) if path != _NAME_FIELD]
        return not self._rendered_fields(element_data, asked, relation_index)

    def chosen_record(
        self,
        element_data: Dict[str, Any],
        section_filters: Optional["SectionFilters"],
        relation_index: Optional[Mapping[str, str]] = None,
    ) -> Dict[str, Any]:
        """Fiche à rendre : réduite à ses passages choisis, ou entière s'il n'en reste aucun.

        Entière, le mode reprend la main : son extrait habituel ne doit pas manquer d'une section.

        Args:
            element_data: Données GDD de la fiche.
            section_filters: Sections et passages choisis ; ``None`` = aucun filtre.
            relation_index: Index ``{uuid: Nom}`` du rendu.
        """
        if section_filters is None or not section_filters.passages:
            return element_data
        if self.has_lost_sections(element_data, section_filters, relation_index):
            return element_data
        return keep_record_passages(element_data, section_filters, relation_index)

    def _resolve_filtered_fields(
        self,
        element_type: str,
        element_data: Dict[str, Any],
        mode: str,
        mode_fields: Optional[List[str]],
        section_filters: "SectionFilters",
        include_dialogue_type: bool,
        relation_index: Optional[Mapping[str, str]],
    ) -> Optional[List[str]]:
        """Applique les filtres d'une fiche à ses champs ; ``None`` si la fiche reste entière en ``full``."""
        whole = list_field_paths(element_data)
        exclude = [self._real_path(element_data, path) for path in section_filters.exclude]
        include = self._expand_paths(element_data, section_filters.include)
        if self.has_lost_sections(element_data, section_filters, relation_index):
            logger.warning(
                "Filtre de sections périmé pour %s '%s' : aucun contenu dans %s, champs du mode %s gardés.",
                element_type,
                element_data.get("Nom", "?"),
                section_filters.include,
                mode,
            )
            include = []
        fields = self.filter_fields_by_section_filters(
            element_type,
            whole if mode_fields is None else self._expand_paths(element_data, mode_fields),
            section_filters.model_copy(update={"include": include, "exclude": exclude}),
        )
        fields = self._apply_condition_flags(
            element_type, self._rendered_fields(element_data, fields, relation_index), include_dialogue_type
        )
        # Une fiche entière se rend sans libellés de configuration, et l'organizer garde ses rendus par
        # liste de champs : la même liste avec d'autres libellés ressortirait pour la fiche non filtrée.
        if mode == "full" and fields == self._rendered_fields(element_data, whole, relation_index):
            return None
        return fields

    def filter_fields_by_section_filters(
        self,
        element_type: str,
        fields_to_include: List[str],
        section_filters: Optional["SectionFilters"] = None,
    ) -> List[str]:
        """Combine les champs du mode et les filtres d'une fiche.

        ``include`` remplace les champs du mode, même hors de ``context_config.json`` ; ``exclude``
        l'emporte sur les deux ; ``Nom`` reste toujours. Sans filtre, les champs du mode sont rendus
        tels quels. Un chemin de groupe (``sections``) vaut pour tout ce qu'il contient.

        Args:
            element_type: Type d'élément (character, location, …).
            fields_to_include: Champs du mode.
            section_filters: Champs gardés ou retirés.
        """
        if section_filters is None or not has_section_filters(section_filters):
            return list(fields_to_include)
        kept = [
            path
            for path in dict.fromkeys(section_filters.include or fields_to_include)
            if path == _NAME_FIELD or not _is_covered(path, section_filters.exclude)
        ]
        logger.debug("[%s] Filtre de sections : %s champ(s) gardé(s)", element_type, len(kept))
        return kept if _NAME_FIELD in kept else [_NAME_FIELD, *kept]

    @staticmethod
    def _real_path(element_data: Dict[str, Any], path: str) -> str:
        """Chemin réel d'une section que le sélecteur de champs nomme ``sections._general.<slug>``."""
        slug = path.removeprefix(_VIRTUAL_SECTION_PREFIX)
        sections = element_data.get("sections")
        if slug != path and isinstance(sections, dict) and slug in sections and not sections.get("_general"):
            return f"sections.{slug}"
        return path

    def _expand_paths(self, element_data: Dict[str, Any], paths: Sequence[str]) -> List[str]:
        """Chemins réels, un groupe étant remplacé par les champs qu'il contient."""
        expanded: List[str] = []
        for raw in paths:
            path = self._real_path(element_data, raw)
            value = extract_gdd_field_value(element_data, path)
            expanded.extend(list_field_paths(value, path) if isinstance(value, dict) else [path])
        return list(dict.fromkeys(expanded))

    def _rendered_fields(
        self,
        element_data: Dict[str, Any],
        field_paths: List[str],
        relation_index: Optional[Mapping[str, str]],
    ) -> List[str]:
        """Champs qui laisseront un texte dans le contexte, selon les règles de l'organizer.

        Une propriété de production, une section réduite à une image ou une relation inconnue ont une
        valeur sur la fiche, mais rien à montrer.
        """
        return [
            path
            for path in FieldDeduplicator().deduplicate_fields(field_paths, element_data)
            if self._field_has_content(element_data, path)
            and clean_context_value(extract_gdd_field_value(element_data, path), relation_index) is not None
        ]
    
    def filter_fields_by_condition_flags(
        self,
        element_type: str,
        fields_to_include: List[str],
        include_dialogue_type: bool = True
    ) -> List[str]:
        """Filtre les champs selon leurs condition_flag et valide leur existence.
        
        Args:
            element_type: Type d'élément (character, location, etc.)
            fields_to_include: Liste des chemins de champs à inclure
            include_dialogue_type: Si False, exclut les champs avec condition_flag="include_dialogue_type"
            
        Returns:
            Liste filtrée des champs à inclure (uniquement les champs valides et qui respectent les condition_flags).
        """
        if not fields_to_include:
            return []
        
        # D'abord, valider que les champs existent réellement
        try:
            from services.context_field_validator import ContextFieldValidator
            validator = ContextFieldValidator(context_builder=self.context_builder)
            fields_to_include = validator.filter_valid_fields(element_type, fields_to_include)
        except Exception as e:
            logger.warning(f"Impossible de valider les champs pour '{element_type}': {e}")
            # Continuer avec les champs fournis si la validation échoue
        
        return self._apply_condition_flags(element_type, fields_to_include, include_dialogue_type)

    def _apply_condition_flags(
        self,
        element_type: str,
        fields_to_include: List[str],
        include_dialogue_type: bool,
    ) -> List[str]:
        """Retire les champs dont le ``condition_flag`` n'est pas rempli.

        Args:
            element_type: Type d'élément (character, location, …).
            fields_to_include: Chemins de champs, déjà vérifiés.
            include_dialogue_type: Si False, exclut les champs conditionnés à ``include_dialogue_type``.
        """
        filtered_fields = []
        config_for_type = self.context_config.get(element_type.lower(), {})
        
        # Créer un map des condition_flags pour chaque champ
        field_condition_flags = {}
        for priority_level, fields in config_for_type.items():
            for field_config in fields:
                path = field_config.get("path", "")
                condition_flag = field_config.get("condition_flag")
                if path and condition_flag:
                    field_condition_flags[path] = condition_flag
        
        # Filtrer les champs selon les condition_flags
        for field_path in fields_to_include:
            condition_flag = field_condition_flags.get(field_path)
            
            # Si le champ a un condition_flag "include_dialogue_type" et que include_dialogue_type est False, l'exclure
            if condition_flag == "include_dialogue_type" and not include_dialogue_type:
                continue
            
            filtered_fields.append(field_path)
        
        return filtered_fields
    
    def get_excerpt_truncation_map(self, element_type: str) -> Dict[str, int]:
        """Retourne un dictionnaire {field_path: truncate_chars} pour le mode excerpt.

        Utilise ``truncate_excerpt`` en priorité, sinon ``truncate`` si > 0.
        Les champs sans troncature (-1 ou absent) sont exclus du dict
        (la valeur entière sera conservée).

        Args:
            element_type: Type d'élément (character, location, …).

        Returns:
            Dictionnaire {field_path: caractères max} pour les champs avec troncature.
        """
        result: Dict[str, int] = {}
        config_for_type = self.context_config.get(element_type.lower(), {})
        for _priority, fields in config_for_type.items():
            for field_config in fields:
                path = field_config.get("path", "")
                if not path:
                    continue
                truncate_excerpt = field_config.get("truncate_excerpt")
                truncate = field_config.get("truncate", -1)
                effective = truncate_excerpt if isinstance(truncate_excerpt, int) and truncate_excerpt > 0 else (
                    truncate if isinstance(truncate, int) and truncate > 0 else -1
                )
                if effective > 0:
                    result[path] = effective
        return result

    def get_field_labels_map(
        self, 
        element_type: str, 
        fields_to_include: List[str]
    ) -> Dict[str, str]:
        """Récupère les labels depuis context_config.json pour les champs spécifiés.
        
        Args:
            element_type: Type d'élément (character, location, etc.)
            fields_to_include: Liste des chemins de champs à inclure
            
        Returns:
            Dictionnaire {field_path: label} pour les champs trouvés dans la config.
        """
        labels_map = {}
        config_for_type = self.context_config.get(element_type.lower(), {})
        
        # Parcourir toutes les priorités (1, 2, 3)
        for priority_level, fields in config_for_type.items():
            for field_config in fields:
                path = field_config.get("path", "")
                label = field_config.get("label", "")
                
                # Si ce champ est dans la liste à inclure et a un label, l'ajouter
                if path in fields_to_include and label:
                    labels_map[path] = label
        
        return labels_map
