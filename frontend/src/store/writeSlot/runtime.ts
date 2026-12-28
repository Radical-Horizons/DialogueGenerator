/**
 * Ce que les emplacements suivent hors de leur état affiché : flux ouverts, groupes « 4 ISSUES »,
 * texte en train d'être posé, avertissement de budget, garde du lot. Un seul propriétaire, remis à
 * zéro par `useWriteSlotStore.reset()`, sauf la garde du lot et la suite des identifiants (voir `reset`).
 */
import type { TestOutcomeHandle } from '../../utils/graphEdgeBuilders'
import type { JobStream } from './jobStream'
import type { SlotIdentity } from './model'

/** « 4 ISSUES » : les jobs d'un même groupe, qui gardent ensemble une version de la scène (10.5). */
export interface SlotGroup {
  kept: boolean
  saving: Promise<void> | null
  /** « Génération en cours » est dit pour le groupe entier. */
  announced?: boolean
}

/** Groupe dont le premier job se crée encore : ses issues vont partir. */
export interface StartingGroup {
  dialogueId: string
  parentNodeId: string
  choiceKey: string
  outcomes: TestOutcomeHandle[]
}

export interface LotSlotGuard {
  /** Raison de refuser une génération isolée, si le lot en cours doit encore écrire cette suite. */
  refusal: (slot: SlotIdentity) => string | null
  /** Lecture en cours du lot de ce dialogue : jusqu'à sa fin, `refusal` ne sait pas répondre. */
  reading: (dialogueId: string) => Promise<void> | null
}

export function createSlotRuntime() {
  const streams = new Map<string, JobStream>()
  const groups = new Map<number, SlotGroup>()
  const startingGroups = new Map<string, StartingGroup>()
  const placing = new Set<string>()
  const relaunching = new Set<string>()
  let runId = 0

  const closeStream = (key: string): void => {
    streams.get(key)?.close()
    streams.delete(key)
  }

  return {
    /** Groupe d'un job, par `runId` : il sert encore quand son texte est gardé après coup. */
    groups,
    startingGroups,
    /** Emplacements dont le texte est en train d'être posé : leur cible change parce qu'on la remplit. */
    placing,
    /** Emplacements relancés seuls (job oublié du serveur) : leur début est déjà annoncé. */
    relaunching,
    /** Dernier avertissement « Budget atteint à … ». */
    budgetWarnedAt: Number.NEGATIVE_INFINITY,
    budgetRequest: null as Promise<void> | null,
    lotGuard: { refusal: () => null, reading: () => null } as LotSlotGuard,
    nextRunId: (): number => {
      runId += 1
      return runId
    },
    /** Un emplacement ne suit qu'un flux. */
    setStream: (key: string, open: () => JobStream): void => {
      closeStream(key)
      streams.set(key, open())
    },
    closeStream,
    /**
     * `runId` continue de monter : une réponse partie avant ne doit retrouver aucune génération. La
     * garde du lot reste : `sceneLotStore` la pose une fois, à son chargement.
     */
    reset(): void {
      for (const key of [...streams.keys()]) closeStream(key)
      groups.clear()
      startingGroups.clear()
      placing.clear()
      relaunching.clear()
      this.budgetWarnedAt = Number.NEGATIVE_INFINITY
      this.budgetRequest = null
    },
  }
}

export type SlotRuntime = ReturnType<typeof createSlotRuntime>
