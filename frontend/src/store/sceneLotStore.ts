/**
 * Lot par emplacement de la scène ouverte (story 20.12 lot B) : réglage du tiroir, aperçu
 * serveur (aucun appel LLM), lancement, suivi par sondage et pose des résultats au fil de l'eau.
 *
 * Le serveur n'écrit jamais le document : chaque résultat `ok` est posé ici par
 * `writeSlotStore.applyLotArrival` (À VALIDER, une étape d'undo, option et provenance), une seule
 * fois, et seulement dans le dialogue du lot, ouvert. À l'ouverture d'une scène,
 * `resumeForDialogue` relit son lot, pose ce qui attend et reprend le suivi.
 *
 * Lot C : revue en série. La file se dérive du job et des nœuds (`lotReviewQueue`) ; le store ne
 * garde que l'ouverture, la ligne courante (clé d'emplacement) et les rejets de la session.
 *
 * Ce fichier réunit les modules de `sceneLot/`, chacun chargé d'une chose : réglage et aperçu
 * (`preview`), départs et arrêts (`launches`), suivi (`following`), pose des résultats (`arrivals`),
 * refus faits aux emplacements isolés (`slotGuard`).
 */
import { create } from 'zustand'
import { lotPhase, lotReviewQueue, nextPending, nodeStatusMap } from '../utils/sceneLotModel'
import { useDrawerStore } from './drawerStore'
import { useGraphStore } from './graphStore'
import { createFollowing } from './sceneLot/following'
import { createLaunches } from './sceneLot/launches'
import { createPreview, isSettingUp } from './sceneLot/preview'
import { createLotRuntime } from './sceneLot/runtime'
import { clearRefusals, LOT_WILL_WRITE_MESSAGE, slotRefusal } from './sceneLot/slotGuard'
import { initialLot, isLive, type SceneLotState } from './sceneLot/state'
import { busySlotRefs, registerLotSlotGuard, useWriteSlotStore } from './writeSlotStore'

const runtime = createLotRuntime()

export const useSceneLotStore = create<SceneLotState>((set, get, store) => {
  const { adopt, resumeForDialogue } = createFollowing(store, runtime)
  return {
    ...initialLot(),
    ...createPreview(store, runtime),
    ...createLaunches(store, runtime, adopt),
    resumeForDialogue,

    setMarksVisible: (marksVisible) => set({ marksVisible }),

    openReview: () => {
      const { job, readOnly, reviewRejected } = get()
      if (!job || readOnly) return
      const queue = lotReviewQueue(job, nodeStatusMap(useGraphStore.getState().nodes), reviewRejected)
      const first = nextPending(queue, -1, 1)
      useDrawerStore.getState().closeDrawer()
      set({ reviewOpen: true, reviewCurrent: first < 0 ? null : queue[first].slot.key })
    },
    closeReview: () => set({ reviewOpen: false }),
    setReviewCurrent: (reviewCurrent) => set({ reviewCurrent }),
    markReviewRejected: (slotKey) => set((state) => ({ reviewRejected: new Set(state.reviewRejected).add(slotKey) })),

    reset: () => {
      runtime.reset()
      set(initialLot())
    },
  }
})

registerLotSlotGuard({
  refusal: (slot) => slotRefusal(runtime, useSceneLotStore.getState().job, slot),
  reading: (dialogueId) => (runtime.reading?.dialogueId === dialogueId ? runtime.reading.done : null),
})

// Lot fini ou interrompu : ses refus d'emplacement ne valent plus.
useSceneLotStore.subscribe((state, previous) => {
  if (state.job === previous.job || isLive(state.job)) return
  clearRefusals(LOT_WILL_WRITE_MESSAGE)
})

// Tiroir ouvert : il remplace la revue (board `Lot`) et relit ce que le lot peut écrire.
useDrawerStore.subscribe((state, previous) => {
  if (state.open === previous.open || state.open?.kind !== 'lot') return
  useSceneLotStore.setState({ launchError: null, reviewOpen: false })
  const { job, refreshPreview } = useSceneLotStore.getState()
  if (lotPhase(job) === 'setup') void refreshPreview()
})

// Tiroir en réglage : une génération isolée qui part ou finit change ce que le lot peut écrire.
let busySignature = '[]'
useWriteSlotStore.subscribe((state, previous) => {
  if (state.generations === previous.generations) return
  const { dialogueId, refreshPreview } = useSceneLotStore.getState()
  const signature = JSON.stringify(dialogueId ? busySlotRefs(dialogueId) : [])
  if (signature === busySignature) return
  busySignature = signature
  if (isSettingUp(useSceneLotStore)) void refreshPreview()
})
