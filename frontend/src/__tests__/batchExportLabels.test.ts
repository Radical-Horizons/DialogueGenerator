/**
 * Story 5.2 — libellés de l'export batch.
 */
import { describe, it, expect } from 'vitest'
import { formatBatchExportProgress, formatBatchExportSummary } from '../utils/batchExportLabels'

describe('batchExportLabels', () => {
  it('formatBatchExportProgress affiche current/total', () => {
    expect(formatBatchExportProgress(1, 3)).toBe('Export batch : 1/3 dialogues')
  })

  it('formatBatchExportSummary inclut échecs et annulation', () => {
    expect(formatBatchExportSummary(2, 1, false)).toBe(
      'Export batch terminé : 2 dialogues prêts à télécharger. 1 scène refusée : voir la liste.',
    )
    expect(formatBatchExportSummary(2, 0, true)).toBe(
      "Export batch annulé : 2 dialogues prêts avant l'arrêt",
    )
  })
})
