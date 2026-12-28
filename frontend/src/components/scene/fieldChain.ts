/**
 * Chaîne de champs d'une carte de la scène ou d'un bloc du Script (story 18.9, D5) : l'hôte porte
 * `data-field-chain`, chaque arrêt (enveloppe d'un champ, bouton) `data-chain-stop`, dans l'ordre du
 * DOM, qui est l'ordre visuel. Le gestionnaire de l'hôte, en capture, fait circuler TAB et MAJ+TAB
 * d'un arrêt à l'autre : un champ atteint s'ouvre, curseur en fin ; un bouton se focalise. Sans store :
 * un champ s'ouvre par un événement DOM local que son enveloppe écoute.
 */
import { createContext, useContext, useEffect, useRef, type KeyboardEvent, type RefObject } from 'react'
import { isFocusFree } from '../../utils/returnFocus'

export const FIELD_CHAIN_ATTR = 'data-field-chain'
export const CHAIN_STOP_ATTR = 'data-chain-stop'
/** Envoyé à l'enveloppe d'un champ atteint par la chaîne : il s'ouvre, curseur en fin. */
export const CHAIN_OPEN_EVENT = 'dg-chain-open'
/** Envoyé à l'arrêt que TAB quitte, avant d'entrer dans le suivant : le champ reprend la suggestion surlignée. */
export const CHAIN_LEAVE_EVENT = 'dg-chain-leave'
/** Envoyé à l'arrêt qu'ÉCHAP quitte, là où l'hôte prend la touche avant le champ (carte). */
export const CHAIN_ESCAPE_EVENT = 'dg-chain-escape'

/** Attribut d'un arrêt de la chaîne, à poser sur un bouton ou l'enveloppe d'un champ. */
export const chainStopProps = { [CHAIN_STOP_ATTR]: '' } as const

export interface FieldChainHost {
  /** Les champs sont des arrêts de la chaîne de leur hôte. */
  chain: boolean
  /** Faux : les lectures de champ ne sont pas des arrêts de TAB (carte, `tabIndex=-1`). */
  tabbable: boolean
  /** Sortie d'un champ (ENTRÉE d'un champ d'une ligne) : le focus va à l'hôte au lieu de la lecture. */
  onExit?: () => void
}

const NO_CHAIN: FieldChainHost = { chain: false, tabbable: true }

export const FieldChainContext = createContext<FieldChainHost>(NO_CHAIN)

export const useFieldChainHost = (): FieldChainHost => useContext(FieldChainContext)

export interface FieldChainOptions {
  /** TAB depuis une lecture focalisée suit aussi la chaîne (carte : lectures hors de l'ordre de TAB). */
  fromReads: boolean
  /** Au-delà du premier (MAJ+TAB) ou du dernier arrêt : vrai si l'hôte a pris la touche. */
  onBoundary: (backwards: boolean) => boolean
  /** ÉCHAP dans la chaîne (champ ou bouton) ; absent, le champ garde sa propre sortie. */
  onEscape?: () => void
}

const isOpenField = (element: Element) => element.matches('input, textarea')

function stopsOf(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(`[${CHAIN_STOP_ATTR}]`)).filter(
    (stop) =>
      stop.closest(`[${FIELD_CHAIN_ATTR}]`) === container && !(stop as HTMLButtonElement).disabled
  )
}

/** Écoute un événement de la chaîne sur l'élément qui porte `data-chain-stop` ; `handler` est lu à l'événement. */
function useChainEvent(
  ref: RefObject<HTMLElement | null>,
  type: string,
  enabled: boolean,
  handler: () => void
): void {
  const handlerRef = useRef(handler)
  handlerRef.current = handler
  useEffect(() => {
    const element = ref.current
    if (!enabled || !element) return
    const listener = () => handlerRef.current()
    element.addEventListener(type, listener)
    return () => element.removeEventListener(type, listener)
  }, [ref, type, enabled])
}

