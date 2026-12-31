/** Nombre suivi du mot accordé : `1 réplique`, `3 répliques`, `0 réplique`. */
export function countLabel(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count > 1 ? many : one}`
}
