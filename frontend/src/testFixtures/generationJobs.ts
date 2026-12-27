/** Flux SSE d'un job de génération, joué par le test. */
export class FakeEventSource {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSED = 2
  static instances: FakeEventSource[] = []
  readyState = FakeEventSource.OPEN
  onopen: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  onerror: (() => void) | null = null
  constructor(readonly url: string) {
    FakeEventSource.instances.push(this)
  }
  addEventListener() {}
  close() {
    this.readyState = FakeEventSource.CLOSED
  }
  emit(data: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(data) })
  }
  /** Coupure : `CLOSED` si le navigateur abandonne, `CONNECTING` s'il se reconnecte seul. */
  cut(readyState: number) {
    this.readyState = readyState
    this.onerror?.()
  }
}

export const lastStream = () => FakeEventSource.instances[FakeEventSource.instances.length - 1]
