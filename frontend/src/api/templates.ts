/**
 * Client API pour les templates custom de génération (Bearer + cookies via apiClient).
 */
import apiClient from './client'
import type {
  ABTestCreateRequest,
  ABTestCreateResponse,
  ABTestHistoryItem,
  ABTestResult,
  PrebuiltTemplate,
  Template,
  TemplateCreate,
  TemplateSuggestion,
  TemplateSuggestionRequest,
  TemplateUpdate,
  TemplateValidationResult,
  TemplateVersionSummary,
  TemplateWriteResponse,
} from '../types/template'

/**
 * Liste tous les templates custom.
 *
 * @returns Tableau de templates
 */
export async function listTemplatesApi(): Promise<Template[]> {
  const { data } = await apiClient.get<Template[]>('/api/v1/templates')
  return data
}

/**
 * Charge un template par UUID.
 *
 * @param id - UUID
 * @returns Template
 */
export async function getTemplateApi(id: string): Promise<Template> {
  const { data } = await apiClient.get<Template>(`/api/v1/templates/${id}`)
  return data
}

/**
 * Crée un template custom.
 *
 * @param body - Données de création (métadonnées + snapshot de configuration)
 * @returns Template créé et warnings GDD
 */
export async function createTemplateApi(body: TemplateCreate): Promise<TemplateWriteResponse> {
  const { data } = await apiClient.post<TemplateWriteResponse>('/api/v1/templates', body)
  return data
}

/**
 * Met à jour un template (même UUID).
 *
 * @param id - UUID
 * @param body - Champs partiels
 * @returns Template persisté et warnings GDD
 */
export async function updateTemplateApi(
  id: string,
  body: TemplateUpdate,
): Promise<TemplateWriteResponse> {
  const { data } = await apiClient.put<TemplateWriteResponse>(`/api/v1/templates/${id}`, body)
  return data
}

/**
 * Supprime un template.
 *
 * @param id - UUID
 */
export async function deleteTemplateApi(id: string): Promise<void> {
  await apiClient.delete(`/api/v1/templates/${id}`)
}

/**
 * Valide les références GDD d’un template (sans muter le JSON).
 *
 * @param id - UUID du template
 * @returns Résultat de validation
 */
export async function validateTemplateApi(id: string): Promise<TemplateValidationResult> {
  const { data } = await apiClient.get<TemplateValidationResult>(
    `/api/v1/templates/${id}/validate`,
  )
  return data
}

/**
 * Liste les templates pré-built Alteir.
 *
 * @returns Catalogue lecture seule
 */
export async function listPrebuiltTemplatesApi(): Promise<PrebuiltTemplate[]> {
  const { data } = await apiClient.get<PrebuiltTemplate[]>('/api/v1/templates/prebuilt')
  return data
}

/**
 * Snapshots d'un template custom.
 */
export async function listTemplateVersionsApi(
  templateId: string,
): Promise<TemplateVersionSummary[]> {
  const { data } = await apiClient.get<TemplateVersionSummary[]>(
    `/api/v1/templates/${templateId}/versions`,
  )
  return data
}

/**
 * Restaure un snapshot.
 */
export async function restoreTemplateVersionApi(
  templateId: string,
  versionId: string,
): Promise<TemplateWriteResponse> {
  const { data } = await apiClient.post<TemplateWriteResponse>(
    `/api/v1/templates/${templateId}/versions/${versionId}/restore`,
  )
  return data
}

/**
 * Lance un test A/B (job 202).
 */
export async function startAbTestApi(body: ABTestCreateRequest): Promise<ABTestCreateResponse> {
  const { data } = await apiClient.post<ABTestCreateResponse>('/api/v1/templates/ab-test', body)
  return data
}

/**
 * Liste l'historique des tests A/B.
 */
export async function listAbTestsApi(): Promise<ABTestHistoryItem[]> {
  const { data } = await apiClient.get<ABTestHistoryItem[]>('/api/v1/templates/ab-test')
  return data
}

/**
 * Charge un test A/B (statut + résultats).
 */
export async function getAbTestApi(testId: string): Promise<ABTestResult> {
  const { data } = await apiClient.get<ABTestResult>(`/api/v1/templates/ab-test/${testId}`)
  return data
}

/**
 * Enregistre un pouce sur une génération.
 */
export async function patchAbTestFeedbackApi(
  testId: string,
  body: { generationId: string; thumb: 'up' | 'down' | 'none' },
): Promise<ABTestResult> {
  const { data } = await apiClient.patch<ABTestResult>(
    `/api/v1/templates/ab-test/${testId}/feedback`,
    body,
  )
  return data
}

/**
 * Relance un test (nouveau run lié au parent).
 */
export async function rerunAbTestApi(testId: string): Promise<ABTestCreateResponse> {
  const { data } = await apiClient.post<ABTestCreateResponse>(
    `/api/v1/templates/ab-test/${testId}/rerun`,
  )
  return data
}

/**
 * Classe les templates lisibles selon le scénario (déterministe).
 */
export async function suggestTemplatesApi(
  body: TemplateSuggestionRequest,
): Promise<TemplateSuggestion[]> {
  const { data } = await apiClient.post<TemplateSuggestion[]>(
    '/api/v1/templates/suggestions',
    body,
  )
  return data
}
