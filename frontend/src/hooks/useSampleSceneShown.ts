import { useSampleSceneStore } from '../store/sampleSceneStore'

/**
 * L'exemple se montre-t-il à l'Accueil ? L'invité n'a pas de réglages : le choix laissé sur ce poste
 * par un compte ne le concerne pas.
 */
export function useSampleSceneShown(canWrite: boolean): boolean {
  const hidden = useSampleSceneStore((s) => s.hidden)
  return !(hidden && canWrite)
}
