/** État du serveur, route publique : ce qui manque, en phrases prêtes à lire. */
import apiClient from './client'

export const SERVER_HEALTH_QUERY_KEY = ['server-health'] as const

export async function getServerProblems(): Promise<string[]> {
  const response = await apiClient.get<{ reasons?: string[] }>('/api/v1/healthcheck', {
    // 503 : serveur en panne partielle, le corps en donne les raisons.
    validateStatus: (status) => status === 200 || status === 503,
  })
  return response.data.reasons ?? []
}
