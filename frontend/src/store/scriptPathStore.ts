/**
 * Chemin suivi dans la vue Script, par scène (story 20.6, A4) : état d'interface recopié dans
 * `localStorage`, jamais dans le document. Stockage refusé : le chemin ne vaut que pour la
 * session (et sans rien de gardé, la lecture prend le chemin par défaut).
 */
import { useMemo } from 'react'
import { create } from 'zustand'
import { isScriptOutcome, type ScriptStep } from '../utils/scriptPath'
import { normalizeDialogueFilenameKey } from '../utils/formatDialogueTitle'

export const SCRIPT_PATH_STORAGE_PREFIX = 'ui.scriptPath.'

export function scriptPathStorageKey(sceneId: string): string {
  return `${SCRIPT_PATH_STORAGE_PREFIX}${normalizeDialogueFilenameKey(sceneId)}`
}

function parseSteps(raw: string | null): ScriptStep[] {
  if (!raw) return []
  try {
    const value: unknown = JSON.parse(raw)
    if (!Array.isArray(value)) return []
    const steps: ScriptStep[] = []
    for (const item of value) {
      const choiceIndex = (item as { choiceIndex?: unknown })?.choiceIndex
      if (typeof choiceIndex !== 'number' || !Number.isInteger(choiceIndex) || choiceIndex < 0) break
      const { outcome, revisits } = item as { outcome?: unknown; revisits?: unknown }
      steps.push({
        choiceIndex,
        ...(isScriptOutcome(outcome) ? { outcome } : {}),
        ...(typeof revisits === 'string' ? { revisits } : {}),
      })
    }
    return steps
  } catch {
    return []
  }
}

function readStored(sceneId: string): ScriptStep[] {
  try {
    return parseSteps(window.localStorage.getItem(scriptPathStorageKey(sceneId)))
  } catch {
    return []
  }
}

function writeStored(sceneId: string, steps: readonly ScriptStep[]): void {
  try {
    window.localStorage.setItem(scriptPathStorageKey(sceneId), JSON.stringify(steps))
  } catch {
    // Stockage indisponible : le chemin ne vaut que pour la session.
  }
}

/** Bloc à amener en vue à la prochaine lecture du Script (passage Graphe → Script). */
export interface ScriptScrollRequest {
  sceneId: string
  nodeId: string
  seq: number
}

interface ScriptPathState {
  /** Chemins posés pendant la session ; une scène absente se lit dans `localStorage`. */
  paths: Record<string, ScriptStep[]>
  setPath: (sceneId: string, steps: ScriptStep[]) => void
  /** Demandes de « suite vide suivante » venues d'ailleurs (palette) ; la vue Script les sert. */
  nextSlotRequests: number
  requestNextSlot: () => void
  /** Demande servie par la vue Script, montée ou pas encore : elle la lit puis l'efface. */
  scrollRequest: ScriptScrollRequest | null
  requestScrollTo: (sceneId: string, nodeId: string) => void
  clearScrollRequest: (seq: number) => void
  /** Tests : oublie la session (le stockage reste). */
  reset: () => void
}

const EMPTY: ScriptStep[] = []

export const useScriptPathStore = create<ScriptPathState>((set) => ({
  paths: {},
  setPath: (sceneId, steps) => {
    const key = normalizeDialogueFilenameKey(sceneId)
    set((state) => ({ paths: { ...state.paths, [key]: steps } }))
    writeStored(sceneId, steps)
  },
  nextSlotRequests: 0,
  requestNextSlot: () => set((state) => ({ nextSlotRequests: state.nextSlotRequests + 1 })),
  scrollRequest: null,
  requestScrollTo: (sceneId, nodeId) =>
    set((state) => ({
      scrollRequest: {
        sceneId: normalizeDialogueFilenameKey(sceneId),
        nodeId,
        seq: (state.scrollRequest?.seq ?? 0) + 1,
      },
    })),
  clearScrollRequest: (seq) =>
    set((state) => (state.scrollRequest?.seq === seq ? { scrollRequest: null } : state)),
  reset: () => set({ paths: {}, nextSlotRequests: 0, scrollRequest: null }),
}))

/** Chemin gardé de la scène, hors rendu : celui de la session, sinon celui du stockage. */
export function readScriptPath(sceneId: string): ScriptStep[] {
  return useScriptPathStore.getState().paths[normalizeDialogueFilenameKey(sceneId)] ?? readStored(sceneId)
}

/** {@link readScriptPath} pour un abonné hors rendu, rappelé à chaque écriture : le stockage n'est lu qu'une fois. */
export function scriptPathReader(sceneId: string): () => ScriptStep[] {
  const key = normalizeDialogueFilenameKey(sceneId)
  let stored: ScriptStep[] | null = null
  return () => useScriptPathStore.getState().paths[key] ?? (stored ??= readStored(sceneId))
}

/** Chemin gardé de la scène, réactif : celui de la session, sinon celui du stockage. */
export function useScriptPath(sceneId: string | null): ScriptStep[] {
  const key = sceneId ? normalizeDialogueFilenameKey(sceneId) : ''
  const path = useScriptPathStore((state) => (key ? state.paths[key] : undefined))
  const stored = useMemo(() => (sceneId ? readStored(sceneId) : EMPTY), [sceneId])
  if (!sceneId) return EMPTY
  return path ?? stored
}
