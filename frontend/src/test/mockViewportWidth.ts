/**
 * `window.matchMedia` simulé pour une largeur de fenêtre donnée (jsdom n'en a pas) : répond
 * aux requêtes `(min-width: Npx)` / `(max-width: Npx)` et prévient les abonnés quand la
 * largeur change, comme un redimensionnement. `coarsePointer` répond à `(pointer: coarse)`
 * (story 20.18 lot B : doigt ou stylet, sans survol).
 */
type Listener = (event: MediaQueryListEvent) => void

export interface ViewportMock {
  setWidth: (width: number) => void
  restore: () => void
}

function evaluate(query: string, width: number, coarsePointer = false): boolean {
  if (query.includes('(pointer: coarse)')) return coarsePointer
  const clauses = query.match(/\((min|max)-width:\s*(\d+(?:\.\d+)?)px\)/g) ?? []
  if (clauses.length === 0) return false
  return clauses.every((clause) => {
    const [, kind, value] = /\((min|max)-width:\s*(\d+(?:\.\d+)?)px\)/.exec(clause) ?? []
    const px = Number(value)
    return kind === 'min' ? width >= px : width <= px
  })
}

export function mockViewportWidth(
  initialWidth: number,
  { coarsePointer = false }: { coarsePointer?: boolean } = {}
): ViewportMock {
  const original = window.matchMedia
  const originalInnerWidth = window.innerWidth
  let width = initialWidth
  const lists = new Set<{ query: string; listeners: Set<Listener>; mql: MediaQueryList; last: boolean }>()

  const setInnerWidth = (value: number) =>
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value })
  setInnerWidth(width)

  window.matchMedia = ((query: string) => {
    const listeners = new Set<Listener>()
    const entry = { query, listeners, mql: null as unknown as MediaQueryList, last: evaluate(query, width, coarsePointer) }
    const mql = {
      get matches() {
        return evaluate(query, width, coarsePointer)
      },
      media: query,
      onchange: null,
      addEventListener: (_type: string, listener: Listener) => listeners.add(listener),
      removeEventListener: (_type: string, listener: Listener) => listeners.delete(listener),
      addListener: (listener: Listener) => listeners.add(listener),
      removeListener: (listener: Listener) => listeners.delete(listener),
      dispatchEvent: () => true,
    } as unknown as MediaQueryList
    entry.mql = mql
    lists.add(entry)
    return mql
  }) as typeof window.matchMedia

  return {
    setWidth(next: number) {
      width = next
      setInnerWidth(next)
      for (const entry of lists) {
        const now = evaluate(entry.query, width, coarsePointer)
        if (now === entry.last) continue
        entry.last = now
        for (const listener of entry.listeners) {
          listener({ matches: now, media: entry.query } as MediaQueryListEvent)
        }
      }
    },
    restore() {
      window.matchMedia = original
      setInnerWidth(originalInnerWidth)
      lists.clear()
    },
  }
}
