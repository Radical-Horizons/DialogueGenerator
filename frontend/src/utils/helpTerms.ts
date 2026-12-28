/**
 * Définitions affichées dans l'app (story 11.3), à un seul endroit : les « ? » d'un champ (`FieldHelp`)
 * et la phrase d'un bloc des Réglages. Chacune se lit mot pour mot dans la section du guide qu'elle
 * nomme : `helpTerms.test.ts` échoue si l'app et le guide se contredisent.
 */
export interface HelpTerm {
  /** Nom du champ, dit par « Aide : … ». */
  name: string
  definition: string
  /** Fichier de `docs/guides/auteur/`, sans extension. */
  guide: string
  /** Ancre et titre de la section. */
  section: string
  sectionTitle: string
}

type Section = Pick<HelpTerm, 'guide' | 'section' | 'sectionTitle'>

const CONTEXT: Section = {
  guide: 'fiches-et-contexte',
  section: 'ce-que-le-modele-saura-le-tiroir-contexte',
  sectionTitle: 'Ce que le modèle saura : le tiroir Contexte',
}
const OPTIMIZE: Section = {
  guide: 'fiches-et-contexte',
  section: 'optimiser-le-contexte',
  sectionTitle: 'Optimiser le contexte',
}
const RELEVANCE: Section = {
  guide: 'fiches-et-contexte',
  section: 'pertinence-du-contexte',
  sectionTitle: 'Pertinence du contexte',
}
const TEST: Section = { guide: 'mecaniques', section: 'poser-un-test', sectionTitle: 'Poser un test' }
const TRAITS: Section = {
  guide: 'mecaniques',
  section: 'trait-requis-respect-et-influence',
  sectionTitle: 'Trait requis, respect et influence',
}
const CONDITIONS: Section = {
  guide: 'mecaniques',
  section: 'conditions-effets-et-flags',
  sectionTitle: 'Conditions, effets et flags',
}
const FLAG_TYPES: Section = { guide: 'mecaniques', section: 'types-de-flag', sectionTitle: 'Types de flag' }
const REPUTATION: Section = { guide: 'mecaniques', section: 'reputation', sectionTitle: 'Réputation' }
const LOT_SCOPE: Section = { guide: 'lot-et-revue', section: 'choisir-la-portee', sectionTitle: 'Choisir la portée' }
const MODELS: Section = {
  guide: 'reglages-et-profils',
  section: 'modeles-et-budget',
  sectionTitle: 'Modèles et budget',
}
const NOTION: Section = { guide: 'reglages-et-profils', section: 'notion-et-gdd', sectionTitle: 'Notion et GDD' }

