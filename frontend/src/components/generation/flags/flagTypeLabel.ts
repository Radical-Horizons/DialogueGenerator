/** Types de flag en clair, tels que les nomme l'aide ; un type inconnu garde son nom du catalogue. */
const FLAG_TYPE_LABELS: Record<string, string> = { bool: 'vrai/faux', enum: 'états' }

export function flagTypeLabel(type: string): string {
  return FLAG_TYPE_LABELS[type] ?? type
}
