/** Bilans des lots (génération depuis la sélection, vérification de l'export), dits en toast et en fenêtre. */
import type { BatchGenerateReport } from '../api/batchNodeGeneration'
import type { BatchValidateReport } from '../api/batchValidation'
import { countLabel } from './countLabel'

/** `6 répliques générées depuis 3 répliques de départ`. */
export function generatedLotSummary(report: Pick<BatchGenerateReport, 'total_nodes_generated' | 'ok_count'>): string {
  return `${countLabel(report.total_nodes_generated, 'réplique générée', 'répliques générées')} depuis ${countLabel(report.ok_count, 'réplique')} de départ`
}

export const EXPORT_CHECK_CANCELLED = 'Vérification de l’export Unity annulée'

/** `Export Unity : 3 scènes conformes, 1 à corriger`. */
export function batchValidationSummary(report: Pick<BatchValidateReport, 'valid_count' | 'invalid_count'>): string {
  return `Export Unity : ${countLabel(report.valid_count, 'scène conforme', 'scènes conformes')}, ${report.invalid_count} à corriger`
}
