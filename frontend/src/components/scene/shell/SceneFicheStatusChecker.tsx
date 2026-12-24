/**
 * Contrôle des fiches choisies tant qu'une scène est ouverte (story 15.6). Composant sans rendu :
 * la fiche de scène change à chaque frappe du brief, l'enveloppe n'a pas à se redessiner avec elle.
 */
import { useSceneFicheChecks } from '../../../hooks/useSceneFicheStatus'

export function SceneFicheStatusChecker() {
  useSceneFicheChecks()
  return null
}
