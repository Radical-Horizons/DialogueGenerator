/**
 * La vie d'un champ écrit sur place, une seule fois pour `InSituTextField` (réplique, réponse) et
 * `InSituLineField` (locuteur, titre).
 *
 * - **Il s'ouvre** par `open` : clic dans la lecture (curseur au point cliqué), ENTRÉE, ESPACE ou F2
 *   sur elle, TAB de la chaîne de l'hôte (`openAtEnd`). L'hôte peut refuser (`canStartEditing`).
 * - **Il s'enregistre** à chaque frappe et à chaque collage, par `write`, sans brouillon : rien ne
 *   reste à enregistrer en sortant. Le champ n'est pas contrôlé, le curseur survit donc à la frappe ;
 *   seul un changement venu du store (undo, redo, fusion) y remplace le texte.
 * - **Il se referme** par `closeToRead` (clavier : la lecture reprend le focus), par la perte du
 *   focus, ou dès que la cible change ou que le droit d'écrire se perd.
 *
 * Le focus se pose par `useInSituFocus`, à appeler après ce qui dimensionne le champ.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from 'react'
import { IN_SITU_FIELD_CLASS, IN_SITU_TOUCH_SELECTABLE_STYLE, useCoarsePointerMatch } from '../../hooks/useGraphContextMenuLongPress'
import { redesignHairline } from '../../theme/redesignTokens'
import { lastInteractionWasKeyboard, lastInteractionWasTouch } from '../../utils/inputModality'
import { placeCaretAfterRestore } from '../../utils/restoredCaret'
import { chainStopProps, focusOpenedField, useChainOpen, useFieldChainHost } from './fieldChain'

/** Plage du texte brut ; un simple curseur a deux bornes égales. */
export type FieldSelection = [start: number, end: number]

export interface InSituFieldOptions {
  /** Texte du store. */
  value: string
  /** Texte montré, si ce n'est pas `value` (repli d'une valeur vide) : le champ s'ouvre dessus. */
  shown?: string
  onCommit: (text: string) => void
  targetKey: string
  readOnly: boolean
  onEditingChange?: (editing: boolean) => void
  canStartEditing?: () => boolean
  /** Arrêt de la chaîne de l'hôte, si ce n'est pas la lecture elle-même. */
  chainStopRef?: RefObject<HTMLElement>
  /** Vrai : ni clic ni touche n'ouvre le champ depuis la lecture (réécriture en cours). */
  readBlocked?: boolean
  /** Ce qu'un clic dans la lecture choisit dans le texte brut. */
  selectionAtClick: (event: MouseEvent<HTMLElement>) => FieldSelection
  /** Texte collé, tel que ce champ peut le garder. */
  cleanPaste: (text: string) => string
  /** Le champ s'ouvre ; `read`, la lecture qu'il remplace, est encore à l'écran. */
  onOpen?: (read: HTMLElement | null) => void
  /** Texte du champ ouvert : `typed` s'il vient de l'auteur, faux à l'ouverture et depuis le store. */
  onFieldText?: (text: string, typed: boolean) => void
}

const stopEvent = (event: { stopPropagation: () => void }) => event.stopPropagation()

