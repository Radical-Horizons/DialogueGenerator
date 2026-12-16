/**
 * Santé de la scène (story 20.14, board `Problemes`) : textes du popover tirés des diagnostics
 * continus (`utils/sceneDiagnostics.ts`). La validation serveur du graphe (`validateGraph`,
 * `GraphHealthBadge` de la section Graphe de `/`) n'y entre plus.
 */
import type { SceneDiagnostics } from '../../../utils/sceneDiagnostics'
import { warningCount } from '../../../utils/sceneDiagnostics'
import type { ExportCheck } from '../../../store/sceneDiagnosticsStore'

export { sceneHealthStatus, type SceneHealthTone } from '../../../utils/sceneDiagnostics'

export const SCENE_HEALTH_EMPTY_TEXT =
  "Aucun problème. Les erreurs et les avertissements de la scène s'afficheront ici, chacun avec un lien vers sa réplique."

const count = (n: number, word: string) => `${n.toLocaleString('fr-FR')} ${word}${n > 1 ? 's' : ''}`

/** Résumé du popover : la branche commune n'est pas calculée. */
export function sceneHealthSummary(diagnostics: SceneDiagnostics): { errors: string; warnings: string } | null {
  const errors = diagnostics.errors.length
  const warnings = warningCount(diagnostics)
  if (errors === 0 && warnings === 0) return null
  return {
    errors:
      errors > 0
        ? `${count(errors, 'erreur')} ; seule la validation du schéma bloque l'export Unity.`
        : "Aucune erreur ; seule la validation du schéma bloque l'export Unity.",
    warnings:
      warnings > 0 ? `${count(warnings, 'avertissement')} ${warnings > 1 ? "n'empêchent" : "n'empêche"} rien.` : '',
  }
}

const hhmm = (iso: string) => {
  const date = new Date(iso)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

const staleSuffix = (stale: boolean | undefined) => (stale ? ' · À REVÉRIFIER' : '')

/** Ligne d'état sous « Vérifier l'export Unity ». */
export function exportCheckLine(check: ExportCheck): string {
  switch (check.status) {
    case 'idle':
      return 'EXPORT : VALIDATION STRICTE · NON VÉRIFIÉE'
    case 'running':
      return 'EXPORT : VALIDATION STRICTE · EN COURS…'
    case 'valid':
      return `EXPORT : VALIDATION STRICTE · VALIDE · ${hhmm(check.at)}${staleSuffix(check.stale)}`
    case 'invalid':
      return `EXPORT : VALIDATION STRICTE · ${count(check.errors.length, 'ERREUR').toLocaleUpperCase('fr-FR')} · ${hhmm(check.at)}${staleSuffix(check.stale)}`
    case 'failed':
      return 'EXPORT : VÉRIFICATION IMPOSSIBLE'
  }
}
