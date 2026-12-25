/**
 * Compter ce qui se redessine, jamais une durée : `countedModule` enveloppe un composant exporté dans
 * un `Profiler`, dans la fabrique d'un `vi.mock`. Un rendu d'un enfant compte pour le composant.
 */
import { Profiler, type ComponentType } from 'react'

const counts = new Map<string, number>()

export function countRender(name: string): void {
  counts.set(name, (counts.get(name) ?? 0) + 1)
}

export function resetRenderCounts(): void {
  counts.clear()
}

/** Noms redessinés depuis `resetRenderCounts`, avec leur compte. */
export function renderCounts(): Record<string, number> {
  return Object.fromEntries([...counts].sort(([a], [b]) => a.localeCompare(b)))
}

export function countedModule<M extends object>(module: M, name: keyof M & string): M {
  const Original = module[name] as ComponentType<object>
  const Counted = (props: object) => (
    <Profiler id={name} onRender={() => countRender(name)}>
      <Original {...props} />
    </Profiler>
  )
  return { ...module, [name]: Counted }
}
