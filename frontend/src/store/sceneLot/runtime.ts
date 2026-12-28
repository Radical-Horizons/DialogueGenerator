/**
 * Ce que le lot suit hors de son état affiché : demandes en vol, suites réclamées, résultats déjà
 * traités. Un seul propriétaire, remis à zéro par `useSceneLotStore.reset()`.
 */
import type { LotSlot } from './state'

/** Suites d'un lancement ou d'une reprise sans réponse du serveur : le lot va les écrire. */
export interface LotClaim {
  dialogueId: string
  slots: LotSlot[]
}

/** Lecture du lot d'une scène ; `done` se résout une fois le lot connu, ou la lecture abandonnée. */
export interface LotReading {
  dialogueId: string
  done: Promise<void>
}

export function createLotRuntime() {
  return {
    /** Numéros de la dernière demande : une réponse plus ancienne ne touche plus au store. */
    previewSeq: 0,
    followSeq: 0,
    launchSeq: 0,
    claims: new Set<LotClaim>(),
    /** Lot pas encore lu : on ne sait pas quelles suites il va écrire. */
    reading: null as LotReading | null,
    /** Résultats déjà traités (`job|emplacement`) : posés, ou refusés pour une raison durable. */
    handled: new Set<string>(),
    /** Lots dont l'état d'avant la première pose est déjà gardé (10.5) : un lot repris ne le refait pas. */
    versionKept: new Map<string, boolean>(),
    /** Lot en cours dont la fin n'est pas encore annoncée. */
    runningJobId: null as string | null,
    /** Les poses se suivent, jamais deux à la fois. */
    applyChain: Promise.resolve(),
    /** À appeler une fois le lot dans le store, jamais avant : les générations retenues partent aussitôt. */
    startReading(dialogueId: string): () => void {
      let resolve = () => {}
      const reading: LotReading = { dialogueId, done: new Promise((ok) => (resolve = ok)) }
      this.reading = reading
      return () => {
        if (this.reading === reading) this.reading = null
        resolve()
      }
    },
    /** Scène quittée : aperçu, suivi et lancement en vol n'écrivent plus rien. */
    leaveScene(): void {
      this.previewSeq += 1
      this.followSeq += 1
      this.launchSeq += 1
      this.runningJobId = null
    },
    reset(): void {
      this.leaveScene()
      this.claims.clear()
      this.reading = null
      this.handled.clear()
      this.versionKept.clear()
      this.applyChain = Promise.resolve()
    },
  }
}

export type LotRuntime = ReturnType<typeof createLotRuntime>
