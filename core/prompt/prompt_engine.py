import logging
from typing import Optional, Dict, Any, List, Literal
import hashlib
from dataclasses import dataclass
import xml.etree.ElementTree as ET
from utils.xml_utils import (
    describe_xml_error,
    create_xml_document,
    extract_text_from_element
)
from constants import ModelNames

logger = logging.getLogger(__name__)

@dataclass
class PromptInput:
    """Input unifié pour la construction de prompt.
    
    Contient tous les paramètres nécessaires à la construction d'un prompt
    pour la génération de dialogue Unity, y compris les paramètres optionnels.
    
    Attributes:
        user_instructions: Instructions utilisateur pour la scène.
        npc_speaker_id: Identifiant du personnage non-joueur qui parle.
        player_character_id: Identifiant du personnage joueur (défaut: "URESAIR").
        context_summary: Résumé contextuel en texte (optionnel).
        structured_context: Contexte structuré (PromptStructure) optionnel.
        scene_location: Informations sur le lieu de la scène (optionnel).
        author_profile: Profil d'auteur pour guider le style (optionnel).
        game_rules: Règles du jeu dédiées (optionnel).
        narrative_tags: Tags narratifs pour influencer le ton (optionnel).
        choices_mode: Mode de choix ("free" ou "capped").
        max_choices: Nombre maximum de choix si mode "capped" (optionnel).
        skills_list: Liste des identifiants compétence Unity (optionnel).
        attributes_list: Liste des caractéristiques fondamentales (optionnel).
        traits_list: Liste des traits disponibles (optionnel).
        vocabulary_config: Configuration du vocabulaire Alteir (optionnel).
        include_narrative_guides: Si True, inclut les guides narratifs.
        in_game_flags: Flags in-game sélectionnés (optionnel).
    """
    user_instructions: str
    npc_speaker_id: str
    player_character_id: str = "URESAIR"
    context_summary: Optional[str] = None
    structured_context: Optional[Any] = None
    scene_location: Optional[Dict[str, str]] = None
    author_profile: Optional[str] = None
    game_rules: Optional[str] = None
    narrative_tags: Optional[List[str]] = None
    choices_mode: Literal["free", "capped"] = "free"
    max_choices: Optional[int] = None
    skills_list: Optional[List[str]] = None
    attributes_list: Optional[List[str]] = None
    traits_list: Optional[List[str]] = None
    vocabulary_config: Optional[Dict[str, str]] = None
    include_narrative_guides: bool = True
    in_game_flags: Optional[List[Dict[str, Any]]] = None
    max_context_tokens: Optional[int] = None
    llm_model_identifier: Optional[str] = None

@dataclass
class BuiltPrompt:
    """Résultat de la construction de prompt.
    
    Contient le prompt final construit ainsi que ses métadonnées.
    
    Attributes:
        raw_prompt: Le prompt brut complet au format XML.
        token_count: Nombre de tokens estimés dans le prompt.
        sections: Dictionnaire des sections (déprécié, conservé pour compatibilité).
        prompt_hash: Hash SHA-256 du prompt pour validation et cache.
        structured_prompt: Structure de prompt en JSON (PromptStructure) optionnel.
    """
    raw_prompt: str
    token_count: int
    sections: Dict[str, str]
    prompt_hash: str
    structured_prompt: Optional[Any] = None

class InvalidPromptXmlError(ValueError):
    """Le prompt assemblé n'est pas un XML valide."""

    def __init__(self, xml_error_details: Dict[str, Any], raw_xml: str) -> None:
        """Garde la position de l'erreur et le XML fautif, rendus à l'appelant de l'API."""
        super().__init__("XML invalide dans le prompt final")
        self.xml_error_details = xml_error_details
        self.raw_xml = raw_xml


