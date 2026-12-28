/** Libellés de l'export batch Unity (Story 5.2). */

/** Libellé résumé export batch terminé (AC #3). */
export function formatBatchExportSummary(
  exportedCount: number,
  failedCount: number,
  cancelled: boolean,
): string {
  if (cancelled) {
    return `Export batch annulé : ${readyBeforeStopLabel(exportedCount)}`
  }
  const failurePart =
    failedCount > 0
      ? `. ${failedCount} scène${failedCount !== 1 ? 's' : ''} refusée${failedCount !== 1 ? 's' : ''} : voir la liste.`
      : ''
  return `Export batch terminé : ${exportedCount} dialogue${exportedCount !== 1 ? 's' : ''} prêt${exportedCount !== 1 ? 's' : ''} à télécharger${failurePart}`
}

/** Scènes déjà prêtes quand une panne arrête le lot ; elles restent au bilan du réessai. */
export function readyBeforeStopLabel(exportedCount: number): string {
  return `${exportedCount} dialogue${exportedCount !== 1 ? 's' : ''} prêt${exportedCount !== 1 ? 's' : ''} avant l'arrêt`
}

/** Libellé progression export batch (AC #1). */
export function formatBatchExportProgress(current: number, total: number): string {
  return `Export batch : ${current}/${total} dialogue${total !== 1 ? 's' : ''}`
}
