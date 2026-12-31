/**
 * Textes de la section Sauvegardes (story 10.3 ; board `Reglages`, section `sauvegardes`).
 * Les dates se lisent à l'heure de Paris, celle du serveur pour la sauvegarde de 4 h.
 */
import type { ArchivedScene, SceneArchive, SceneBackupRemote, SceneBackups, SceneRecovery } from '../../api/sceneBackups'
import { comparableText } from '../../utils/textFolding'

export type BackupTone = 'ok' | 'accent' | 'pending' | 'error' | 'muted'

export interface BackupStatus {
  mark: '●' | '▲' | '○'
  tone: BackupTone
  label: string
  text: string
}

export interface BackupAlert {
  title: string
  text: string
}

const PARIS = 'Europe/Paris'
const DAY_MS = 86_400_000

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`

function parisParts(date: Date): Record<string, string> {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: PARIS,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date)
  return Object.fromEntries(parts.map((part) => [part.type, part.value]))
}

/** Rang du jour de Paris, pour compter des jours et non des tranches de 24 h. */
function parisDayIndex(date: Date): number {
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone: PARIS }).format(date)
  return Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS)
}

/** « Jeudi 24 décembre, 04:00 » ; l'année seulement si elle n'est pas en cours. */
export function archiveDate(at: string, now = new Date()): string {
  const date = parisParts(new Date(at))
  const day = date.day === '1' ? '1er' : date.day
  const year = date.year === parisParts(now).year ? '' : ` ${date.year}`
  const weekday = date.weekday.charAt(0).toUpperCase() + date.weekday.slice(1)
  return `${weekday} ${day} ${date.month}${year}, ${date.hour}:${date.minute}`
}

/** « AUJOURD’HUI, 04:00 », « HIER, 04:00 », sinon la date entière. */
export function statusDate(at: string, now = new Date()): string {
  const date = new Date(at)
  const { hour, minute } = parisParts(date)
  const age = parisDayIndex(now) - parisDayIndex(date)
  if (age === 0) return `AUJOURD’HUI, ${hour}:${minute}`
  if (age === 1) return `HIER, ${hour}:${minute}`
  return archiveDate(at, now).toUpperCase()
}

export function archiveSize(bytes: number): string {
  const ko = Math.max(1, Math.round(bytes / 1024))
  return ko < 1024 ? `${ko} Ko` : `${(bytes / 1_048_576).toFixed(1).replace('.', ',')} Mo`
}

export const scenesCount = (count: number) => plural(count, 'scène', 'scènes')

export function backupAlert(backups: SceneBackups): BackupAlert | null {
  if (!backups.late) return null
  const reason = backups.failure ? ` : ${backups.failure}` : ''
  if (backups.late_days === null) {
    return {
      title: 'Aucune sauvegarde',
      text: backups.failure
        ? `Le dernier essai a échoué${reason}. Rien ne permettrait de retrouver une scène supprimée.`
        : 'Rien ne permettrait de retrouver une scène supprimée. La première se fera cette nuit, ou maintenant.',
    }
  }
  const retry = '« Sauvegarder maintenant » réessaie aussitôt.'
  return backups.late_days === 1
    ? { title: 'Dernière sauvegarde hier', text: `La nuit dernière n’a rien gardé${reason}. ${retry}` }
    : {
        title: `Dernière sauvegarde il y a ${backups.late_days} jours`,
        text: `Les nuits suivantes n’ont rien gardé${reason}. ${retry}`,
      }
}

/**
 * Pour l'Accueil : aussi la copie hors du serveur en échec ou, en production, jamais réglée, et sans parler d'un bouton absent là-bas.
 * Une installation neuve n'a pas encore d'archive : ce n'est une panne que si un essai a échoué.
 */
export function homeBackupAlert(backups: SceneBackups): BackupAlert | null {
  const late = backups.late_days !== null || backups.failure ? backupAlert(backups) : null
  if (late) {
    return {
      title: late.title,
      text: backups.failure ? `Dernier essai en échec : ${backups.failure}.` : 'Rien n’a été gardé depuis.',
    }
  }
  if (backups.remote.status === 'missing') {
    return {
      title: 'Aucune copie hors du serveur',
      text: 'Copie jamais réglée. Si le disque du serveur est perdu, les archives le sont aussi.',
    }
  }
  if (backups.remote.status !== 'failed') return null
  return {
    title: 'La copie hors du serveur ne part plus',
    text: `${backups.remote.reason ?? 'Envoi impossible'}. Les archives restent sur le serveur seulement.`,
  }
}

export function serverStatus(backups: SceneBackups, busy: boolean, now = new Date()): BackupStatus {
  if (busy) {
    return { mark: '●', tone: 'accent', label: 'SAUVEGARDE EN COURS…', text: 'L’écriture continue normalement.' }
  }
  const last = backups.archives.find((archive) => archive.readable)
  if (!last) return { mark: '▲', tone: 'pending', label: 'AUCUNE ARCHIVE', text: '' }
  return {
    mark: backups.late ? '▲' : '●',
    tone: backups.late ? 'pending' : 'ok',
    label: statusDate(last.created_at, now),
    text: `${scenesCount(last.scene_count ?? 0)} · ${archiveSize(last.size_bytes)}`,
  }
}

export function remoteStatus(remote: SceneBackupRemote, now = new Date()): BackupStatus {
  const when = remote.at ? ` · ${statusDate(remote.at, now)}` : ''
  switch (remote.status) {
    case 'sent':
      return { mark: '●', tone: 'ok', label: `ENVOYÉE${when}`, text: '' }
    case 'sending':
      return { mark: '●', tone: 'accent', label: 'ENVOI EN COURS…', text: '' }
    case 'pending':
      return { mark: '○', tone: 'muted', label: 'ENVOI EN ATTENTE', text: '' }
    case 'failed':
      return {
        mark: '▲',
        tone: 'error',
        label: `ÉCHEC DE L’ENVOI${when}`,
        text: `${remote.reason ?? 'Envoi impossible'}. L’archive est bien sur le serveur ; l’envoi est retenté toutes les heures.`,
      }
    default:
      return {
        mark: '○',
        tone: 'muted',
        label: 'PAS ENCORE RÉGLÉE',
        text: 'Les archives restent sur ce serveur : perdre son disque, c’est les perdre aussi.',
      }
  }
}

export function archiveTag(archive: SceneArchive): { label: string; tone: BackupTone } | null {
  if (!archive.readable) return { label: '▲ ARCHIVE ILLISIBLE', tone: 'pending' }
  if (archive.unreadable_scene_count > 0) {
    return { label: `▲ ${plural(archive.unreadable_scene_count, 'SCÈNE ABÎMÉE', 'SCÈNES ABÎMÉES')}`, tone: 'pending' }
  }
  const label = [
    archive.kept_as === 'monthly' ? '1RE DU MOIS' : null,
    archive.has_author_data ? null : 'SCÈNES SEULES',
  ]
    .filter(Boolean)
    .join(' · ')
  return label ? { label, tone: 'muted' } : null
}

export function archivedSceneMeta(scene: ArchivedScene): string {
  if (!scene.readable) return 'CONTENU ILLISIBLE, GARDÉ TEL QUEL'
  return [
    plural(scene.reply_count, 'RÉPLIQUE', 'RÉPLIQUES'),
    plural(scene.version_count, 'VERSION', 'VERSIONS'),
  ].join(' · ')
}

/** État d'une scène de l'archive ; après une récupération, ce que le serveur a répondu. */
export function archivedSceneState(
  scene: ArchivedScene,
  recovery?: SceneRecovery,
): { label: string; tone: BackupTone } {
  if (recovery?.outcome === 'version_added') {
    return { label: `✓ « ${recovery.version_name.toUpperCase()} » DANS SES VERSIONS`, tone: 'ok' }
  }
  if (recovery) {
    return {
      label: recovery.owner_kept
        ? '✓ REVENUE À L’ACCUEIL DE SON PROPRIÉTAIRE'
        : '✓ REVENUE À VOTRE ACCUEIL : PROPRIÉTAIRE INCONNU DU SERVEUR',
      tone: 'ok',
    }
  }
  return scene.on_server
    ? { label: 'SUR LE SERVEUR', tone: 'muted' }
    : { label: 'ABSENTE DU SERVEUR', tone: 'pending' }
}

/** Recherche dans les titres, sans casse ni accents. */
export function filterArchivedScenes(scenes: ArchivedScene[], query: string): ArchivedScene[] {
  const wanted = comparableText(query)
  return wanted ? scenes.filter((scene) => comparableText(scene.title).includes(wanted)) : scenes
}