class PromptEngine:
    """
    Gère la construction de prompts pour les modèles de langage.

    Cette classe combine un system prompt, un contexte de scène, et une instruction
    utilisateur pour créer un prompt final optimisé pour la génération de dialogue.
    """
    def __init__(
        self, 
        system_prompt_template: Optional[str] = None,
        context_builder: Optional[Any] = None,
        vocab_service: Optional[Any] = None,
        guides_service: Optional[Any] = None,
        enricher: Optional[Any] = None,
        prompt_builder: Optional[Any] = None
    ) -> None:
        """
        Initialise le PromptEngine.

        Args:
            system_prompt_template (Optional[str]): Un template de system prompt personnalisé.
                                                    Si None, un prompt par défaut sera chargé depuis la configuration.
            context_builder (Optional[ContextBuilder]): Instance de ContextBuilder à utiliser.
                                                       Si None, une instance sera créée quand nécessaire.
            vocab_service (Optional[VocabularyService]): Instance de VocabularyService à utiliser.
                                                        Si None, une instance sera créée quand nécessaire.
            guides_service (Optional[NarrativeGuidesService]): Instance de NarrativeGuidesService à utiliser.
                                                              Si None, une instance sera créée quand nécessaire.
            enricher (Optional[PromptEnricher]): Instance de PromptEnricher à utiliser.
                                                Si None, une instance sera créée avec les services fournis.
        """
        self.system_prompt_template: str = (
            self._load_default_system_prompt() if system_prompt_template is None else system_prompt_template
        )
        
        # Stocker le ContextBuilder pour réutilisation (évite les instanciations redondantes)
        self._context_builder: Optional[Any] = context_builder
        
        # Stocker les services pour réutilisation (évite les instanciations redondantes)
        self._vocab_service: Optional[Any] = vocab_service
        self._guides_service: Optional[Any] = guides_service
        
        # Créer PromptEnricher si non fourni
        if enricher is None:
            from services.prompt_enricher import PromptEnricher
            enricher = PromptEnricher(
                vocab_service=self._vocab_service,
                guides_service=self._guides_service
            )
        self._enricher: Optional[Any] = enricher
        
        # Créer PromptBuilder si non fourni
        if prompt_builder is None:
            from services.prompt_builder import PromptBuilder
            prompt_builder = PromptBuilder(
                context_builder=self._context_builder,
                enricher=self._enricher
            )
        self._prompt_builder: Any = prompt_builder

    def _load_default_system_prompt(self) -> str:
        """
        Charge le system prompt par défaut depuis la configuration.
        
        Returns:
            str: Le system prompt par défaut.
        """
        try:
            from services.configuration_service import ConfigurationService
            config_service = ConfigurationService()
            prompt = config_service.get_default_system_prompt()
            if prompt:
                return prompt
        except Exception as e:
            logger.warning(f"Impossible de charger le system prompt depuis la configuration: {e}")
        
        # Fallback: prompt minimal si le chargement échoue
        return "Tu es un dialoguiste expert en jeux de rôle narratifs."

    def _count_tokens(self, text: str, model_name: str = ModelNames.STANDARD) -> int:
        """Compte les tokens du prompt final (aligné sur ``TokenEstimationService`` / ``ContextTruncator``)."""
        from services.token_estimation_service import count_prompt_tokens_for_model

        return count_prompt_tokens_for_model(text, model_name)

    def _parse_xml_to_prompt_structure(
        self, 
        xml_root: ET.Element, 
        structured_context: Optional[Any],
        total_tokens: int
    ) -> Optional[Any]:
        """Parse un élément XML <prompt> et le convertit en PromptStructure (JSON).
        
        Args:
            xml_root: Élément XML racine <prompt>.
            structured_context: Contexte structuré existant (PromptStructure) pour la section context.
            total_tokens: Nombre total de tokens du prompt.
            
        Returns:
            PromptStructure complet ou None si le parsing échoue.
        """
        from models.prompt_structure import PromptStructure, PromptSection, PromptMetadata
        from datetime import datetime
        
        try:
            sections = []
            
            # Mapping des balises XML vers les sections
            section_mapping = {
                "contract": ("other", "SECTION 0. CONTRAT GLOBAL"),
                "technical": ("other", "SECTION 1. INSTRUCTIONS TECHNIQUES (NORMATIVES)"),
                "narrative_guides": ("other", "SECTION 2B. GUIDES NARRATIFS"),
                "vocabulary": ("other", "SECTION 2C. VOCABULAIRE ALTEIR"),
                "scene_instructions": ("instruction", "SECTION 3. INSTRUCTIONS DE SCÈNE (PRIORITÉ EFFECTIVE)"),
            }
            
            # Parser chaque section XML
            for child in xml_root:
                tag = child.tag
                
                # Section context : utiliser structured_context si disponible
                if tag == "context":
                    if structured_context:
                        # Chercher la section context dans structured_context
                        context_section = None
                        for section in structured_context.sections:
                            if section.type == "context" and section.categories:
                                context_section = section
                                break
                        
                        if context_section:
                            sections.append(context_section)
                        else:
                            # Fallback : créer une section basique depuis le XML
                            content = extract_text_from_element(child)
                            if content:
                                sections.append(PromptSection(
                                    type="context",
                                    title="SECTION 2A. CONTEXTE GDD",
                                    content=content,
                                    tokenCount=self._count_tokens(content)
                                ))
                    else:
                        # Pas de structured_context : parser le XML
                        content = extract_text_from_element(child)
                        if content:
                            sections.append(PromptSection(
                                type="context",
                                title="SECTION 2A. CONTEXTE GDD",
                                content=content,
                                tokenCount=self._count_tokens(content)
                            ))
                
                # Autres sections : utiliser le mapping
                elif tag in section_mapping:
                    section_type, section_title = section_mapping[tag]
                    content = extract_text_from_element(child)
                    if content:
                        sections.append(PromptSection(
                            type=section_type,
                            title=section_title,
                            content=content,
                            tokenCount=self._count_tokens(content)
                        ))
            
            # Extraire organizationMode de manière sécurisée
            organization_mode = None
            if structured_context and structured_context.metadata:
                org_mode = structured_context.metadata.organizationMode
                if isinstance(org_mode, str):
                    organization_mode = org_mode
            
            # Créer la structure finale
            return PromptStructure(
                sections=sections,
                metadata=PromptMetadata(
                    totalTokens=total_tokens,
                    generatedAt=datetime.now().isoformat(),
                    organizationMode=organization_mode
                )
            )
        except Exception as e:
            logger.warning(f"Erreur lors du parsing XML vers PromptStructure: {e}")
            return None
    
    def build_prompt(self, input: PromptInput) -> BuiltPrompt:
        """Builder unique et pur pour tous les prompts.
        
        Aucune dépendance à OpenAI, aucun side-effect.
        Toutes les injections (vocabulaire, guides, contraintes) sont ici.
        
        Args:
            input: Objet PromptInput contenant tous les paramètres.
            
        Returns:
            BuiltPrompt avec raw_prompt (exact), token_count, sections, prompt_hash.
        """
        # Gérer le contexte structuré ou texte (nécessaire pour _build_context_section)
        structured_context = None
        if input.structured_context:
            structured_context = input.structured_context
        
        # ASSEMBLAGE FINAL EN XML (construction via PromptBuilder)
        root = self._prompt_builder.build_structure(input)
        
        # Créer le document XML complet avec déclaration
        full_prompt = create_xml_document(root)
        
        count_model = input.llm_model_identifier or ModelNames.STANDARD
        num_tokens = self._count_tokens(full_prompt, count_model)
        prompt_hash = hashlib.sha256(full_prompt.encode('utf-8')).hexdigest()
        
        # Parser le XML pour générer structured_prompt (JSON)
        final_structured_prompt = None
        if structured_context:
            try:
                final_structured_prompt = self._parse_xml_to_prompt_structure(root, structured_context, num_tokens)
            except Exception as e:
                logger.warning(f"Erreur lors du parsing XML vers PromptStructure: {e}")
        
        xml_error_details = describe_xml_error(full_prompt)
        if xml_error_details:
            logger.error(
                "XML invalide dans le prompt final, ligne %s, colonne %s : %r",
                xml_error_details["line"], xml_error_details["column"], xml_error_details["problematic_char"],
            )
            # Lus par l'aperçu et l'estimation (api/routers/dialogues.py), qui les rendent à l'appelant
            raise InvalidPromptXmlError(xml_error_details, full_prompt)
        
        # sections_content est déprécié mais conservé pour compatibilité (dict vide)
        # Le structured_prompt (JSON) est maintenant la source de vérité
        sections_content: Dict[str, str] = {}
        
        return BuiltPrompt(
            raw_prompt=full_prompt,
            token_count=num_tokens,
            sections=sections_content,
            prompt_hash=prompt_hash,
            structured_prompt=final_structured_prompt
        ) 