/**
 * Client HTTP pour l'API REST.
 */
import axios, { AxiosInstance, AxiosError, InternalAxiosRequestConfig } from 'axios'
import { useSessionExpiredStore } from '../store/sessionExpiredStore'
import { ACCESS_TOKEN_KEY } from '../utils/accessToken'
import { readJwtPayload } from '../utils/jwt'
import { safeStorage } from '../utils/safeStorage'

// En développement, utiliser le proxy Vite (/api) au lieu de l'URL directe
// En production, utiliser VITE_API_BASE_URL ou des URLs relatives (/api)
// Note: Le proxy Vite redirige /api vers http://localhost:4243 en dev
// En production, Nginx sert le frontend et l'API sur le même domaine, donc on utilise des URLs relatives
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || ''

/**
 * Instance axios configurée pour l'API.
 */
const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000, // défaut rapide ; persistance dialogue → `API_TIMEOUTS.DOCUMENT_IO` dans documents/graph
  withCredentials: true, // Nécessaire pour envoyer/recevoir les cookies (refresh_token)
})

/**
 * Intercepteur pour ajouter le token d'authentification.
 * Si un access_token est présent (login), il est toujours envoyé — y compris en dev,
 * pour le cas où DISABLE_AUTH=false en local. Sans token, le backend avec DISABLE_AUTH=true
 * accepte quand même les routes protégées (utilisateur mock).
 */
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = safeStorage.getItem(ACCESS_TOKEN_KEY)
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error: AxiosError) => {
    return Promise.reject(error)
  }
)

/** Routes qui ouvrent ou ferment une session : leur 401 est une réponse, pas un jeton périmé. */
const SESSION_ROUTES = /\/auth\/(login|guest|refresh|logout)$/

/**
 * Le serveur a refusé la session. Une panne réseau, un 429 ou un 5xx n'en dit rien : la session
 * est gardée, sinon un auteur passerait en lecture seule à chaque redémarrage du serveur.
 */
export function isSessionRefused(error: unknown): boolean {
  const status = (error as AxiosError | null)?.response?.status
  return status === 401 || status === 403
}

/** Renouvellement en cours, partagé par toutes les requêtes parties avec le jeton expiré. */
let renewal: Promise<string> | null = null

/**
 * Nouveau jeton : cookie httpOnly pour un compte, nouvelle session pour un invité (il n'a pas de
 * cookie). Par `axios` nu : l'intercepteur d'`apiClient` relancerait un renouvellement.
 */
function renewAccessToken(expired: string): Promise<string> {
  const route = readJwtPayload(expired)?.role === 'guest' ? 'guest' : 'refresh'
  // Connexion ou déconnexion pendant l'attente : son jeton l'emporte.
  const stillCurrent = () => safeStorage.getItem(ACCESS_TOKEN_KEY) === expired
  renewal ??= axios
    .post<{ access_token: string }>(
      `${API_BASE_URL}/api/v1/auth/${route}`,
      {},
      { timeout: 30000, withCredentials: true }
    )
    .then(({ data }) => {
      if (stillCurrent()) safeStorage.setItem(ACCESS_TOKEN_KEY, data.access_token)
      return data.access_token
    })
    .catch((error: unknown) => {
      if (isSessionRefused(error) && stillCurrent()) {
        safeStorage.removeItem(ACCESS_TOKEN_KEY)
        if (route === 'refresh') useSessionExpiredStore.getState().setExpired(true)
      }
      throw error
    })
    .finally(() => {
      renewal = null
    })
  return renewal
}

/**
 * Un téléchargement (`responseType: 'blob'`) reçoit aussi son refus en blob : relu en JSON, pour que
 * l'auteur lise les erreurs du serveur et pas seulement le code HTTP.
 */
async function readBlobError(error: AxiosError): Promise<void> {
  const { response } = error
  if (!(response?.data instanceof Blob) || !response.data.type.includes('json')) return
  response.data = JSON.parse(await response.data.text())
}

/**
 * Intercepteur pour gérer les erreurs et le renouvellement du jeton.
 */
apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as
      | (InternalAxiosRequestConfig & { _retry?: boolean })
      | undefined
    const token = safeStorage.getItem(ACCESS_TOKEN_KEY)

    if (
      error.response?.status === 401 &&
      originalRequest &&
      token &&
      !SESSION_ROUTES.test(originalRequest.url ?? '')
    ) {
      if (originalRequest._retry) {
        // Un invité dont la session neuve est refusée en rouvrirait une à chaque requête.
        if (readJwtPayload(token)?.role === 'guest') safeStorage.removeItem(ACCESS_TOKEN_KEY)
        return Promise.reject(error)
      }
      originalRequest._retry = true
      // Jeton déjà renouvelé pendant que cette requête était en vol : il suffit de la rejouer.
      const alreadyRenewed = originalRequest.headers?.Authorization !== `Bearer ${token}`
      if (!alreadyRenewed) await renewAccessToken(token)
      return apiClient(originalRequest)
    }

    // Pour les erreurs de connexion (ERR_CONNECTION_REFUSED), logger seulement en dev
    if (error.code === 'ERR_NETWORK' || error.code === 'ECONNREFUSED') {
      if (import.meta.env.DEV) {
        console.warn('[API Client] Erreur de connexion:', error.message)
      }
    }

    await readBlobError(error)
    return Promise.reject(error)
  }
)

export default apiClient

