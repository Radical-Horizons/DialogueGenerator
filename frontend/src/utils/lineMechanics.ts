/** Mécaniques d'une réplique (ENTRÉE, POSE) lues sur ses données, communes à la carte et à la comparaison. */

export const LINE_ENTRY_ALWAYS = 'toujours atteignable'

/** Flag posé par la réplique, tel que le store le garde. */
export const lineFlagOf = (data: Record<string, unknown> | undefined): string => {
  const flag = (data?.consequences as { flag?: unknown } | undefined)?.flag
  return typeof flag === 'string' ? flag : ''
}
