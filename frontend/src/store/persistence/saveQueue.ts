/** Un enregistrement à la fois : deux envois croisés partiraient de la même révision. */
import type { SaveOutcome } from '../../types/graph'
import type { GraphStore } from '../types/graphState'
import { performSave } from './performSave'
import { revisionsAfterFlight } from './revisionsInFlight'

/** Enregistrements en cours ou en attente ; `null` : aucun. */
let queue: Promise<void> | null = null

export function saveInTurn(store: GraphStore, keepalive: boolean): Promise<SaveOutcome> {
  const previous = queue
  let operation: Promise<SaveOutcome>
  if (!previous) {
    operation = performSave(store, keepalive)
  } else if (keepalive) {
    // En quittant la page, rien ne s'exécutera après la sauvegarde en vol : on part tout de suite,
    // sur les révisions qu'elle produira.
    operation = performSave(store, true, revisionsAfterFlight(store.getState()))
  } else {
    operation = previous.then(() => performSave(store, false))
  }
  const tail = Promise.all([previous, operation]).then(
    () => undefined,
    () => undefined,
  )
  queue = tail
  void tail.then(() => {
    if (queue === tail) queue = null
  })
  return operation
}