/** Côté champ : ouvre le champ quand la chaîne l'atteint. */
export const useChainOpen = (ref: RefObject<HTMLElement | null>, enabled: boolean, onOpen: () => void): void =>
  useChainEvent(ref, CHAIN_OPEN_EVENT, enabled, onOpen)

/** Côté champ : TAB le quitte, avant l'arrêt suivant. */
export const useChainLeave = (ref: RefObject<HTMLElement | null>, enabled: boolean, onLeave: () => void): void =>
  useChainEvent(ref, CHAIN_LEAVE_EVENT, enabled, onLeave)

/** Côté champ facultatif : ÉCHAP de l'hôte le referme aussi. */
export const useChainEscape = (ref: RefObject<HTMLElement | null>, enabled: boolean, onEscape: () => void): void =>
  useChainEvent(ref, CHAIN_ESCAPE_EVENT, enabled, onEscape)

/** Entre dans un arrêt : un bouton prend le focus, un champ s'ouvre curseur en fin. */
export function enterChainStop(stop: HTMLElement): void {
  if (stop.tagName === 'BUTTON') {
    stop.focus({ preventScroll: true })
    return
  }
  stop.dispatchEvent(new CustomEvent(CHAIN_OPEN_EVENT))
}

/** Le focus n'est pas allé ailleurs : nulle part, resté où il était, sur un ancêtre du champ (la carte) ou dans son hôte. */
function focusStillFree(field: HTMLElement, origin: Element | null): boolean {
  const active = document.activeElement
  if (!active || isFocusFree(active) || active === origin || active.contains(field)) return true
  const host = field.closest(`[${FIELD_CHAIN_ATTR}]`)
  return host !== null && host.contains(active)
}

/**
 * Focalise un champ qui vient de s'ouvrir. Une carte créée reste `visibility: hidden` tant que
 * React Flow ne l'a pas mesurée : le focus y échoue, il se retente aux images suivantes, tant que
 * l'auteur ne l'a pas porté ailleurs.
 */
export function focusOpenedField(field: HTMLElement, frames = 10, origin = document.activeElement): void {
  field.focus({ preventScroll: true })
  if (document.activeElement === field || frames <= 0 || typeof requestAnimationFrame !== 'function') return
  requestAnimationFrame(() => {
    if (field.isConnected && document.activeElement !== field && focusStillFree(field, origin)) {
      focusOpenedField(field, frames - 1, origin)
    }
  })
}

/** À poser en `onKeyDownCapture` sur l'hôte, qui porte `data-field-chain`. */
export function handleFieldChainKeyDown(event: KeyboardEvent<HTMLElement>, options: FieldChainOptions): void {
  if (event.defaultPrevented || event.nativeEvent.isComposing) return
  if (event.key !== 'Tab' && event.key !== 'Escape') return
  if (event.ctrlKey || event.altKey || event.metaKey) return
  const container = event.currentTarget
  const target = event.target as HTMLElement
  const stop = target.closest<HTMLElement>(`[${CHAIN_STOP_ATTR}]`)
  if (!stop || stop.closest(`[${FIELD_CHAIN_ATTR}]`) !== container) return
  if (!options.fromReads && !isOpenField(target) && target.tagName !== 'BUTTON') return

  if (event.key === 'Escape') {
    if (!options.onEscape) return
    // En capture : ni le champ ni le nœud React Flow (qui désélectionnerait) ne la voient.
    event.preventDefault()
    event.stopPropagation()
    stop.dispatchEvent(new CustomEvent(CHAIN_ESCAPE_EVENT))
    options.onEscape()
    return
  }

  stop.dispatchEvent(new CustomEvent(CHAIN_LEAVE_EVENT))
  const stops = stopsOf(container)
  const next = stops[stops.indexOf(stop) + (event.shiftKey ? -1 : 1)]
  if (!next) {
    if (options.onBoundary(event.shiftKey)) {
      event.preventDefault()
      event.stopPropagation()
    }
    return
  }
  event.preventDefault()
  event.stopPropagation()
  enterChainStop(next)
}
