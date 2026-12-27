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

export function createLotRuntime() {
  return {
    /** Numéros de la dernière demande : une réponse plus ancienne ne touche plus au store. */
    previewSeq: 0,
    followSeq: 0,
    launchSeq: 0,
    claims: new Set<LotClaim>(),
    /** Scène dont le lot n'est pas encore lu : on ne sait pas quelles suites il va écrire. */
    readingLotOf: null as string | null,
    /** Résultats déjà traités (`job|emplacement`) : posés, ou refusés pour une raison durable. */
    handled: new Set<string>(),
    /** Lots dont l'état d'avant la première pose est déjà gardé (10.5) : un lot repris ne le refait pas. */
    versionKept: new Map<string, boolean>(),
    /** Les poses se suivent, jamais deux à la fois. */
    applyChain: Promise.resolve(),
    /** Scène quittée : aperçu, suivi et lancement en vol n'écrivent plus rien. */
    leaveScene(): void {
      this.previewSeq += 1
      this.followSeq += 1
      this.launchSeq += 1
    },
    reset(): void {
      this.leaveScene()
      this.claims.clear()
      this.readingLotOf = null
      this.handled.clear()
      this.versionKept.clear()
      this.applyChain = Promise.resolve()
    },
  }
}

export type LotRuntime = ReturnType<typeof createLotRuntime>
