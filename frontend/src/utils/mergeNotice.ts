/** Ce que l'auteur lit quand sa scène avait été modifiée ailleurs, ou récupérée d'une sauvegarde. */
import type { RecoveredOver } from '../store/types/graphState'
import type { MergedHeaderPart, MergeReport } from './sceneMerge'

const HEADER_LABELS: Record<MergedHeaderPart, string> = { title: 'titre', scene: 'fiche', flags: 'flags' }

function collidedParts({ collided, collidedHeader }: MergeReport): string {
  const replies = collided.length
  return [
    replies > 0 ? `${replies} ${replies > 1 ? 'répliques' : 'réplique'}` : null,
    ...collidedHeader.map((part) => HEADER_LABELS[part]),
  ]
    .filter(Boolean)
    .join(', ')
}

/** Rien à relire : ni texte écrit des deux côtés, ni suppression ignorée. */
export function isQuietMerge({ collided, collidedHeader, restored }: MergeReport): boolean {
  return collided.length + collidedHeader.length + restored.length === 0
}

/** Dans la scène : lignes mono, la première en tête. */
export function sceneMergeNotice(report: MergeReport): string {
  const parts = collidedParts(report)
  return [
    'SCÈNE MODIFIÉE AILLEURS',
    parts ? `ÉCRIT DES DEUX CÔTÉS : ${parts.toUpperCase()}` : 'LES DEUX VERSIONS SONT RÉUNIES',
    parts ? 'VOTRE TEXTE RESTE · L’AUTRE EST DANS VERSIONS' : null,
    report.restored.length > 0 ? 'SUPPRESSION IGNORÉE : LE TEXTE ÉTAIT RÉÉCRIT' : null,
  ]
    .filter(Boolean)
    .join('\n')
}

/** Hors de la scène, où il faut la nommer. */
export function mergeNotice(report: MergeReport, title: string): string {
  const parts = collidedParts(report)
  return [
    `« ${title} » avait été modifiée ailleurs : les deux versions sont réunies.`,
    parts ? `Écrit des deux côtés : ${parts}. Votre texte reste, l’autre est dans Versions.` : null,
    report.restored.length > 0 ? 'Une suppression est ignorée : le texte était réécrit de l’autre côté.' : null,
  ]
    .filter(Boolean)
    .join(' ')
}

/** Scène supprimée puis récupérée d'une sauvegarde pendant qu'elle restait ouverte ici. */
export function sceneRecoveryNotice({ isWorkedOn }: RecoveredOver): string {
  return isWorkedOn
    ? 'SCÈNE RÉCUPÉRÉE D’UNE SAUVEGARDE, PUIS MODIFIÉE\nCELLE D’ICI RESTE · CE QUI A ÉTÉ ÉCRIT DEPUIS EST DANS VERSIONS'
    : 'SCÈNE RÉCUPÉRÉE D’UNE SAUVEGARDE\nCELLE D’ICI RESTE · L’ÉTAT RÉCUPÉRÉ EST DANS VERSIONS'
}

/** La même annonce hors de la scène. */
export function recoveryNotice({ isWorkedOn }: RecoveredOver, title: string): string {
  return isWorkedOn
    ? `« ${title} » avait été récupérée d’une sauvegarde, puis modifiée : la scène d’ici reste, ce qui a été écrit depuis est dans Versions.`
    : `« ${title} » avait été récupérée d’une sauvegarde : la scène d’ici reste, l’état récupéré est dans Versions.`
}
