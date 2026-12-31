/** Sections de l'Administration et lecture du paramètre d'adresse `tab`. */
import { ADMIN_PATH } from '../layout/pagePaths'

export const ADMIN_SECTIONS = [
  { id: 'users', label: 'Utilisateurs', hint: 'Comptes, rôles et quotas mensuels.' },
  { id: 'llm-models', label: 'Modèles LLM', hint: 'Modèles OpenRouter proposés à la génération.' },
  { id: 'audit-logs', label: 'Journaux d’audit', hint: 'Comptes, scènes et partages : qui a fait quoi, et quand.' },
  { id: 'search-index', label: 'Index de recherche', hint: 'Sert à chercher dans le texte des scènes.' },
] as const

export type AdminTabId = (typeof ADMIN_SECTIONS)[number]['id']

export const DEFAULT_ADMIN_TAB: AdminTabId = 'users'

export function resolveAdminTabId(raw: string | null): AdminTabId {
  return ADMIN_SECTIONS.find((section) => section.id === raw)?.id ?? DEFAULT_ADMIN_TAB
}

export function adminHref(id: AdminTabId): string {
  return id === DEFAULT_ADMIN_TAB ? ADMIN_PATH : `${ADMIN_PATH}?${new URLSearchParams({ tab: id }).toString()}`
}
