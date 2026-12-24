import { formatCost } from './formatCurrency'

/**
 * Coût LLM d'un dialogue, en euros (champs `*_cost_eur`) : « 8,20 € », « 0,0042 € ».
 * Même devise pour le total et le coût par nœud — plus de centimes « ¢ ».
 */
export function formatCostEur(costEur: number | null | undefined): string {
  return formatCost(costEur, 'EUR')
}
