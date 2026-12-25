/**
 * Libellés de « Demander » (story 20.22, board `Discussion`, états `palette` et `gdd`), réunis ici.
 */
import type { AIConversationSource } from '../../../api/aiConversations'
import type { AskMode } from '../../../store/askStore'
import { fichesHref } from '../../fiches/gddFichesModel'
import { helpHref } from '../../../utils/helpRoute'

export { helpHref }

export const ASK_DRAWER_ID = 'demander'

export const ASK_LABELS = {
  gdd: {
    kind: 'QUESTION AU GDD',
    drawerAria: 'Question au GDD',
    fieldLabel: 'Question au GDD',
    placeholderFirst: 'Votre question au GDD…',
    placeholder: 'Poser une autre question au GDD…',
    subject: 'SUJET GDD',
    empty: 'La question part telle que tapée. Le modèle répond à partir des seuls extraits ci-dessus, et les cite.',
    nothingFound: 'Aucune fiche ne correspond à cette question : le modèle dira qu’il ne trouve rien dans le GDD.',
  },
  ui: {
    kind: 'QUESTION SUR L’OUTIL',
    drawerAria: 'Question sur l’outil',
    fieldLabel: 'Question sur l’outil',
    placeholderFirst: 'Votre question sur l’outil…',
    placeholder: 'Poser une autre question sur l’outil…',
    subject: 'SUJET OUTIL',
    empty: 'La question part telle que tapée, avec l’écran ouvert et ses raccourcis. Le modèle répond à partir des guides ci-dessus, et les cite.',
    nothingFound: 'Aucun guide n’est disponible : le modèle ne pourra pas répondre.',
  },
  palette: {
    group: 'DEMANDER',
    groupHint: 'LA QUESTION PART TELLE QUE TAPÉE',
    gddTitle: 'Demander au GDD',
    gddSub: 'Le modèle répond à partir des fiches trouvées, et les cite.',
    gddMeta: 'FICHES',
    uiTitle: 'Demander comment faire dans l’outil',
    uiSub: 'Le modèle répond à partir des guides et de l’écran ouvert.',
    uiMeta: 'GUIDES',
    footer: 'COÛT AFFICHÉ DANS LE TIROIR AVANT L’ENVOI',
  },
  extracts: 'EXTRAITS ENVOYÉS AU MODÈLE',
  extractsAria: 'Extraits envoyés au modèle',
  screen: 'ÉCRAN OUVERT',
  newQuestion: 'Nouvelle question',
  fullText: 'Cette question reste lisible. Pour continuer, en poser une nouvelle depuis la palette ou ce tiroir.',
  previewFailed: 'Les extraits n’ont pas pu être préparés. Rien n’a été envoyé.',
  previewFailedCost: 'AUCUN APPEL · EXTRAITS ILLISIBLES',
  typeQuestion: 'TAPEZ LA QUESTION',
  loading: 'RECHERCHE DES EXTRAITS…',
  guestLock: 'LECTURE SEULE · MODE INVITÉ',
  guestText: 'Poser une question au modèle demande un compte : chaque question est un appel, compté dans le budget.',
  guestHint: 'Un invité lit les scènes, les fiches et les guides ; il ne pose pas de question au modèle.',
  guestLink: 'Se connecter pour demander',
  readerLock: 'LECTURE SEULE',
  readerText: 'Ce compte ne peut pas poser de question au modèle.',
  readerHint: 'Demandez un compte d’écriture à l’administrateur.',
  lockedFoot: 'Les fiches et les guides restent lisibles ; seule la question au modèle est fermée.',
} as const

/** « 2 FICHES TROUVÉES », « 0 FICHE TROUVÉE ». */
export function foundLabel(mode: AskMode, count: number): string {
  if (mode === 'gdd') return `${count} FICHE${count > 1 ? 'S' : ''} TROUVÉE${count > 1 ? 'S' : ''}`
  return `${count} EXTRAIT${count > 1 ? 'S' : ''} DE GUIDES`
}

/** « EXTRAITS ENVOYÉS AU MODÈLE · 2 FICHES ». */
export function extractsLabel(mode: AskMode, count: number): string {
  const unit = mode === 'gdd' ? 'FICHE' : 'SECTION'
  return `${ASK_LABELS.extracts} · ${count} ${unit}${count > 1 ? 'S' : ''}`
}

/** Lien d'une source : fiche → écran Fiches, section de guide → page d'aide. */
export function sourceHref(source: AIConversationSource): string | null {
  if (source.kind === 'fiche') return source.category && source.entry_id ? fichesHref(source.category, source.entry_id) : null
  return source.guide_id ? helpHref(source.guide_id, source.section_id) : null
}
