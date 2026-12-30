/**
 * Libellés FR des panneaux d'usage du contexte (tiroir Contexte, FR17) : types de fiche, titre de réplique, date.
 */
import type { Node } from 'reactflow'
import { textCardLabel } from './textCardLayout'

const ENTITY_TYPE_LABELS: Record<string, string> = {
  characters: 'Personnages',
  locations: 'Lieux',
  regions: 'Lieux',
  themes: 'Thèmes',
  items: 'Objets',
  species: 'Espèces',
  communities: 'Communautés',
  other: 'Contexte',
}

/**
 * @param entityType - Clé API (ex. ``characters``).
 * @returns Libellé utilisateur ou la clé si inconnue.
 */
export function labelForEntityType(entityType: string): string {
  return ENTITY_TYPE_LABELS[entityType] ?? entityType
}

/** Titre d'une réplique de la scène ouverte ; un historique peut en citer une qui n'y est plus. */
export function replyTitleOf(nodes: readonly Node[], nodeId: string | null | undefined): string {
  const node = nodeId ? nodes.find(({ id }) => id === nodeId) : undefined
  return node ? textCardLabel(node) : 'Réplique supprimée'
}

/** « 01/01/2020 11:00 », heure du poste. */
export function formatUsageDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const day = date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })
  return `${day} ${date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
}
