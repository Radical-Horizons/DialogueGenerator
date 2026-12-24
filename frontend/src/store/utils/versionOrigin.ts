/**
 * État à garder comme version de la scène (story 10.5) : le serveur garde ce qu'un enregistrement
 * remplace. Avant un lot ou un renommage, ce qui attend part donc d'abord ; l'appelant revoit ensuite
 * sa cible (la scène a pu changer), puis marque (`markVersionOrigin`) dans la foulée de son
 * premier changement réel, sans rien attendre entre les deux.
 */
import { useGraphStore } from '../graphStore'
import { openDialogueId } from './dialogueOrigin'
import { saveGraphBeforeLeaving } from './saveGraphBeforeLeaving'

/** Un enregistrement impossible n'empêche rien : un texte payé se pose quand même. */
export async function savePendingEdits(): Promise<void> {
  const state = useGraphStore.getState()
  if (!openDialogueId(state) || state.canEditDocument === false) return
  try {
    if (state.hasUnsavedChanges || state.isSaving) await saveGraphBeforeLeaving()
  } catch (error) {
    console.warn('Saisie en attente non enregistrée avant la version de la scène :', error)
  }
}
