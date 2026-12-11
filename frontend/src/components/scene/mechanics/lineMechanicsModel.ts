/**
 * Boutons qui ouvrent le popover « Mécaniques de la réplique » (story 20.9 lot B) : COND. dans la
 * rangée d'id, ENTRÉE et POSE dans le pied de la carte technique.
 */
export const LINE_MECHANICS_ANCHOR = {
  condition: 'line-condition',
  entry: 'line-entry',
  flag: 'line-flag',
} as const

export type LineMechanicsAnchor = (typeof LINE_MECHANICS_ANCHOR)[keyof typeof LINE_MECHANICS_ANCHOR]

export const LINE_ENTRY_ALWAYS = 'toujours atteignable'
export const FLAG_PLACEHOLDER = 'FLAG_EN_MAJUSCULES'

/** Flag posé par la réplique, tel que le store le garde. */
export const lineFlagOf = (data: Record<string, unknown> | undefined): string => {
  const flag = (data?.consequences as { flag?: unknown } | undefined)?.flag
  return typeof flag === 'string' ? flag : ''
}
