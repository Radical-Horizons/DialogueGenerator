/**
 * Rend le même objet tant que ses entrées ne changent pas (Story 20.2, prototype de cartes) :
 * React Flow ne redessine alors que les cartes et les liens réellement modifiés.
 */
export type ReuseCache<S extends object, R> = WeakMap<S, { inputs: unknown[]; result: R }>

export function reuseUnchanged<S extends object, R>(
  cache: ReuseCache<S, R>,
  source: S,
  inputs: unknown[],
  build: () => R
): R {
  const previous = cache.get(source)
  if (previous && previous.inputs.every((value, index) => Object.is(value, inputs[index]))) {
    return previous.result
  }
  const result = build()
  cache.set(source, { inputs, result })
  return result
}

/** L'ancien tableau si chaque élément est le même objet : ce qui en dépend n'est pas recalculé. */
export function sameArrayOr<T>(previous: T[] | null, next: T[]): T[] {
  if (!previous || previous.length !== next.length) return next
  return next.every((item, index) => Object.is(item, previous[index])) ? previous : next
}

/** L'ancienne liste de nœuds si seules des positions ou des mesures ont changé. */
export function sameNodeContentOr<T extends { id: string; type?: string; data: unknown }>(
  previous: T[] | null,
  next: T[]
): T[] {
  if (!previous || previous.length !== next.length) return next
  const same = next.every((node, index) => {
    const before = previous[index]
    return node === before || (node.id === before.id && node.type === before.type && node.data === before.data)
  })
  return same ? previous : next
}

/** L'ancien ensemble si le contenu est le même : ce qui en dépend n'est pas recalculé. */
export function sameSetOr(previous: Set<string> | null, next: Set<string>): Set<string> {
  if (!previous || previous.size !== next.size) return next
  for (const value of next) if (!previous.has(value)) return next
  return previous
}
