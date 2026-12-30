"""Service pour organiser intelligemment les sections du contexte dans le prompt."""
import copy
import hashlib
import json
import logging
import re
import threading
from collections import OrderedDict, defaultdict
from typing import Any, Collection, List, Dict, Mapping, Optional

from models.prompt_structure import CHOSEN_PASSAGES, ContextItem, ItemSection
from services.context_budget_allocator import cut_text
from services.context_serializer.deduplicator import FieldDeduplicator
from services.gdd_sections_split import VIRTUAL_SECTION_PREFIX
from utils.text_folding import comparable_name

logger = logging.getLogger(__name__)

_ORGANIZE_JSON_CACHE: "OrderedDict[tuple, ContextItem]" = OrderedDict()
_ORGANIZE_JSON_CACHE_MAX = 128
_ORGANIZE_JSON_CACHE_LOCK = threading.Lock()


class ContextOrganizer:
    """Organise les champs du contexte en sections logiques pour le prompt.
    
    Voir docs/prompts/PROMPT_STRUCTURE.md pour le format du prompt.
    """
    
    # Ordre des sections pour le mode "narrative"
    NARRATIVE_SECTIONS = [
        "identity",
        "characterization",
        "voice",
        "background",
        "mechanics",
    ]
    
    # Labels des sections
    SECTION_LABELS = {
        "identity": "IDENTITÉ",
        "characterization": "CARACTÉRISATION",
        "voice": "VOIX ET STYLE",
        "background": "HISTOIRE ET RELATIONS",
        "mechanics": "MÉCANIQUES",
    }
    
    # Champs essentiels distincts (2 critères indépendants) :
    # - ESSENTIAL_CONTEXT_FIELDS : champs essentiels du CONTEXTE NARRATIF (après "Introduction")
    # - ESSENTIAL_METADATA_FIELDS : champs essentiels des MÉTADONNÉES (avant "Introduction")
    #
    # IMPORTANT: un champ peut être "métadonnée" et "essentiel", ou "contexte" et "essentiel".
    # Ces listes ne définissent PAS la frontière métadonnées/contexte (c'est `is_metadata`).
    ESSENTIAL_CONTEXT_FIELDS = {
        "character": [
            # Minimum utile pour écrire une scène/dialogue :
            "Introduction.Résumé de la fiche",        # ancien format export
            "sections.re_sume__de_la_fiche",           # shard Notion
            "Registre de langage du personnage",       # ancien format export
            "sections.registre_de_langage_du_personnage",  # shard Notion
            "sections.registre_de_langage",            # shard Notion (autre nom)
            "Expressions courantes",                   # ancien format export
            "sections.expressions_courantes",          # shard Notion
            "sections.voix_et_pre_sence",              # shard Notion (voix principale)
            "Caractérisation.Désir",
            "sections.de_sir__want",                   # shard Notion
            "Caractérisation.Faiblesse",
            "sections.faiblesses_et_mort",             # shard Notion
            "Background.Relations",
            "sections.relations_de_son_vivant",        # shard Notion
        ],
        "location": [
            "Introduction.Résumé de la fiche",
        ],
        "item": [
            "Introduction.Résumé de la fiche",
        ],
        "species": [
            "Introduction.Résumé de la fiche",
        ],
        "community": [
            "Introduction.Résumé de la fiche",
        ],
    }

    ESSENTIAL_METADATA_FIELDS = {
        "character": [
            "Nom",
            "Alias",
            "Occupation",
            "Espèce",
        ],
        "location": [
            "Nom",
        ],
        "item": [
            "Nom",
            "Type",
        ],
        "species": [
            "Nom",
            "Type",
        ],
        "community": [
            "Nom",
        ],
    }
    
    def __init__(self, relation_index: Optional[Mapping[str, str]] = None) -> None:
        """Initialise l'organisateur.

        Args:
            relation_index: Index cross-catégorie ``{uuid_normalisé: Nom}`` pour résoudre
                les champs ``values.*`` qui contiennent des UUID Notion bruts.
                Si ``None``, les UUID restent tels quels dans le prompt.
        """
        self._relation_index: Optional[Mapping[str, str]] = relation_index
        self.deduplicator = FieldDeduplicator()
    
    def _extract_field_value(self, data: Dict, path: str) -> Optional[Any]:
        """Extrait la valeur d'un champ, nettoyée du balisage Notion (None si plus rien d'utile)."""
        from services.context_value_cleaner import clean_context_value
        from services.gdd_sections_split import extract_gdd_field_value

        return clean_context_value(extract_gdd_field_value(data, path), self._relation_index)
    
    def _generate_label(
        self, 
        path: str, 
        field_labels_map: Optional[Dict[str, str]] = None,
        element_mode: Optional[str] = None
    ) -> str:
        """Génère un label lisible à partir d'un chemin.
        
        Args:
            path: Chemin du champ (ex: "Background.Histoire de l'Espèce")
            field_labels_map: Dictionnaire {field_path: label} depuis context_config.json (optionnel)
            element_mode: Mode de sélection ("full" ou "excerpt") pour adapter les labels (optionnel)
            
        Returns:
            Label formaté avec indication du mode si applicable.
        """
        # Si un label existe dans la config, l'utiliser
        if field_labels_map and path in field_labels_map:
            label = field_labels_map[path]
        else:
            # Sinon, générer le label depuis le chemin
            parts = path.split(".")
            last_part = parts[-1]
            
            # Remplacer les underscores et capitaliser
            label = last_part.replace("_", " ").replace("-", " ")
            label = " ".join(word.capitalize() for word in label.split())
        
        # Adapter le label selon le mode
        if element_mode == "full":
            # En mode full, remplacer "(extrait)" par "(complet)"
            if "(extrait)" in label:
                label = label.replace("(extrait)", "(complet)")
        elif element_mode == "excerpt":
            # En mode excerpt, s'assurer que "(extrait)" est présent
            if "(extrait)" not in label and "(complet)" not in label:
                label = f"{label} (extrait)"
        
        return label

    @staticmethod
    def _section_titles(element_data: Mapping[str, Any], paths: List[str]) -> Dict[str, str]:
        """Titres Notion des sections demandées, par chemin.

        Sans eux, le libellé vient du slug, qui a perdu ses accents : le modèle lisait
        « Re Sume De La Fiche ». Un titre porté par plusieurs sections est numéroté, sinon la
        plus courte disparaîtrait.
        """
        titles = element_data.get("section_titles")
        if not isinstance(titles, Mapping):
            return {}
        labels: Dict[str, str] = {}
        seen: Dict[str, int] = {}
        for path in paths:
            slug = path.removeprefix(VIRTUAL_SECTION_PREFIX).removeprefix("sections.")
            title = " ".join(re.sub(r"[*#`\\]", "", str(titles.get(slug) or "")).split()) if slug != path else ""
            if not any(char.isalnum() for char in title):
                continue
            rank = seen[comparable_name(title)] = seen.get(comparable_name(title), 0) + 1
            labels[path] = title if rank == 1 else f"{title} ({rank})"
        return labels

    @staticmethod
    def _assign_section_content(section_content: Dict[str, Any], label: str, value: Any) -> None:
        """Assigne une valeur sans écraser un contenu plus riche (collision de libellés)."""
        existing = section_content.get(label)
        if existing is not None and isinstance(existing, str) and isinstance(value, str):
            if len(value.strip()) <= len(existing.strip()):
                return
        section_content[label] = value
    
    def _categorize_field(self, path: str, element_type: str) -> Optional[str]:
        """Catégorise un champ selon son chemin."""
        path_lower = path.lower()
        
        # Vérifier les catégories spécifiques en premier (priorité)
        if any(kw in path_lower for kw in ["dialogue", "registre", "lexical", "expression", "voix", "langage"]):
            return "voice"
        
        if any(kw in path_lower for kw in ["désir", "faiblesse", "compulsion", "qualité", "défaut"]):
            return "characterization"
        
        if any(kw in path_lower for kw in ["background", "histoire", "contexte", "relation", "évènement", "centre"]):
            return "background"
        
        if any(kw in path_lower for kw in ["pouvoir", "héritage", "compétence", "stat", "attribut", "trait"]):
            return "mechanics"
        
        # Catégories basées sur les mots-clés génériques (en dernier)
        if any(kw in path_lower for kw in ["nom", "alias", "occupation", "type", "rôle", "catégorie"]):
            return "identity"
        
        return None
    
    def organize_context_json(
        self,
        element_data: Dict,
        element_type: str,
        fields_to_include: List[str],
        organization_mode: str = "default",
        field_labels_map: Optional[Dict[str, str]] = None,
        element_mode: Optional[str] = None,
        max_chars: Optional[Mapping[str, int]] = None,
        chosen_passages: Collection[str] = (),
    ) -> Optional['ContextItem']:
        """Organise les champs d'un élément selon le mode d'organisation et retourne une structure JSON.
        
        Args:
            element_data: Données complètes de l'élément
            element_type: Type d'élément ("character", "location", etc.)
            fields_to_include: Liste des chemins de champs à inclure
            organization_mode: Mode d'organisation ("default", "narrative", "minimal")
            field_labels_map: Dictionnaire {field_path: label} depuis context_config.json (optionnel)
            element_mode: Mode de sélection ("full" ou "excerpt") pour adapter les labels (optionnel)
            max_chars: Longueur maximale d'un champ, par chemin ; un champ plus long est coupé sur un mot.
            chosen_passages: Chemins des champs réduits à des passages choisis ; leurs libellés sont notés
                sur la fiche, pour que le partage du budget ne les coupe pas.
            
        Returns:
            ContextItem structuré avec sections, ou None si les modèles ne sont pas disponibles.
        """
        if ContextItem is None or ItemSection is None:
            logger.warning("Modèles de structure JSON non disponibles, impossible de créer ContextItem")
            return None
        
        # Dédupliquer les champs AVANT l'organisation
        if fields_to_include:
            deduplicated_fields = self.deduplicator.deduplicate_fields(fields_to_include, element_data)
            if len(deduplicated_fields) < len(fields_to_include) and logger.isEnabledFor(logging.DEBUG):
                logger.debug(
                    f"[{element_type}] Déduplication: {len(fields_to_include)} -> {len(deduplicated_fields)} champs"
                )
            fields_to_include = deduplicated_fields
        
        # Valider les champs
        values: Dict[str, Any] = {}
        for field_path in fields_to_include:
            value = self._extract_field_value(element_data, field_path)
            if value is None:
                continue
            limit = (max_chars or {}).get(field_path)
            values[field_path] = cut_text(value, limit, len) if limit and isinstance(value, str) else value
        validated_fields = list(values)
        
        if not validated_fields:
            return None

        known_labels = {**self._section_titles(element_data, validated_fields), **(field_labels_map or {})}
        labels = {path: self._generate_label(path, known_labels, element_mode) for path in validated_fields}

        chosen_labels = [labels[path] for path in validated_fields if path in chosen_passages]

        # Contenu et libellés entrent dans la clé : ce cache survit au rechargement du GDD.
        content = json.dumps([list(values.values()), list(labels.values()), chosen_labels], ensure_ascii=False, sort_keys=True, default=str)
        cache_key = (
            element_type,
            str(element_data.get("Nom", "")),
            str(element_data.get("notion_page_id") or ""),
            organization_mode,
            element_mode or "full",
            tuple(validated_fields),
            hashlib.sha256(content.encode("utf-8")).hexdigest(),
        )
        with _ORGANIZE_JSON_CACHE_LOCK:
            cached_item = _ORGANIZE_JSON_CACHE.get(cache_key)
            if cached_item is not None:
                _ORGANIZE_JSON_CACHE.move_to_end(cache_key)
        if cached_item is not None:
            return copy.deepcopy(cached_item)
        
        # Organiser selon le mode
        if organization_mode == "narrative":
            sections = self._organize_narrative_json(element_type, values, labels)
        elif organization_mode == "minimal":
            sections = self._organize_minimal_json(element_type, values, labels)
        else:  # default
            sections = self._organize_default_json(values, labels)
        
        # Calculer le token count total
        total_token_count = sum(section.tokenCount or 0 for section in sections)
        
        # Nom de l’élément et passages choisis
        metadata: Dict[str, Any] = {"element_name": element_data.get("Nom", "Unknown")}
        if chosen_labels:
            metadata[CHOSEN_PASSAGES] = chosen_labels
        
        result = ContextItem(
            id="",  # Sera défini par le caller
            name="",  # Sera défini par le caller
            sections=sections,
            tokenCount=total_token_count,
            metadata=metadata,
        )
        kept = copy.deepcopy(result)
        with _ORGANIZE_JSON_CACHE_LOCK:
            _ORGANIZE_JSON_CACHE[cache_key] = kept
            if len(_ORGANIZE_JSON_CACHE) > _ORGANIZE_JSON_CACHE_MAX:
                _ORGANIZE_JSON_CACHE.popitem(last=False)
        return result
    
    def _organized_section(
        self, title: str, fields: List[str], values: Mapping[str, Any], labels: Mapping[str, str]
    ) -> 'ItemSection':
        """Rubrique d'une fiche : ``raw_content`` ``{libellé: valeur}``, ``content`` laissé vide."""
        section_content: Dict[str, Any] = {}
        for path in fields:
            self._assign_section_content(section_content, labels[path], values[path])
        return ItemSection(
            title=title,
            content="",
            raw_content=section_content,
            tokenCount=self._estimate_tokens(str(section_content)),
        )

    def _organize_default_json(
        self, values: Mapping[str, Any], labels: Mapping[str, str], fields: Optional[List[str]] = None
    ) -> List['ItemSection']:
        """Organisation par défaut : ordre linéaire des champs en JSON.
        
        Retourne directement le contenu sans wrapper "INFORMATIONS" pour éviter un niveau inutile.
        Le titre vide dit que le contenu s'affiche directement dans l'item parent.
        """
        return [self._organized_section("", list(values) if fields is None else fields, values, labels)]
    
    def _organize_narrative_json(
        self, element_type: str, values: Mapping[str, Any], labels: Mapping[str, str]
    ) -> List['ItemSection']:
        """Organisation narrative : groupement par sections logiques en JSON."""
        fields_by_category = defaultdict(list)
        for field_path in values:
            fields_by_category[self._categorize_field(field_path, element_type) or "other"].append(field_path)
        return [
            self._organized_section(
                self.SECTION_LABELS.get(key, "AUTRES INFORMATIONS"), fields_by_category[key], values, labels
            )
            for key in (*self.NARRATIVE_SECTIONS, "other")
            if key in fields_by_category
        ]
    
    def _organize_minimal_json(
        self, element_type: str, values: Mapping[str, Any], labels: Mapping[str, str]
    ) -> List['ItemSection']:
        """Organisation minimale : seulement les champs essentiels en JSON."""
        # Filtrer pour ne garder que les champs essentiels
        essential_fields = self.ESSENTIAL_CONTEXT_FIELDS.get(element_type, [])
        
        minimal_fields = [f for f in values if any(essential in f for essential in essential_fields)]
        
        return self._organize_default_json(values, labels, minimal_fields or list(values)[:5])
    
    def _estimate_tokens(self, text: str) -> int:
        """Estime le nombre de tokens dans un texte."""
        # Estimation simple : ~4 caractères par token
        # Pour une estimation plus précise, il faudrait utiliser tiktoken
        return len(text) // 4