export function useInSituField<Read extends HTMLElement, Field extends HTMLInputElement | HTMLTextAreaElement>({
  value,
  shown = value,
  onCommit,
  targetKey,
  readOnly,
  onEditingChange,
  canStartEditing,
  chainStopRef,
  readBlocked = false,
  selectionAtClick,
  cleanPaste,
  onOpen,
  onFieldText,
}: InSituFieldOptions) {
  const { active, open: show, close } = useInSituEditing(targetKey, readOnly, onEditingChange)
  const host = useFieldChainHost()
  const inChain = host.chain && !readOnly
  const coarsePointer = useCoarsePointerMatch()
  const [hovered, setHovered] = useState(false)
  /** Ouvert au clavier : seul cas où le champ porte l'anneau (`:focus-visible` vaut toujours pour un champ de texte). */
  const [keyboardRing, setKeyboardRing] = useState(false)
  const [touchOpened, setTouchOpened] = useState(false)
  const readRef = useRef<Read>(null)
  const fieldRef = useRef<Field>(null)
  const lastReadPointerRef = useRef('')
  const pendingSelectionRef = useRef<FieldSelection | null>(null)
  const focusReadRef = useRef(false)
  /** Dernier texte écrit par le champ : son retour par `value` n'est pas un changement venu du store. */
  const writtenRef = useRef<string | null>(null)

  /** Vrai si le champ s'ouvre ; faux en lecture seule ou si l'hôte refuse. */
  const open = (selection: FieldSelection): boolean => {
    if (readOnly || (canStartEditing && !canStartEditing())) return false
    pendingSelectionRef.current = selection
    writtenRef.current = null
    onOpen?.(readRef.current)
    onFieldText?.(shown, false)
    setHovered(false)
    setKeyboardRing(lastInteractionWasKeyboard())
    setTouchOpened(lastInteractionWasTouch())
    show()
    return true
  }
  const openAtEnd = () => open([shown.length, shown.length])
  // Atteint par TAB dans la chaîne de l'hôte (story 18.9).
  useChainOpen(chainStopRef ?? readRef, inChain && !active, openAtEnd)

  const write = (text: string) => {
    writtenRef.current = text
    onFieldText?.(text, true)
    onCommit(text)
  }

  const closeToRead = () => {
    focusReadRef.current = true
    close()
  }

  // Vidé par l'auteur, le champ reste vide au lieu de reprendre le repli : seul le store le remplace.
  const latestRef = useRef({ shown, onFieldText })
  latestRef.current = { shown, onFieldText }
  useLayoutEffect(() => {
    const field = fieldRef.current
    if (!field || writtenRef.current === value) return
    writtenRef.current = null
    const previous = field.value
    const next = latestRef.current.shown
    if (previous === next) return
    field.value = next
    latestRef.current.onFieldText?.(next, false)
    if (document.activeElement === field) placeCaretAfterRestore(field, previous)
  }, [value, active])

  const onBlur = useCloseOnBlur(active, fieldRef, close)

  const onPaste = (event: ClipboardEvent<Field>) => {
    const field = event.currentTarget
    event.preventDefault()
    const text = cleanPaste(event.clipboardData.getData('text/plain'))
    if (!text) return
    field.setRangeText(text, field.selectionStart ?? 0, field.selectionEnd ?? 0, 'end')
    write(field.value)
  }

  const openByClick = (event: MouseEvent<HTMLElement>) => {
    // MAJ (multi-sélection) et CTRL (ouvrir dans le graphe) restent à l'hôte.
    if (readOnly || readBlocked || event.shiftKey || event.ctrlKey || event.metaKey) return
    open(selectionAtClick(event))
  }

  /** ENTRÉE, ESPACE ou F2 sur la lecture ; vrai si le champ s'ouvre. Refusée, la touche va à l'hôte. */
  const openByKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'F2') return false
    // ENTRÉE tenue en sortant du champ : sa répétition arrive ici, elle ne doit pas le rouvrir.
    const held = event.repeat && event.key !== 'F2'
    if (!held && (readBlocked || !openAtEnd())) return false
    event.preventDefault()
    event.stopPropagation()
    return !held
  }

  return {
    active,
    /** Ouvert au doigt (story 20.18 lot B) : l'hôte montre « Terminé » et le garde au-dessus du clavier. */
    openedByTouch: active && touchOpened,
    /** Le champ est un arrêt de la chaîne de son hôte ; `chainProps` va sur l'élément de l'arrêt. */
    inChain,
    chainProps: inChain ? chainStopProps : {},
    readRef,
    fieldRef,
    open,
    openAtEnd,
    write,
    close,
    closeToRead,
    openByClick,
    openByKey,
    readProps: {
      ref: readRef,
      role: readOnly ? undefined : 'button',
      tabIndex: readOnly ? undefined : host.tabbable ? 0 : -1,
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        lastReadPointerRef.current = event.pointerType
      },
      // Appui long au doigt : ni menu de la carte ni ouverture, la sélection native reste. Le clic
      // droit garde le menu.
      onContextMenu: (event: MouseEvent<HTMLElement>) => {
        if (lastReadPointerRef.current === 'touch' || lastReadPointerRef.current === 'pen') event.stopPropagation()
      },
      onMouseEnter: readOnly ? undefined : () => setHovered(true),
      onMouseLeave: readOnly ? undefined : () => setHovered(false),
    },
    readStyle: {
      // Filet de survol en ombre interne : la mise en page ne bouge pas.
      boxShadow: hovered && !readOnly ? `inset 0 0 0 1px ${redesignHairline.strong}` : undefined,
      ...(coarsePointer ? IN_SITU_TOUCH_SELECTABLE_STYLE : null),
    } satisfies CSSProperties,
    fieldProps: {
      ref: fieldRef,
      'data-store-undo': true,
      'data-focus-ring': keyboardRing ? '' : undefined,
      className: `nodrag nopan ${IN_SITU_FIELD_CLASS}`,
      // Le lore (« Uresaïr », « Valkazer ») serait souligné en rouge en permanence.
      spellCheck: false,
      defaultValue: shown,
      onChange: (event: { target: Field }) => write(event.target.value),
      onPaste,
      onBlur,
      onDoubleClick: stopEvent,
      onContextMenu: stopEvent,
    },
    /** Pour `useInSituFocus`. */
    pendingSelectionRef,
    focusReadRef,
  }
}

