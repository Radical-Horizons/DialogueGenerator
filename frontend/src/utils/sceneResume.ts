/**
 * Reprise de l'Accueil (story 20.26 lot A ; board `Bibliotheque`, « REPRENDRE ») : où l'auteur a
 * laissé la dernière scène ouverte. État d'interface en `localStorage` (`ui.sceneResume`), jamais
 * dans le document (A4) ; stockage refusé : pas de reprise, rien ne casse.
 *
 * Le libellé de position se calcule quand la scène est ouverte (document chargé) : l'Accueil n'a
 * que le listing.
 */
import { AVAILABLE_SCENE_VIEWS, type SceneView } from '../components/scene/shell/sceneRoute'
import { resolveScriptPath, pad2, type ScriptStep } from './scriptPath'

export const SCENE_RESUME_STORAGE_KEY = 'ui.sceneResume'

export interface SceneResume {
  sceneId: string
  view: SceneView
  /** Instant où la scène a été laissée (ISO). */
  at: string
  /** « réponse 01 · Réussite, suite à écrire ». */
  position: string
}

/** Noms des issues dans la phrase de reprise, dans l'ordre de `ScriptOutcome`. */
const OUTCOME_NAMES = ['Échec critique', 'Échec', 'Réussite', 'Réussite critique'] as const

function isSceneResume(value: unknown): value is SceneResume {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    typeof v.sceneId === 'string' &&
    v.sceneId !== '' &&
    typeof v.view === 'string' &&
    AVAILABLE_SCENE_VIEWS.has(v.view as SceneView) &&
    typeof v.at === 'string' &&
    Number.isFinite(Date.parse(v.at)) &&
    typeof v.position === 'string'
  )
}

export function readSceneResume(): SceneResume | null {
  try {
    const raw = window.localStorage.getItem(SCENE_RESUME_STORAGE_KEY)
    if (!raw) return null
    const value: unknown = JSON.parse(raw)
    return isSceneResume(value) ? value : null
  } catch {
    return null
  }
}

export function writeSceneResume(resume: SceneResume): void {
  try {
    window.localStorage.setItem(SCENE_RESUME_STORAGE_KEY, JSON.stringify(resume))
  } catch {
    // Stockage indisponible : pas de « REPRENDRE ».
  }
}

function stepPhrase(step: ScriptStep): string {
  const base = `réponse ${pad2(step.choiceIndex + 1)}`
  return step.outcome === undefined ? base : `${base} · ${OUTCOME_NAMES[step.outcome]}`
}

/**
 * Où en est la lecture : dernière étape du chemin (« réponse 01 · Réussite ») puis ce qui la suit
 * (« suite à écrire », « renvoi vers TITRE », « fin »). Sans étape : « ouverture ».
 */
export function sceneResumePosition(rawNodes: unknown, saved: readonly ScriptStep[]): string {
  const reading = resolveScriptPath(rawNodes, saved)
  const last = reading.steps[reading.steps.length - 1]
  if (!last) return 'ouverture'
  const ending =
    reading.ending.kind === 'slot'
      ? 'suite à écrire'
      : reading.ending.kind === 'return'
        ? `renvoi vers ${reading.ending.title}`
        : 'fin'
  return `${stepPhrase(last)}, ${ending}`
}

const two = (value: number): string => String(value).padStart(2, '0')

/** « LAISSÉE À 11:24 » le jour même, sinon « LAISSÉE LE 09/12 À 11:24 » (année si autre année). */
export function formatSceneLeftAt(iso: string, now: Date = new Date()): string | null {
  const time = Date.parse(iso)
  if (!Number.isFinite(time)) return null
  const date = new Date(time)
  const clock = `${two(date.getHours())}:${two(date.getMinutes())}`
  const sameDay =
    date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()
  if (sameDay) return `LAISSÉE À ${clock}`
  const day = `${two(date.getDate())}/${two(date.getMonth() + 1)}`
  const year = date.getFullYear() === now.getFullYear() ? '' : `/${date.getFullYear()}`
  return `LAISSÉE LE ${day}${year} À ${clock}`
}
