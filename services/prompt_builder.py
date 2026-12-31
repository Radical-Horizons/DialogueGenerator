"""Service de construction de la structure XML des prompts.

Ce module contient PromptBuilder qui est responsable de la construction
de la structure XML des prompts, séparant cette responsabilité de PromptEngine
qui orchestre la construction complète (structure + enrichissements + tokens).
"""
import logging
import re
from typing import Optional, TYPE_CHECKING, List, Dict, Any, Tuple
import xml.etree.ElementTree as ET

from utils.xml_utils import clean_xml_text
from services.dialogue_dramatic_progression import DIALOGUE_ORALITY_PROMPT_LINES
from services.prompt_reference_xml import build_narrative_guides_xml, build_vocabulary_xml
from services.context_budget_allocator import (
    BudgetAllocation,
    allocate_context_budget_with_cuts,
    cut_text,
    fair_shares,
    plain_label,
    section_lines,
)
from services.context_truncator import cap_context_text_to_budget, get_shared_truncator
from services.context_serializer.text_serializer import TextSerializer
from services.gdd_relation_resolver import resolve_scene_location_labels

# Réserve tokens pour l’enveloppe XML plate (<context><gdd_context>) quand le XML hiérarchique dépasse le budget.
_XML_CONTEXT_ENVELOPE_TOKEN_RESERVE = 96


def fit_context_to_budget(
    structured_context: Any,
    max_tokens: int,
    *,
    npc_speaker_id: Optional[str],
    player_character_id: Optional[str],
) -> BudgetAllocation:
    """Fait tenir le contexte dans le budget du prompt : PNJ qui parle, PJ et lieux d'abord.

    La cible est nette de l'enveloppe : la forme plate ne doit plus rien couper ensuite.
    """
    return allocate_context_budget_with_cuts(
        structured_context,
        max(1, max_tokens - _XML_CONTEXT_ENVELOPE_TOKEN_RESERVE),
        priority_names=(npc_speaker_id, player_character_id),
        count_tokens=get_shared_truncator().count_tokens,
    )


# Les fiches listent des « expressions courantes » ; sans cette ligne collée à la fiche, le
# modèle en place une par réplique (vécu sur Voknir le 2026-11-19 : la même maxime dans deux
# issues sur quatre d'un test, générées en parallèle sans se voir).
SPEAKER_VOICE_TICS_RULE = (
    "Expressions courantes, maximes et jurons de cette fiche : des tics rares, une au plus par "
    "scène et seulement quand le moment l'appelle. La plupart des répliques n'en ont aucune ; "
    "jamais une formule déjà présente dans le dialogue."
)

# Champs de voix d'une fiche, le plus utile à la réplique d'abord.
_VOICE_FIELDS = tuple(
    re.compile(pattern)
    for pattern in (
        r"^pronoms?\b",
        r"\b(registre|langage|style de dialogue|voix et style)\b",
        r"\bexemples? de dialogues?\b",
        r"\b(expressions? courantes?|champs? lexica(l|ux))\b",
        r"\b(voix|pre ?sence)\b",
    )
)
# Environ 1 000 tokens, hors du budget du contexte.
_VOICE_MAX_CHARS = 4000

if TYPE_CHECKING:
    from core.prompt.prompt_engine import PromptInput
    from core.context.context_builder import ContextBuilder
    from models.prompt_structure import ContextItem, PromptStructure
    from services.narrative_guides_service import NarrativeGuidesService
    from services.vocabulary_service import VocabularyService

logger = logging.getLogger(__name__)


