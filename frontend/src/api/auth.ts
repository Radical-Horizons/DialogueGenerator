/**
 * API client pour l'authentification.
 */
import apiClient from './client'
import type { LoginRequest, TokenResponse, UserResponse } from '../types/api'
import { ACCESS_TOKEN_KEY } from '../utils/accessToken'
import { safeStorage } from '../utils/safeStorage'

/**
 * Connexion utilisateur.
 */
export async function login(credentials: LoginRequest): Promise<TokenResponse> {
  const response = await apiClient.post<TokenResponse>('/api/v1/auth/login', credentials)
  const { access_token } = response.data
  
  // Stocker le token
  safeStorage.setItem(ACCESS_TOKEN_KEY, access_token)
  
  return response.data
}

/**
 * Session invité (démo lecture seule, sans compte SQLite).
 */
export async function loginAsGuest(): Promise<TokenResponse> {
  const response = await apiClient.post<TokenResponse>('/api/v1/auth/guest')
  const { access_token } = response.data
  safeStorage.setItem(ACCESS_TOKEN_KEY, access_token)
  return response.data
}

/** Ferme toutes les sessions du compte, celle-ci comprise. */
export async function logoutEverywhere(): Promise<void> {
  await apiClient.post('/api/v1/auth/logout-everywhere')
}

/** Déconnexion de cet appareil. */
export async function logout(): Promise<void> {
  await apiClient.post('/api/v1/auth/logout')
  safeStorage.removeItem(ACCESS_TOKEN_KEY)
  safeStorage.removeItem('refresh_token')
}

/**
 * Rafraîchir le token d'accès via le cookie httpOnly ``refresh_token``.
 * Utilisé au boot (access JWT expiré) et par l'intercepteur axios sur 401.
 */
export async function refreshToken(): Promise<TokenResponse> {
  // Body vide, le cookie refresh_token est envoyé automatiquement avec withCredentials
  const response = await apiClient.post<TokenResponse>('/api/v1/auth/refresh', {})
  
  const { access_token } = response.data
  safeStorage.setItem(ACCESS_TOKEN_KEY, access_token)
  
  return response.data
}

/**
 * Récupérer les informations de l'utilisateur courant.
 */
export async function getCurrentUser(): Promise<UserResponse> {
  const response = await apiClient.get<UserResponse>('/api/v1/auth/me')
  return response.data
}

export interface ChangePasswordRequest {
  current_password: string
  new_password: string
}

/**
 * Change le mot de passe du compte connecté (admin / writer).
 *
 * Le serveur révoque tous les jetons du compte et en rend de nouveaux : l'access ici,
 * le refresh dans le cookie. Sans cette prise en compte, l'auteur serait déconnecté.
 */
export async function changePassword(payload: ChangePasswordRequest): Promise<void> {
  const response = await apiClient.post<TokenResponse>('/api/v1/auth/me/password', payload)
  safeStorage.setItem(ACCESS_TOKEN_KEY, response.data.access_token)
}

