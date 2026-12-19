/**
 * Libellés du tiroir Discussion et de « Pourquoi ? » (story 20.21, board `Discussion`), réunis ici.
 */
import { redesignHairline } from '../../../theme/redesignTokens'

export const DISCUSSION_DRAWER_ID = 'discussion'

export const DISCUSSION_LABELS = {
  kind: 'DISCUSSION · RÉPLIQUE',
  title: 'Pourquoi cette réplique ?',
  close: 'Fermer le tiroir',
  newDiscussion: 'Nouvelle discussion',
  why: 'Pourquoi ?',
  whyUnavailableTitle: 'POURQUOI ? INDISPONIBLE · AUCUNE GÉNÉRATION RATTACHÉE',
  whyUnavailableText:
    'Cette réplique a été générée avant le suivi par appel (19 novembre) : rien ne dit quelle génération l’a produite. Même chose pour une réplique écrite à la main, ou pour l’ouverture créée par « Générer » avant que la scène existe.',
  whyLostTitle: 'POURQUOI ? INDISPONIBLE · GÉNÉRATION INTROUVABLE',
  whyLostText: 'La génération rattachée à cette réplique n’a pas pu être relue : la discussion ne peut pas la rejouer.',
  paletteCommand: 'Pourquoi cette réplique ?',
  guestLock: 'LECTURE SEULE · MODE INVITÉ',
  guestText:
    'Discuter avec l’IA demande un compte : la discussion rejoue la génération de cette réplique, avec les consignes et le contexte de son auteur.',
  guestHint: 'Un invité lit la scène ; il n’ouvre pas de discussion.',
  guestLink: 'Se connecter pour discuter',
  readerLock: 'LECTURE SEULE · SCÈNE PARTAGÉE',
  readerText:
    'Vous pouvez lire cette scène, pas la modifier. Ouvrir une discussion rejoue le prompt de la génération (consignes et contexte de l’auteur) : il faut le droit de modifier la scène.',
  readerHint: 'Demandez ce droit à la personne qui vous a partagé la scène.',
  lockedFoot: 'Le texte de la réplique et ses versions restent lisibles dans la scène ; seul l’échange avec le modèle est fermé.',
  intention: 'INTENTION DÉCLARÉE À LA GÉNÉRATION',
  generated: 'CE QUI A ÉTÉ GÉNÉRÉ',
  comparedToCurrent: 'COMPARÉE À L’ACTUELLE',
  noGeneratedLine: 'La sortie de cette génération ne porte pas de réplique lisible.',
  reasoning: 'RÉSUMÉ DE RÉFLEXION',
  reasoningSource: 'OPENAI · EN ANGLAIS',
  noReasoning: 'PAS DE RÉSUMÉ DE RÉFLEXION',
  noReasoningText:
    'OpenAI n’en a pas fourni pour cette génération. Il n’arrive qu’environ une fois sur cinq dans nos mesures, et jamais quand le modèle n’a pas raisonné.',
  limitNote: 'L’IA relit son contexte et sa réponse, pas son raisonnement : ses explications sont une reconstruction.',
  empty: 'Demandez ce qui vous intrigue : un mot, un passage, ce qui vient des fiches ou de la réplique précédente.',
  suggestions: [
    'Qu’est-ce qui vient des fiches ?',
    'Qu’as-tu ajouté que la consigne ne demandait pas ?',
    'Pourquoi finir ainsi ?',
  ] as const,
  exchanges: 'Échanges',
  you: 'VOUS',
  errorTitle: 'ÉCHEC · LE MODÈLE N’A PAS RÉPONDU',
  errorText:
    'Le modèle n’a pas pu répondre. Votre question est remise dans le champ : vous pouvez réessayer ou la reformuler.',
  fullTitle: (max: number) => `LIMITE ATTEINTE · ${max} / ${max} MESSAGES`,
  fullText:
    'Cette discussion reste lisible. Pour continuer, en ouvrir une nouvelle : elle repart de la génération, sans cet échange.',
  placeholder: 'Demander à l’IA, à propos de cette réplique…',
  placeholderBudget: 'Budget atteint : envoi impossible',
  placeholderFull: 'Limite atteinte : envoi impossible',
  fieldLabel: 'Question à l’IA',
  send: 'Envoyer',
  retry: 'Réessayer',
  shortcut: 'CTRL+↵',
  blocked: 'BLOQUÉ AVANT L’APPEL',
  noNewTurn: 'AUCUN NOUVEAU TOUR ICI',
  lockedDuringTurn: 'CHAMP VERROUILLÉ JUSQU’À LA RÉPONSE',
  estimating: 'ESTIMATION…',
  messages: (count: number, max: number) => `${count} / ${max} MESSAGES`,
  answering: (model: string) => `${model} RÉPOND…`,
  loading: 'LECTURE DE LA GÉNÉRATION…',
} as const

/** « 11:02 » le jour même, « 12/12 À 11:02 » sinon. */
export function generatedAtLabel(iso: string | null | undefined, now: Date = new Date()): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  const time = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  const sameDay =
    date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()
  if (sameDay) return `GÉNÉRÉE À ${time}`
  const day = date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })
  return `GÉNÉRÉE LE ${day} À ${time}`
}

/** Heure d'un message : « 11:31 ». */
export function messageTimeLabel(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
}

/** Coût réel d'une réponse, en dollars : « 0,03 $ », « 0,004 $ ». */
export function dollarsLabel(value: number): string {
  const digits = value !== 0 && Math.abs(value) < 0.01 ? 3 : 2
  return `${value.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} $`
}

/** Estimation en euros : « ≈ 0,03 € », « ≈ 0,005 € ». */
export function eurosEstimateLabel(value: number): string {
  const digits = value !== 0 && Math.abs(value) < 0.01 ? 3 : 2
  return `≈ ${value.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} €`
}

/** Tokens arrondis comme la barre d'état : « ≈ 13 000 TOKENS ». */
export function tokensEstimateLabel(value: number): string {
  const rounded = value >= 1000 ? Math.round(value / 100) * 100 : Math.round(value)
  return `≈ ${rounded.toLocaleString('fr-FR')} TOKENS`
}

/** Fond des bulles de question et du résumé de réflexion (`raised2` du board). */
export const RAISED = redesignHairline.subtle
