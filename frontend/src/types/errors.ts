/**
 * Types pour la gestion des erreurs API.
 */
import type { AxiosError } from 'axios'

/**
 * Messages utilisateur pour codes API connus (éviter le jargon technique).
 */
const USER_FACING_API_CODES: Record<string, string> = {
  canonical_revision_required:
    'Un dialogue avec ce nom existe déjà. La sauvegarde va proposer un nom libre (ex. _2).',
  dialogue_access_denied:
    'Vous n’avez pas la permission de modifier ce dialogue.',
}

/**
 * Structure d'erreur API standard.
 */
export interface APIErrorResponse {
  error?: {
    message?: string
    details?: unknown
    code?: string
    request_id?: string
  }
}

/**
 * Type d'erreur API avec réponse.
 */
export type APIError = AxiosError<APIErrorResponse>

/**
 * Extrait le message d'erreur d'une erreur API avec détails si disponibles.
 * 
 * Améliore l'affichage des erreurs de validation backend (ValidationException)
 * et des erreurs réseau (backend inaccessible).
 *
 * @param fallback - Ce qui a échoué, dit quand l'erreur n'apprend rien à l'auteur : aucun message
 *   du serveur, ou le texte brut d'axios (« Request failed with status code 502 »).
 */
export function getErrorMessage(error: unknown, fallback = 'Une erreur est survenue'): string {
  if (error && typeof error === 'object') {
    const maybe = error as { code?: string; message?: string }
    if (maybe.code === 'ECONNABORTED') {
      return 'Délai d’attente dépassé. La requête a pris trop de temps (sauvegarde volumineuse ou serveur occupé) — réessayez dans un instant.'
    }
    const rawMsg = typeof maybe.message === 'string' ? maybe.message : ''
    if (/timeout of \d+ms exceeded/i.test(rawMsg)) {
      return 'Délai d’attente dépassé. La requête a pris trop de temps (sauvegarde volumineuse ou serveur occupé) — réessayez dans un instant.'
    }
  }
  if (error && typeof error === 'object' && 'response' in error) {
    const axiosError = error as APIError & { code?: string }
    const errorData = axiosError.response?.data?.error
    
    // Gérer les erreurs réseau (backend inaccessible, timeout, etc.)
    if (axiosError.code === 'ERR_NETWORK' || axiosError.code === 'ECONNREFUSED' || axiosError.code === 'ETIMEDOUT') {
      return 'Impossible de se connecter au serveur. Vérifiez que le backend est démarré et accessible.'
    }
    
    const rawData = axiosError.response?.data as Record<string, unknown> | undefined
    const detail = rawData?.detail
    if (detail !== undefined && detail !== null && !errorData) {
      if (typeof detail === 'string') {
        return detail
      }
      if (Array.isArray(detail)) {
        const parts = detail
          .map((item: unknown) =>
            typeof item === 'object' && item !== null && 'msg' in item
              ? String((item as { msg: unknown }).msg)
              : String(item)
          )
          .filter(Boolean)
        if (parts.length > 0) {
          return parts.join('\n')
        }
      }
      if (typeof detail === 'object' && !Array.isArray(detail)) {
        const detailObj = detail as { code?: unknown; message?: unknown }
        const code = typeof detailObj.code === 'string' ? detailObj.code : undefined
        const mapped = code ? USER_FACING_API_CODES[code] : undefined
        if (mapped) {
          return mapped
        }
        if (typeof detailObj.message === 'string' && detailObj.message.trim()) {
          return detailObj.message
        }
      }
    }
    const flatMessage = typeof rawData?.message === 'string' ? rawData.message : null
    const validationReport = rawData?.validationReport
    if (flatMessage && Array.isArray(validationReport)) {
      const lines = (validationReport as { message?: string }[])
        .map((row) => row.message)
        .filter((m): m is string => typeof m === 'string' && m.length > 0)
      if (lines.length > 0) {
        return `${flatMessage}\n\n${lines.slice(0, 5).join('\n')}`
      }
      return flatMessage
    }
    if (flatMessage && !errorData) {
      return flatMessage
    }

    if (errorData) {
      let message = errorData.message || axiosError.message || 'Une erreur est survenue'
      if (errorData.code && USER_FACING_API_CODES[errorData.code]) {
        return USER_FACING_API_CODES[errorData.code]
      }
      
      // Parser les erreurs de validation (ValidationException)
      if (errorData.details) {
        const details = errorData.details as Record<string, unknown>
        
        // Champs Pydantic (ex. llm_model_identifier, max_completion_tokens) — visible aussi en prod
        const fieldLines = Object.entries(details)
          .filter(([key, value]) => (
            key !== 'validation_errors'
            && key !== 'error_type'
            && key !== 'error'
            && key !== 'detail'
            && typeof value === 'string'
            && value.length > 0
          ))
          .map(([key, value]) => `${key}: ${value}`)
        if (fieldLines.length > 0) {
          message += `\n\n${fieldLines.slice(0, 4).join('\n')}`
        }
        
        // Si c'est une erreur de validation Unity, afficher les erreurs de validation
        if (details.validation_errors && Array.isArray(details.validation_errors)) {
          const validationErrors = details.validation_errors as string[]
          if (validationErrors.length > 0) {
            // Prendre les 3 premières erreurs pour éviter un message trop long
            const errorsToShow = validationErrors.slice(0, 3)
            message += '\n\nErreurs de validation:'
            errorsToShow.forEach((err, i) => {
              message += `\n${i + 1}. ${err}`
            })
            if (validationErrors.length > 3) {
              message += `\n... et ${validationErrors.length - 3} autre(s) erreur(s)`
            }
          }
        }
        
        // En développement, ajouter des détails supplémentaires
        const isDevelopment = import.meta.env.DEV || import.meta.env.MODE === 'development'
        if (isDevelopment) {
          // Ajouter le type d'erreur si disponible
          if (details.error_type) {
            message += ` [Type: ${details.error_type}]`
          }
          
          // Ajouter le message d'erreur détaillé si disponible et différent
          if (details.error && typeof details.error === 'string' && details.error !== message) {
            const errorDetail = details.error
            // Limiter la longueur pour éviter des messages trop longs
            if (errorDetail.length < 300) {
              message += ` - ${errorDetail}`
            } else {
              message += ` - ${errorDetail.substring(0, 300)}...`
            }
          }
          
          // Ajouter le code d'erreur si disponible
          if (errorData.code) {
            message += ` [Code: ${errorData.code}]`
          }
        }
      }
      
      return message
    }
    
    // Si pas de réponse (erreur réseau sans code spécifique détecté)
    if (!axiosError.response) {
      // Vérifier si le message contient des indices d'erreur réseau
      const message = axiosError.message || ''
      if (message.toLowerCase().includes('network') || message.toLowerCase().includes('connection')) {
        return 'Erreur de connexion au serveur. Vérifiez que le backend est démarré et accessible.'
      }
    }
    
    if (axiosError.response) return `${fallback} (erreur ${axiosError.response.status})`
    return axiosError.message || fallback
  }
  if (error instanceof Error) {
    // Vérifier aussi pour les erreurs Error simples
    const message = error.message || ''
    if (message.toLowerCase().includes('network') || message.toLowerCase().includes('connection')) {
      return 'Erreur de connexion au serveur. Vérifiez que le backend est démarré et accessible.'
    }
    return error.message || fallback
  }
  return fallback
}