class PromptBuilder:
    """Constructeur de la structure XML des prompts.
    
    Responsabilité unique : construction de la structure XML des sections du prompt.
    Ne gère pas le comptage de tokens ni le hash, qui sont gérés par PromptEngine.
    """
    
    def __init__(
        self,
        context_builder: Optional['ContextBuilder'] = None,
        vocab_service: Optional['VocabularyService'] = None,
        guides_service: Optional['NarrativeGuidesService'] = None,
    ):
        """Initialise le PromptBuilder.
        
        Args:
            context_builder: ContextBuilder pour la sérialisation du contexte structuré.
            vocab_service: Vocabulaire du monde ; sans lui, pas de section <vocabulary>.
            guides_service: Guides narratifs ; sans lui, pas de section <narrative_guides>.
        """
        self._context_builder = context_builder
        self._vocab_service = vocab_service
        self._guides_service = guides_service
    
    def build_structure(self, input: 'PromptInput') -> ET.Element:
        """Construit la structure XML complète du prompt.
        
        Args:
            input: Objet PromptInput contenant tous les paramètres.
            
        Returns:
            Élément XML racine <prompt> avec toutes les sections.
        """
        root = ET.Element("prompt")
        
        # Section 0 : Contrat global
        contract_elem = self._build_contract_section(input)
        if contract_elem is not None:
            root.append(contract_elem)
        
        # Section 1 : Instructions techniques
        technical_elem = self._build_technical_section(input)
        if technical_elem is not None:
            root.append(technical_elem)
        
        # Section 2A : Contexte GDD
        context_elem = self._build_context_section(input)
        if context_elem is not None:
            root.append(context_elem)
        
        # Section 2B : Guides narratifs
        guides_elem = self._build_narrative_guides_section(input)
        if guides_elem is not None:
            root.append(guides_elem)
        
        # Section 2C : Vocabulaire
        vocab_elem = self._build_vocabulary_section(input)
        if vocab_elem is not None:
            root.append(vocab_elem)
        
        # Section 3 : Instructions de scène
        scene_elem = self._build_scene_instructions_section(input)
        if scene_elem is not None:
            root.append(scene_elem)
        
        return root
    
    def _build_contract_section(self, input: 'PromptInput') -> Optional[ET.Element]:
        """Construit la section <contract> directement en XML.
        
        Args:
            input: Objet PromptInput contenant les paramètres.
            
        Returns:
            Élément XML <contract> ou None si la section est vide.
        """
        contract_elem = ET.Element("contract")
        has_content = False
        
        # DIRECTIVES D'AUTEUR (GLOBAL)
        if input.author_profile and input.author_profile.strip():
            author_elem = ET.SubElement(contract_elem, "author_directives")
            author_elem.text = clean_xml_text(input.author_profile)
            has_content = True

        if input.game_rules and input.game_rules.strip():
            rules_elem = ET.SubElement(contract_elem, "game_rules")
            rules_elem.text = clean_xml_text(input.game_rules)
            has_content = True
        
        # TON NARRATIF
        if input.narrative_tags and len(input.narrative_tags) > 0:
            tags_text = ", ".join([f"#{tag}" for tag in input.narrative_tags])
            if tags_text.strip():
                tone_elem = ET.SubElement(contract_elem, "narrative_tone")
                tone_elem.text = clean_xml_text(f"Ton : {tags_text}. Adapte le style, le rythme et l'intensité émotionnelle en fonction de ces tags.")
                has_content = True
        
        # RÈGLES DE PRIORITÉ (toujours présentes car essentielles)
        priority_text = (
            "En cas de conflit entre les instructions, l'ordre de priorité est :\n"
            "1. Instructions de scène (section scene_instructions) — prévalent sur tout\n"
            "2. Réglages de l'auteur (author_directives, game_rules, narrative_tone) — modulent le style global\n"
            "3. Format et règles de génération (output_format, generation_instructions) et system prompt\n"
            "4. Guides et vocabulaire (narrative_guides, vocabulary) — repères d'écriture, qui ne changent "
            "ni le format ni les réglages"
        )
        if priority_text.strip():
            priority_elem = ET.SubElement(contract_elem, "priority_rules")
            priority_elem.text = clean_xml_text(priority_text)
            has_content = True
        
        # FORMAT DE SORTIE / INTERDICTIONS (toujours présentes car essentielles)
        format_text = (
            "**IMPORTANT : Génère UN SEUL nœud de dialogue (un nœud = une réplique du PNJ + choix du joueur).**\n"
            "Ne génère PAS de séquence de nœuds dans un même appel : l'expansion d'arbre se fait par "
            "appels successifs (un nœud par requête). Le Structured Output garantit le format JSON, "
            "mais tu dois respecter cette logique métier."
        )
        if format_text.strip():
            format_elem = ET.SubElement(contract_elem, "output_format")
            format_elem.text = clean_xml_text(format_text)
            has_content = True
        
        # Ne retourner que si au moins un élément a du contenu
        return contract_elem if has_content else None
    
    @staticmethod
    def _speaker_sheet(structured_context: 'PromptStructure', npc_name: str) -> Optional['ContextItem']:
        """Fiche du PNJ parmi les personnages du contexte, nommée en clair ou numérotée."""
        from services.scene_dramatis import normalize_character_name

        key = normalize_character_name(npc_name)
        characters = (
            item
            for section in structured_context.sections
            for category in section.categories or []
            if category.type == "characters"
            for item in category.items
        )
        return next(
            (
                item
                for item in characters
                if key in map(normalize_character_name, (item.name, (item.metadata or {}).get("real_name") or ""))
            ),
            None,
        )

    @staticmethod
    def _voice_text(sheet: 'ContextItem') -> str:
        """Champs de voix d'une fiche, lus à leur nom, dans l'ordre de ``_VOICE_FIELDS``.

        Le nom, pas la rubrique : l'organisation narrative seule range la voix à part. Chaque champ a sa
        part du plafond : lus à la suite, la présence physique de Valkazer ne laissait plus rien à son
        registre ni à ses exemples de dialogue.
        """
        found: List[Tuple[int, str]] = []
        for section in sheet.sections:
            if section.content.strip() or not isinstance(section.raw_content, dict):
                lines = [(section.title, section.content or TextSerializer._raw_content_to_text(section.raw_content))]
            else:
                lines = section_lines(section)
            for label, text in lines:
                rank = next((i for i, field in enumerate(_VOICE_FIELDS) if field.search(plain_label(label))), None)
                if rank is not None and text.strip():
                    found.append((rank, text.strip()))
        texts = [text for _, text in sorted(found, key=lambda entry: entry[0])]
        shares = fair_shares([len(text) for text in texts], _VOICE_MAX_CHARS)
        return "\n\n".join(cut_text(text, share, len) for text, share in zip(texts, shares))

    def _build_speaker_voice_section(self, input: 'PromptInput') -> Optional[ET.Element]:
        """Extrait les champs voix du NPC speaker depuis structured_context et les injecte.

        Le bloc ``<speaker_voice>`` est inséré dans ``<technical>`` **avant** la
        zone soumise au budget de troncature, ce qui garantit sa présence même si
        la fiche du PNJ est tronquée par le budget contexte.

        Args:
            input: Objet PromptInput (npc_speaker_id + structured_context requis).

        Returns:
            Élément XML ``<speaker_voice>`` ou None si aucun contenu trouvé.
        """
        npc_name = (input.npc_speaker_id or "").strip()
        if not input.structured_context or not npc_name:
            return None
        sheet = self._speaker_sheet(input.structured_context, npc_name)
        voice = self._voice_text(sheet) if sheet else ""
        if not voice:
            return None

        voice_elem = ET.Element("speaker_voice")
        voice_elem.text = clean_xml_text(
            f"Voix du PNJ {npc_name} — à respecter dans toutes les répliques `line` :\n{voice}"
            f"\n\n{SPEAKER_VOICE_TICS_RULE}"
        )
        return voice_elem

    def _build_technical_section(self, input: 'PromptInput') -> Optional[ET.Element]:
        """Construit la section <technical> directement en XML.
        
        Args:
            input: Objet PromptInput contenant les paramètres.
            
        Returns:
            Élément XML <technical> ou None si la section est vide.
        """
        technical_elem = ET.Element("technical")
        has_content = False

        # SECTION VOIX DU SPEAKER — injectée avant la zone soumise au budget contexte
        speaker_voice_elem = self._build_speaker_voice_section(input)
        if speaker_voice_elem is not None:
            technical_elem.append(speaker_voice_elem)
            has_content = True
        
        # INSTRUCTIONS DE GÉNÉRATION
        gen_elem = ET.SubElement(technical_elem, "generation_instructions")
        gen_parts = [
            "Règles de contenu :",
            f"- Speaker (répliques `line`) : {input.npc_speaker_id} — interlocuteur de la scène",
            f"- Choix (`choices`) : voix du PJ {input.player_character_id}, qui parle en son propre nom et ne "
            "parle jamais de soi comme d'un tiers",
            f"- {input.player_character_id} ne doit jamais apparaître comme speaker ; ses répliques passent par "
            "les choices.",
            "- Tests d'attributs : Format 'Caractéristique+Compétence:DD' (ex. 'Intelligence+Rhétorique:8'). Utilisez exactement les identifiants listés ci-dessous (sans espace).",
        ]
        gen_parts.extend(DIALOGUE_ORALITY_PROMPT_LINES)
        
        # Instructions sur le nombre de choix
        if input.choices_mode == "capped" and input.max_choices is not None:
            if input.max_choices == 0:
                gen_parts.append("- Ce nœud ne doit PAS avoir de choix (choices). Si le nœud n'a ni line ni choices, il termine le dialogue.")
            else:
                gen_parts.append(f"- Nombre de choix : Entre 1 et {input.max_choices} selon ce qui est approprié pour la scène.")
        else:
            gen_parts.append("- Nombre de choix : L'IA décide librement entre 2 et 8 choix selon ce qui est approprié pour la scène. Le nœud DOIT avoir au moins 2 choix.")
        
        # INSTRUCTION POUR RÉACTIVITÉ AUX FLAGS (si des flags sont fournis)
        if input.in_game_flags and len(input.in_game_flags) > 0:
            gen_parts.append("- **IMPORTANT : Le PNJ doit réagir/mentionner explicitement au moins 1 flag in-game sélectionné dans son dialogue.**")
        
        gen_elem.text = clean_xml_text("\n".join(gen_parts))
        has_content = True

        if input.attributes_list:
            attrs_elem = ET.SubElement(technical_elem, "available_attributes")
            attrs_text = ", ".join(input.attributes_list)
            attrs_content = (
                f"Caractéristiques disponibles: {attrs_text}\n"
                "Utilisez exactement ces noms (sans espace) avant le « + » dans les tests."
            )
            attrs_elem.text = clean_xml_text(attrs_content)
            has_content = True
        
        # COMPÉTENCES DISPONIBLES
        if input.skills_list:
            skills_elem = ET.SubElement(technical_elem, "available_skills")
            # Liste entière (~900 tokens pour 197 compétences) : coupée à 80, elle s'arrêtait à
            # la lettre E et le LLM inventait les tests d'Orientation, d'Intimidation, etc.
            skills_text = ", ".join(input.skills_list)
            skills_content = (
                f"Compétences disponibles (identifiants sans espace): {skills_text}\n"
                "Utilisez exactement ces identifiants après le « + » (format: Caractéristique+Compétence:DD)."
            )
            skills_elem.text = clean_xml_text(skills_content)
            has_content = True
        
        # TRAITS DISPONIBLES
        if input.traits_list:
            traits_elem = ET.SubElement(technical_elem, "available_traits")
            traits_text = ", ".join(input.traits_list)
            traits_content = f"Traits disponibles: {traits_text}\nUtilise ces traits dans traitRequirements des choix (format: [{{'trait': 'NomTrait', 'minValue': 5}}]).\nLes traits peuvent être positifs (ex: 'Courageux') ou négatifs (ex: 'Lâche')."
            traits_elem.text = clean_xml_text(traits_content)
            has_content = True
        
        return technical_elem if has_content else None
    
    def _build_in_game_flags_element(self, flags: List[Dict[str, Any]]) -> Optional[ET.Element]:
        """Construit l'élément XML pour les flags in-game.
        
        Args:
            flags: Liste des flags sélectionnés avec leurs valeurs.
                   Format: [{"id": "PLAYER_KILLED_BOSS", "value": true, "category": "Event"}, ...]
                   
        Returns:
            Élément XML <in_game_flags> ou None si la liste est vide.
        """
        if not flags or len(flags) == 0:
            return None
        
        flags_elem = ET.Element("in_game_flags")
        
        # Construire le texte formaté [FLAGS IN-GAME] key=value, key2=value2, ...
        flag_pairs = []
        for flag in flags:
            flag_id = flag.get("id", "")
            flag_value = flag.get("value")
            
            if flag_id and flag_value is not None:
                # Sérialiser la valeur selon le type
                if isinstance(flag_value, bool):
                    value_str = "true" if flag_value else "false"
                else:
                    value_str = str(flag_value)
                
                flag_pairs.append(f"{flag_id}={value_str}")
        
        if flag_pairs:
            flags_text = "[FLAGS IN-GAME] " + ", ".join(flag_pairs)
            flags_elem.text = clean_xml_text(flags_text)
            return flags_elem
        
        return None
    
    def _character_names_from_structured(self, structured_context: Any) -> List[str]:
        """Liste les noms de fiches personnages dans le contexte structuré."""
        names: List[str] = []
        for section in getattr(structured_context, "sections", None) or []:
            for category in getattr(section, "categories", None) or []:
                if getattr(category, "type", "") != "characters":
                    continue
                for item in getattr(category, "items", []) or []:
                    name = (getattr(item, "name", None) or "").strip()
                    if name:
                        names.append(name)
        return names

    def _cap_gdd_context_text(self, text_ser: str, max_tok: int, input: 'PromptInput') -> str:
        """Applique le plafond tokens en protégeant la fiche du PNJ speaker."""
        protect = [input.npc_speaker_id] if input.npc_speaker_id else None
        all_chars = (
            self._character_names_from_structured(input.structured_context)
            if input.structured_context
            else None
        )
        return cap_context_text_to_budget(
            text_ser,
            max_tok,
            protect_entity_names=protect,
            all_entity_names=all_chars,
        )

    def _build_context_section(self, input: 'PromptInput') -> Optional[ET.Element]:
        """Construit la section <context> : fiches de la scène, sinon son lieu, flags in-game en tête.
        
        Args:
            input: Objet PromptInput contenant les paramètres.
            
        Returns:
            Élément XML <context> ou None si la section est vide.

        Raises:
            ValueError: Fiches impossibles à mettre en XML.
        """
        if input.structured_context:
            context_elem = self._build_gdd_context(input.structured_context, input)
        elif input.scene_location:
            context_elem = self._build_scene_location(input.scene_location)
        else:
            return None
        flags_elem = self._build_in_game_flags_element(input.in_game_flags or [])
        if flags_elem is not None:
            context_elem.insert(0, flags_elem)
        return context_elem

    def _build_gdd_context(self, structured_context: 'PromptStructure', input: 'PromptInput') -> ET.Element:
        """Fiches de la scène, une balise par champ ; à plat si les balises dépassent le plafond."""
        if self._context_builder is None:
            raise ValueError(
                "ContextBuilder non injecté dans PromptBuilder. "
                "Utilisez le ServiceContainer pour créer PromptBuilder avec ses dépendances."
            )
        serializer = self._context_builder._context_serializer
        budget = input.max_context_tokens
        if not budget:
            return serializer.serialize_to_xml(structured_context)

        structured_context = fit_context_to_budget(
            structured_context,
            budget,
            npc_speaker_id=input.npc_speaker_id,
            player_character_id=input.player_character_id,
        ).context
        text = self._context_builder.serialize_context_to_text(structured_context)
        capped_text = self._cap_gdd_context_text(text, budget, input)
        if capped_text == text:
            context_elem = serializer.serialize_to_xml(structured_context)
            if get_shared_truncator().count_tokens(ET.tostring(context_elem, encoding="unicode")) <= budget:
                return context_elem
            capped_text = self._cap_gdd_context_text(
                text, max(1, budget - _XML_CONTEXT_ENVELOPE_TOKEN_RESERVE), input
            )
        logger.debug("Contexte prompt : forme plate, plafond de %s tokens", budget)
        flat_elem = ET.Element("context")
        ET.SubElement(flat_elem, "gdd_context").text = clean_xml_text(capped_text)
        return flat_elem

    def _build_scene_location(self, scene_location: Dict[str, str]) -> ET.Element:
        """Lieu de la scène, seul contexte quand aucune fiche ne part."""
        place = dict(scene_location)
        if self._context_builder is not None:
            place.update(resolve_scene_location_labels(place, self._context_builder.locations))
        lines = [f"Lieu : {place.get('lieu', 'Non spécifié')}"]
        if place.get("sous_lieu"):
            lines.append(f"Sous-Lieu : {place['sous_lieu']}")
        context_elem = ET.Element("context")
        ET.SubElement(context_elem, "location").text = clean_xml_text("\n".join(lines))
        return context_elem
    
    def _build_narrative_guides_section(self, input: 'PromptInput') -> Optional[ET.Element]:
        """Construit la section <narrative_guides> directement en XML.
        
        Args:
            input: Objet PromptInput contenant les paramètres.
            
        Returns:
            Élément XML <narrative_guides> ou None si la section est vide.
        """
        if not input.include_narrative_guides or self._guides_service is None:
            return None
        return build_narrative_guides_xml(self._guides_service.load_for_prompt())
    
    def _build_vocabulary_section(self, input: 'PromptInput') -> Optional[ET.Element]:
        """Construit la section <vocabulary> directement en XML.
        
        Args:
            input: Objet PromptInput contenant les paramètres.
            
        Returns:
            Élément XML <vocabulary> ou None si la section est vide.
        """
        if not input.vocabulary_config or self._vocab_service is None:
            return None
        terms = self._vocab_service.filter_by_config(
            self._vocab_service.load_vocabulary(), input.vocabulary_config, input.context_summary
        )
        return build_vocabulary_xml(terms)
    
    def _build_scene_instructions_section(self, input: 'PromptInput') -> Optional[ET.Element]:
        """Construit la section <scene_instructions> directement en XML.
        
        Args:
            input: Objet PromptInput contenant les paramètres.
            
        Returns:
            Élément XML <scene_instructions> ou None si la section est vide.
        """
        if not input.user_instructions or not input.user_instructions.strip():
            return None
        
        scene_elem = ET.Element("scene_instructions")
        scene_elem.text = clean_xml_text(input.user_instructions)
        return scene_elem
