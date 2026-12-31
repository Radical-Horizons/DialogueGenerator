/**
 * Story 5.2 — libellés de l'export en lot.
 */
import { describe, it, expect } from 'vitest'
import { formatBatchExportProgress, formatBatchExportSummary } from '../utils/batchExportLabels'

describe('batchExportLabels', () => {
  it('formatBatchExportProgress affiche current/total', () => {
    expect(formatBatchExportProgress(1, 3)).toBe('Export en lot : 1/3 scènes')
  })

  it('formatBatchExportSummary inclut échecs et annulation', () => {
    expect(formatBatchExportSummary(2, 1, false)).toBe(
      'Export en lot terminé : 2 scènes prêtes à télécharger. 1 scène refusée : voir la liste.',
    )
    expect(formatBatchExportSummary(2, 0, true)).toBe(
      "Export en lot annulé : 2 scènes prêtes avant l'arrêt",
    )
  })
})
