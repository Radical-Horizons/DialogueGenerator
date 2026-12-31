/** Libellés de l'export en lot vers Unity (Story 5.2). */
import { countLabel } from './countLabel'

const readyScenes = (count: number) => countLabel(count, 'scène prête', 'scènes prêtes')

/** Libellé résumé de l'export en lot terminé (AC #3). */
export function formatBatchExportSummary(
  exportedCount: number,
  failedCount: number,
  cancelled: boolean,
): string {
  if (cancelled) {
    return `Export en lot annulé : ${readyBeforeStopLabel(exportedCount)}`
  }
  const failurePart =
    failedCount > 0
      ? `. ${countLabel(failedCount, 'scène refusée', 'scènes refusées')} : voir la liste.`
      : ''
  return `Export en lot terminé : ${readyScenes(exportedCount)} à télécharger${failurePart}`
}

/** Scènes déjà prêtes quand une panne arrête le lot ; elles restent au bilan du réessai. */
export function readyBeforeStopLabel(exportedCount: number): string {
  return `${readyScenes(exportedCount)} avant l'arrêt`
}

/** Libellé progression de l'export en lot (AC #1). */
export function formatBatchExportProgress(current: number, total: number): string {
  return `Export en lot : ${current}/${countLabel(total, 'scène')}`
}
