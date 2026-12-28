/** Libellés du tiroir « Versions de la scène » (story 10.5, board `Versions`, états `scene` à `entree`). */
import type { SceneVersionItem, SceneVersionOrigin } from '../../../types/sceneVersions'
import type { ReplyChangePart } from '../../../utils/sceneVersionDiff'
import { versionTime } from '../../../utils/editJournalModel'

export const SCENE_VERSIONS_DRAWER_ID = 'scene-versions'

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`

export const SCENE_VERSIONS_LABELS = {
  kind: 'HISTORIQUE',
  title: 'Versions de la scène',
  listLabel: 'Versions, de la plus récente à la plus ancienne',
  current: 'Scène actuelle',
  currentMark: 'ACTUELLE',
  count: (total: number, named: number) =>
    `${plural(total, 'VERSION', 'VERSIONS')}${named > 0 ? ` · ${plural(named, 'NOMMÉE', 'NOMMÉES')}` : ''}`,
  replies: (count: number) => plural(count, 'RÉPLIQUE', 'RÉPLIQUES'),
  empty: 'Aucune version précédente',
  emptyHint:
    'La première se garde toute seule à la prochaine modification de la scène, puis une toutes les 10 minutes d’écriture au plus, et avant chaque suppression, lot, renommage ou conflit.',
  sampleHint: "Scène d'exemple (lecture seule) : jamais modifiée, donc sans version.",
  loading: 'CHARGEMENT DES VERSIONS…',
  loadingVersion: 'LECTURE DE LA VERSION…',
  unavailable: 'Versions indisponibles',
  unavailableVersion: 'Version indisponible',
  broken: '▲ VERSION ILLISIBLE',
  brokenText:
    'Le fichier de cette version est abîmé : elle ne se compare pas et ne se restaure pas. La scène n’a pas changé.',
  pickOne: 'Choisir une version pour lire ce qui a changé depuis.',
  unchanged: 'Rien n’a changé dans la scène depuis cette version.',
  removed: (count: number) => `${count > 1 ? 'RETIRÉES' : 'RETIRÉE'} · ${count}`,
  added: (count: number) => `${count > 1 ? 'AJOUTÉES' : 'AJOUTÉE'} · ${count}`,
  modified: (count: number) => `${count > 1 ? 'MODIFIÉES' : 'MODIFIÉE'} · ${count}`,
  summary: (removed: number, added: number, modified: number) =>
    [
      removed > 0 ? plural(removed, 'RETIRÉE', 'RETIRÉES') : null,
      added > 0 ? plural(added, 'AJOUTÉE', 'AJOUTÉES') : null,
      modified > 0 ? plural(modified, 'MODIFIÉE', 'MODIFIÉES') : null,
    ]
      .filter(Boolean)
      .join(' · ') || 'AUCUNE RÉPLIQUE CHANGÉE',
  also: 'AUSSI MODIFIÉ',
  restore: 'Restaurer cette version',
  restoring: 'Restauration…',
  name: 'Nommer…',
  nameField: 'Nom de la version',
  nameKeys: '↵ GARDER LE NOM · ÉCHAP ANNULER',
  readOnly: 'LECTURE SEULE',
  hintRestore:
    'Toute la scène revient : répliques, liens, titre, fiche et positions. La scène actuelle est gardée comme version.',
  hintReadOnly: 'Les versions se lisent ; restaurer demande le droit d’écrire dans la scène.',
  hintBroken: 'Les autres versions restent disponibles.',
  hintNaming: 'Une version nommée est gardée tant que la scène existe.',
  nameFailed: (reason: string) => `Le nom n’a pas été gardé : ${reason}`,
  restoreFailed: (reason: string) => `Rien n’a été restauré, la scène n’a pas changé : ${reason}`,
  restoreRefused: "elle a changé entre-temps ou n'est pas enregistrée. Attendre ENREGISTRÉ, puis réessayer.",
} as const

export const SCENE_VERSION_ORIGIN_LABELS: Record<SceneVersionOrigin, string> = {
  writing: 'Au fil de l’écriture',
  deletion: 'Avant une suppression',
  lot: 'Avant un lot',
  rename: 'Avant un renommage',
  restore: 'Avant une restauration',
  merge: 'Avant une fusion',
  conflict: 'Avant un conflit',
  recovery: 'Scène récupérée',
  backup: 'Depuis une sauvegarde',
}

export const CHANGE_PART_LABELS: Record<ReplyChangePart, string> = {
  reply: 'RÉPLIQUE',
  choices: 'RÉPONSES',
  links: 'LIENS',
  mechanics: 'MÉCANIQUES',
}

export function sceneVersionLabel(version: Pick<SceneVersionItem, 'name' | 'origin'>): string {
  return version.name ?? SCENE_VERSION_ORIGIN_LABELS[version.origin]
}

/** « AVANT UN LOT · MARC · 15 RÉPLIQUES » ; l'origine seulement si le nom l'a remplacée. */
export function sceneVersionMeta(version: Pick<SceneVersionItem, 'name' | 'origin' | 'by' | 'replyCount'>): string {
  return [
    version.name ? SCENE_VERSION_ORIGIN_LABELS[version.origin].toUpperCase() : null,
    version.by ? version.by.toUpperCase() : null,
    SCENE_VERSIONS_LABELS.replies(version.replyCount),
  ]
    .filter(Boolean)
    .join(' · ')
}

const dayIndex = (date: Date) => Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000)

const sameYear = (date: Date, now: Date) => date.getFullYear() === now.getFullYear()

const longDate = (date: Date, now: Date, weekday: boolean) =>
  date.toLocaleDateString('fr-FR', {
    ...(weekday ? { weekday: 'long' } : {}),
    day: 'numeric',
    month: 'long',
    ...(sameYear(date, now) ? {} : { year: 'numeric' }),
  })

/** Intertitre de jour : « AUJOURD’HUI », « HIER », « LUNDI 16 NOVEMBRE ». */
export function sceneVersionDay(at: string, now = new Date()): string {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ''
  const age = dayIndex(now) - dayIndex(date)
  if (age === 0) return 'AUJOURD’HUI'
  if (age === 1) return 'HIER'
  return longDate(date, now, true).toUpperCase()
}

/** Titre des changements : l'heure seule vaut pour le jour même. */
export function changesSinceLabel(at: string, now = new Date()): string {
  const day = sceneVersionDay(at, now)
  const time = versionTime(at)
  if (!day || day === 'AUJOURD’HUI') return `CHANGEMENTS DEPUIS ${time}`
  return day === 'HIER' ? `CHANGEMENTS DEPUIS HIER, ${time}` : `CHANGEMENTS DEPUIS LE ${day}, ${time}`
}

export function restoredMessage(at: string, now = new Date()): string {
  const day = sceneVersionDay(at, now)
  const time = versionTime(at)
  if (!day || day === 'AUJOURD’HUI') return `Version de ${time} restaurée`
  return day === 'HIER'
    ? `Version d’hier, ${time} restaurée`
    : `Version du ${longDate(new Date(at), now, false)}, ${time} restaurée`
}