export const HELP_TERMS = {
  budget: {
    name: 'Budget',
    definition:
      'Taille maximale des fiches envoyées, pour cette scène. AUTO : 40 000 tokens. Au-delà, fiches longues coupées, puis retirées.',
    ...CONTEXT,
  },
  reasoning: {
    name: 'Raisonnement',
    definition:
      "Réflexion du modèle avant d'écrire. Plus élevé : plus lent et plus cher. Défaut du modèle : moyen. Vaut pour toutes les scènes.",
    ...CONTEXT,
  },
  sentPart: {
    name: 'Partie envoyée',
    definition:
      'Partie de la fiche envoyée. COMPLET : fiche entière ; EXTRAIT : champs longs coupés ; SECTIONS ou PASSAGES : choix de la recherche.',
    ...CONTEXT,
  },
  optimize: {
    name: 'Optimiser',
    definition:
      'Propose de passer des fiches liées de COMPLET à EXTRAIT pour approcher du budget. Calcul sans IA (gratuit) ; rien ne change avant « Accepter ».',
    ...OPTIMIZE,
  },
  pinnedFiche: {
    name: 'Épingler une fiche',
    definition: 'Fiche gardée en COMPLET pendant le calcul. Les autres peuvent passer en EXTRAIT.',
    ...OPTIMIZE,
  },
  relevance: {
    name: 'Pertinence du contexte',
    definition: "Part des mots du contexte repris dans la réplique. Un score bas n'indique pas une erreur.",
    ...RELEVANCE,
  },
  entryCondition: {
    name: "Condition d'entrée",
    definition:
      'Flag ou réputation exigé pour afficher la réplique en jeu. Vide : toujours atteignable. Vue Jouer : condition signalée, réplique jouée quand même.',
    ...CONDITIONS,
  },
  lineFlag: {
    name: 'Flag posé',
    definition:
      'Flag mis à vrai quand la réplique est jouée. Pour un compteur ou un flag à états, utiliser un effet de réponse.',
    ...CONDITIONS,
  },
  choiceCondition: {
    name: 'Condition',
    definition: 'Flag ou réputation exigé pour choisir la réponse. Vide : toujours disponible.',
    ...CONDITIONS,
  },
  flagBool: {
    name: 'Flag vrai/faux',
    definition: 'Un événement a eu lieu ou non. Jamais posé : condition non remplie.',
    ...FLAG_TYPES,
  },
  flagCounter: {
    name: 'Flag compteur',
    definition: 'Nombre qui augmente ou diminue, entre le minimum et le maximum du catalogue.',
    ...FLAG_TYPES,
  },
  flagEnum: {
    name: 'Flag à états',
    definition: 'Un état parmi une liste fixe (exemple : une étape de quête).',
    ...FLAG_TYPES,
  },
  reputation: {
    name: 'Réputation',
    definition:
      'Perception du PJ par la communauté. Admiration : affection ou hostilité ; Prestige : considération ou discrédit ; Crainte : peur ou mépris. 1-3 mineur, 4-9 majeur, 10 et plus critique.',
    ...REPUTATION,
  },
  respect: {
    name: 'Respect',
    definition:
      "Confiance du PJ possédé envers l'Éthérée, modifiée quand la réponse est choisie. ±1 : petit écart ; ±2 à ±3 : marquant ; ±5 : rare.",
    ...TRAITS,
  },
  influence: {
    name: 'Influence',
    definition:
      "Emprise de l'Éthérée sur le PJ possédé, modifiée quand la réponse est choisie. Même échelle que Respect. Forçage d'une réponse non simulé dans la vue Jouer.",
    ...TRAITS,
  },
  trait: {
    name: 'Trait requis',
    definition:
      'Réponse verrouillée si le trait du PJ est inférieur au minimum. Échelle : −100 à 100 ; ±10 léger, ±20 marqué, ±30 identitaire, ±40 exceptionnel.',
    ...TRAITS,
  },
  test: {
    name: 'Test',
    definition:
      "Score = caractéristique + compétence, sans dé. Réussite si le score atteint la difficulté ; critique à 5 points d'écart.",
    ...TEST,
  },
  difficulty: {
    name: 'Difficulté',
    definition: '3-4 facile, 5-6 modérée, 7-8 difficile, 9-10 très difficile, 11 et plus extrême.',
    ...TEST,
  },
  depth: {
    name: 'Profondeur maximale',
    definition:
      "Limite aux suites des répliques jusqu'à ce niveau. 0 : l'ouverture ; 1 : les répliques qui la suivent.",
    ...LOT_SCOPE,
  },
  settingsBudget: {
    name: 'BUDGET LLM',
    definition:
      'Dépense IA du mois, remise à zéro chaque mois. Génération refusée si la dépense et le coût estimé atteignent le quota.',
    ...MODELS,
  },
  settingsOrganization: {
    name: 'ORGANISATION DU PROMPT',
    definition:
      "Ordre des champs dans « Prévisualiser le contexte » et dans le calcul d'Optimiser. Les générations de scène utilisent toujours Narratif.",
    ...MODELS,
  },
  promptOrganizationMode: {
    name: "mode d'organisation",
    definition:
      'Par défaut : ordre de la configuration. Narratif : identité, caractérisation, voix, histoire, mécaniques. Minimal : champs essentiels seulement.',
    ...MODELS,
  },
  settingsPrompts: {
    name: 'PROMPTS',
    definition: 'Emplacement des fichiers de prompt sur le serveur. Cliquer sur un chemin pour le copier.',
    ...MODELS,
  },
  settingsUsage: {
    name: 'USAGE IA',
    definition: "Appels au modèle de toute l'équipe : durée, échecs et coût, par période, modèle et compte.",
    ...MODELS,
  },
  settingsLogs: {
    name: 'LOGS DE GÉNÉRATION',
    definition: "Prompts envoyés, réponses reçues et coûts d'un dialogue.",
    ...MODELS,
  },
  settingsContext: {
    name: 'CONTEXTE',
    definition:
      'Champs des fiches lus par « Prévisualiser le contexte » et Optimiser. Sans effet sur les générations de scène.',
    ...NOTION,
  },
  settingsMetadata: {
    name: 'MÉTADONNÉES',
    definition:
      'Métadonnées des fiches lues par « Prévisualiser le contexte » et Optimiser. Sans effet sur les générations de scène.',
    ...NOTION,
  },
  settingsVocabulary: {
    name: 'VOCABULAIRE & GUIDES',
    definition:
      "Lus par le calcul d'Optimiser. Générations de scène : guides toujours envoyés, vocabulaire jamais.",
    ...NOTION,
  },
} satisfies Record<string, HelpTerm>

export type HelpTermId = keyof typeof HELP_TERMS