/**
 * Le focus suit le champ : à l'ouverture, plage choisie et focus au champ ; à la sortie demandée au
 * clavier, focus à la lecture. À appeler après les effets qui dimensionnent le champ, qui prend
 * ainsi le focus à sa taille.
 */
export function useInSituFocus({
  active,
  readRef,
  fieldRef,
  pendingSelectionRef,
  focusReadRef,
}: Pick<
  ReturnType<typeof useInSituField>,
  'active' | 'readRef' | 'fieldRef' | 'pendingSelectionRef' | 'focusReadRef'
>): void {
  useLayoutEffect(() => {
    if (!active) {
      if (focusReadRef.current) readRef.current?.focus({ preventScroll: true })
      focusReadRef.current = false
      return
    }
    const field = fieldRef.current
    const selection = pendingSelectionRef.current
    if (!field || selection === null) return
    pendingSelectionRef.current = null
    field.setSelectionRange(selection[0], selection[1])
    focusOpenedField(field)
  }, [active, readRef, fieldRef, pendingSelectionRef, focusReadRef])
}

/**
 * Ouvert ou fermé : changer de cible ou perdre le droit d'écrire ferme le champ dès ce rendu, et
 * l'hôte suit l'état pour « EN ÉCRITURE ».
 */
function useInSituEditing(
  targetKey: string,
  readOnly: boolean,
  onEditingChange?: (editing: boolean) => void
): { active: boolean; open: () => void; close: () => void } {
  const [editingFor, setEditingFor] = useState<string | null>(null)
  const active = editingFor === targetKey && !readOnly

  useEffect(() => {
    if (editingFor !== null && (readOnly || editingFor !== targetKey)) setEditingFor(null)
  }, [editingFor, targetKey, readOnly])

  const onEditingChangeRef = useRef(onEditingChange)
  onEditingChangeRef.current = onEditingChange
  const reportedRef = useRef(false)
  useEffect(() => {
    if (reportedRef.current === active) return
    reportedRef.current = active
    onEditingChangeRef.current?.(active)
  }, [active])
  // Démonté ouvert (ligne retirée par un undo, nœud supprimé) : l'hôte doit lâcher « EN ÉCRITURE ».
  useEffect(
    () => () => {
      if (reportedRef.current) onEditingChangeRef.current?.(false)
    },
    []
  )

  const open = useCallback(() => setEditingFor(targetKey), [targetKey])
  const close = useCallback(() => setEditingFor(null), [])
  return { active, open, close }
}

/**
 * Sortie du champ par la perte du focus (`onBlur`). Un appui ailleurs retire le focus dès le
 * `mousedown` : fermer là replierait le champ, et la cible quitterait le pointeur avant le `click`.
 * Le champ attend donc le relâchement. Au doigt, le `mousedown` de compatibilité suit le `pointerup` :
 * lui aussi compte comme un appui.
 */
function useCloseOnBlur(
  active: boolean,
  fieldRef: RefObject<HTMLElement>,
  close: () => void
): () => void {
  const pointerHeldRef = useRef(false)
  const closeOnReleaseRef = useRef(false)

  useEffect(() => {
    if (!active) return
    let timer: number | undefined
    const onPress = () => {
      pointerHeldRef.current = true
    }
    const onRelease = () => {
      pointerHeldRef.current = false
      if (!closeOnReleaseRef.current) return
      closeOnReleaseRef.current = false
      // Mêmes deux tours que le `click` rejoué (`useReplayedClick`), posés après lui : il est déjà traité.
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        timer = window.setTimeout(() => {
          if (document.activeElement !== fieldRef.current) close()
        }, 0)
      }, 0)
    }
    // Clic droit simulé par un appui long : aucun `mouseup` ne le suit.
    const onMousePress = (event: globalThis.MouseEvent) => {
      if (event.button === 0) onPress()
    }
    window.addEventListener('pointerdown', onPress, true)
    window.addEventListener('mousedown', onMousePress, true)
    window.addEventListener('pointerup', onRelease)
    window.addEventListener('pointercancel', onRelease)
    // En capture : d3 (glisser, zoom du canvas) arrête certains `mouseup`.
    window.addEventListener('mouseup', onRelease, true)
    return () => {
      window.clearTimeout(timer)
      pointerHeldRef.current = false
      closeOnReleaseRef.current = false
      window.removeEventListener('pointerdown', onPress, true)
      window.removeEventListener('mousedown', onMousePress, true)
      window.removeEventListener('pointerup', onRelease)
      window.removeEventListener('pointercancel', onRelease)
      window.removeEventListener('mouseup', onRelease, true)
    }
  }, [active, close, fieldRef])

  return useCallback(() => {
    if (pointerHeldRef.current) closeOnReleaseRef.current = true
    else close()
  }, [close])
}
