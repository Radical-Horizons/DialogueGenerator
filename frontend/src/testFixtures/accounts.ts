import { useAuthStore } from '../store/authStore'

/** Ouvre la session d'un compte dans le store : l'écran montre ce que ce rôle peut faire. */
export function signInAs(role: 'writer' | 'admin', is_active = true): void {
  useAuthStore.setState({ isAuthenticated: true, user: { id: '1', username: 'marc', role, is_active } })
}

export function signOut(): void {
  useAuthStore.setState({ isAuthenticated: false, user: null })
}
