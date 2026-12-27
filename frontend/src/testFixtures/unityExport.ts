/** Rendu d'export et verdict de schéma, tels que l'API les rend. */
import type { ExportPreviewResponse, ValidateSchemaResponse } from '../types/graph'

export const CONFORMING: ValidateSchemaResponse = {
  is_valid: true,
  errors: [],
  error_count: 0,
  warnings: [],
  structured_errors: [],
}

export function refusal(...errors: string[]): ValidateSchemaResponse {
  return { ...CONFORMING, is_valid: false, errors, error_count: errors.length }
}

export function renderedExport(overrides: Partial<ExportPreviewResponse> = {}): ExportPreviewResponse {
  return {
    json_content: '{"schemaVersion":"1.2.0","nodes":[{"id":"START","line":"rendu serveur"}]}',
    size_bytes: 74,
    node_count: 1,
    filename: 'scene_a.json',
    validation: CONFORMING,
    ...overrides,
  }
}
