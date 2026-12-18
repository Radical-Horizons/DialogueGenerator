/**
 * Champ d'écriture d'une ligne sur place (story 18.7) : mêmes règles qu'`InSituTextField` (un clic
 * pose le curseur au point cliqué, chaque frappe part au store, ÉCHAP sort), ENTRÉE sort aussi et
 * un collage perd ses retours à la ligne. La typographie est celle de l'hôte, en lecture comme en
 * écriture. Deux enveloppes : `DialogueSpeakerField` et `DialogueTitleField`.
 *
 * La lecture ne porte pas `nodrag` : dans l'en-tête d'une carte, elle reste la zone qui se glisse.
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react'
import {
  redesignAccent,
  redesignHairline,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { placeCaretAfterRestore } from '../../utils/restoredCaret'
import { lastInteractionWasKeyboard, lastInteractionWasTouch } from '../../utils/inputModality'
import {
  IN_SITU_FIELD_CLASS,
  IN_SITU_READ_CLASS,
  IN_SITU_TOUCH_SELECTABLE_STYLE,
  useCoarsePointerMatch,
} from '../../hooks/useGraphContextMenuLongPress'
import { InSituDoneButton } from './InSituDoneButton'
import { useKeepFieldAboveKeyboard } from './useKeepFieldAboveKeyboard'
import { chainStopProps, focusOpenedField, useChainLeave, useChainOpen, useFieldChainHost } from './fieldChain'
import { InSituSuggestionList } from './InSituSuggestionList'
import { useInSituEditing } from './useInSituEditing'

export const IN_SITU_LINE_FIELD_HINT = 'Entrée ou Échap pour sortir'

export interface InSituLineFieldProps {
  /** Texte courant, lu dans le store par l'enveloppe. */
  value: string
  /** Texte montré à la place d'une valeur vide, que le champ reprend en s'ouvrant sans l'écrire. */
  fallbackText?: string
  onCommit: (text: string) => void
  /** Identité de ce qu'on écrit : en changer ferme le champ dès ce rendu. */
  targetKey: string
  readOnly: boolean
  /** Nom accessible du champ. */
  label: string
  /** Préfixe des `data-testid` : `<préfixe>-field`, `<préfixe>-read`. */
  testIdPrefix: string
  /** Sans texte : montré grisé à qui peut écrire, et dans le champ vide. */
  placeholder: string
  /** Sans texte, en lecture seule ; absent, rien ne s'affiche. */
  emptyReadOnly?: string
  /** Affichage en capitales ; la donnée garde la casse saisie. */
  uppercase?: boolean
  /** Place dans l'en-tête de l'hôte (flex). */
  style?: CSSProperties
  onEditingChange?: (editing: boolean) => void
  /** Lu au clic : faux, le clic ne monte pas le champ (plusieurs cartes sélectionnées). */
  canStartEditing?: () => boolean
  /** Appelé à l'ouverture : la recherche rendue garde les suggestions de cet instant. */
  openSuggestions?: () => (typed: string) => string[]
}

// Même boîte en lecture et en écriture ; la marge négative compense le padding, rien ne bouge.
const boxStyle: CSSProperties = {
  boxSizing: 'border-box',
  margin: '-1px -4px',
  padding: '1px 4px',
  borderRadius: 4,
}

const visuallyHidden: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
}

/**
 * Rang du caractère sous le point cliqué. Mesuré, et non lu dans la sélection native : React Flow
 * la neutralise sur l'en-tête, qui se glisse.
 */
function caretAt(element: HTMLElement, clientX: number): number {
  const node = element.firstChild
  const length = node?.textContent?.length ?? 0
  if (!node || node.nodeType !== globalThis.Node.TEXT_NODE) return length
  const range = document.createRange()
  if (typeof range.getBoundingClientRect !== 'function') return length
  for (let i = 0; i < length; i++) {
    range.setStart(node, i)
    range.setEnd(node, i + 1)
    const rect = range.getBoundingClientRect()
    if (clientX < rect.left + rect.width / 2) return i
  }
  return length
}

/** Une seule ligne : les retours collés deviennent des espaces, ceux des bords disparaissent. */
const toSingleLine = (text: string) => text.replace(/^[\r\n]+|[\r\n]+$/g, '').replace(/\s*[\r\n]+\s*/g, ' ')

export function InSituLineField({
  value,
  fallbackText = '',
  onCommit,
  targetKey,
  readOnly,
  label,
  testIdPrefix,
  placeholder,
  emptyReadOnly,
  uppercase = false,
  style,
  onEditingChange,
  canStartEditing,
  openSuggestions,
}: InSituLineFieldProps) {
  const [hovered, setHovered] = useState(false)
  const { active, open, close } = useInSituEditing(targetKey, readOnly, onEditingChange)
  const host = useFieldChainHost()
  const inChain = host.chain && !readOnly
  /** Ouvert au clavier : seul cas où le champ porte l'anneau de focus (story 18.9). */
  const [keyboardRing, setKeyboardRing] = useState(false)
  /** Ouvert au doigt (story 20.18 lot B) : « Terminé » sous le champ, gardé au-dessus du clavier. */
  const [touchOpened, setTouchOpened] = useState(false)
  const doneRef = useRef<HTMLSpanElement>(null)
  const lastReadPointerRef = useRef('')
  const readRef = useRef<HTMLSpanElement>(null)
  const activeRef = useRef<HTMLSpanElement>(null)
  const fieldRef = useRef<HTMLInputElement>(null)
  const pendingCaretRef = useRef<number | null>(null)
  const focusReadRef = useRef(false)
  const pressedRef = useRef(false)
  const replayRef = useRef<number | undefined>(undefined)
  const pointerHeldRef = useRef(false)
  const closeOnReleaseRef = useRef(false)
  /** Dernière écriture du champ : son retour par `value` n'est pas un changement venu du store. */
  const committedRef = useRef<string | null>(null)
  const [draft, setDraft] = useState('')
  const [suggest, setSuggest] = useState<((typed: string) => string[]) | null>(null)
  const [typed, setTyped] = useState('')
  const [activeIndex, setActiveIndex] = useState(-1)
  const hintId = useId()
  const listId = useId()
  const optionId = (index: number) => `${listId}-option-${index}`

  const shown = value.trim() ? value : fallbackText
  const options = active && suggest ? suggest(typed).filter((option) => option !== value) : []
  const expanded = options.length > 0

  const startEditing = (caret: number) => {
    if (readOnly) return
    pendingCaretRef.current = caret
    committedRef.current = null
    const matcher = openSuggestions?.() ?? null
    setSuggest(() => matcher)
    setTyped('')
    setActiveIndex(-1)
    setDraft(shown)
    setHovered(false)
    setKeyboardRing(lastInteractionWasKeyboard())
    setTouchOpened(lastInteractionWasTouch())
    open()
  }

  const touchEditing = active && touchOpened
  const coarsePointer = useCoarsePointerMatch()
  useKeepFieldAboveKeyboard(doneRef, touchEditing)

  // Atteint par TAB dans la chaîne de l'hôte : curseur en fin (story 18.9).
  useChainOpen(readRef, inChain && !active, () => {
    if (canStartEditing && !canStartEditing()) return
    startEditing(shown.length)
  })

  /** ENTRÉE ou ÉCHAP : le focus revient à l'hôte (la carte) s'il le demande, sinon à la lecture. */
  const leave = () => {
    if (host.onExit) {
      close()
      host.onExit()
      return
    }
    focusReadRef.current = true
    close()
  }

  const commit = (text: string) => {
    committedRef.current = text
    setDraft(text)
    setTyped(text)
    setActiveIndex(-1)
    onCommit(text)
  }

  // TAB vers l'arrêt suivant : la suggestion surlignée est prise, comme avec ENTRÉE.
  useChainLeave(activeRef, inChain && active, () => {
    const option = options[activeIndex]
    if (option !== undefined) commit(option)
  })

  // Non contrôlé, comme `InSituTextField` : seul un changement venu du store (undo, redo) remplace
  // le texte affiché. Vidé par l'auteur, le champ reste vide au lieu de reprendre le repli.
  const shownRef = useRef(shown)
  shownRef.current = shown
  useLayoutEffect(() => {
    const field = fieldRef.current
    if (!field || committedRef.current === value) return
    committedRef.current = null
    const previous = field.value
    if (previous === shownRef.current) return
    field.value = shownRef.current
    setDraft(shownRef.current)
    setTyped('')
    setActiveIndex(-1)
    if (document.activeElement === field) placeCaretAfterRestore(field, previous)
  }, [value, active])

  useLayoutEffect(() => {
    if (!active) {
      if (focusReadRef.current) readRef.current?.focus({ preventScroll: true })
      focusReadRef.current = false
      return
    }
    const field = fieldRef.current
    const caret = pendingCaretRef.current
    if (!field || caret === null) return
    pendingCaretRef.current = null
    field.setSelectionRange(caret, caret)
    focusOpenedField(field)
  }, [active])

  // Un appui ailleurs retire le focus dès le `mousedown`. Fermer là replierait l'en-tête de la carte,
  // et la cible quitterait le pointeur avant le `click` : le champ attend le relâchement.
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
      // Mêmes deux tours que le `click` rejoué (`onReadPointerUp`), posés après lui : il est déjà traité.
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        timer = window.setTimeout(() => {
          if (document.activeElement !== fieldRef.current) close()
        }, 0)
      }, 0)
    }
    window.addEventListener('pointerdown', onPress, true)
    window.addEventListener('pointerup', onRelease)
    window.addEventListener('pointercancel', onRelease)
    return () => {
      window.clearTimeout(timer)
      pointerHeldRef.current = false
      closeOnReleaseRef.current = false
      window.removeEventListener('pointerdown', onPress, true)
      window.removeEventListener('pointerup', onRelease)
      window.removeEventListener('pointercancel', onRelease)
    }
  }, [active, close])

  const onBlur = () => {
    if (pointerHeldRef.current) closeOnReleaseRef.current = true
    else close()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && expanded) {
      event.preventDefault()
      event.stopPropagation()
      // Un tour de liste repasse par la saisie (-1).
      const size = options.length + 1
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((index) => ((index + 1 + step + size) % size) - 1)
      return
    }
    if (event.key !== 'Enter' && event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    const option = options[activeIndex]
    if (event.key === 'Enter' && option !== undefined) commit(option)
    leave()
  }

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const field = event.currentTarget
    const text = toSingleLine(event.clipboardData.getData('text/plain'))
    event.preventDefault()
    if (!text) return
    field.setRangeText(text, field.selectionStart ?? 0, field.selectionEnd ?? 0, 'end')
    commit(field.value)
  }

  /**
   * Dans l'en-tête d'une carte, d3-drag avale le `click` dès un pixel de mouvement, bien avant le
   * seuil où React Flow commence un glisser (classe `dragging`) : sans glisser, le clic est rejoué,
   * pour le champ comme pour la sélection de la carte.
   */
  const onReadPointerUp = (event: PointerEvent<HTMLSpanElement>) => {
    const pressedHere = pressedRef.current
    pressedRef.current = false
    const element = event.currentTarget
    if (!pressedHere || event.button !== 0 || element.closest('.react-flow__node.dragging')) return
    const { clientX, clientY, shiftKey, ctrlKey, metaKey, altKey } = event
    const replay = () => {
      if (!element.isConnected) return
      element.dispatchEvent(
        new window.MouseEvent('click', {
          bubbles: true,
          cancelable: true,
          clientX,
          clientY,
          shiftKey,
          ctrlKey,
          metaKey,
          altKey,
        })
      )
    }
    // Deux tours : d3 ne lève son blocage du `click` que par un minuteur posé au `mouseup`, après celui-ci.
    window.clearTimeout(replayRef.current)
    replayRef.current = window.setTimeout(() => {
      replayRef.current = window.setTimeout(replay, 0)
    }, 0)
  }

  const onReadClick = (event: MouseEvent<HTMLSpanElement>) => {
    window.clearTimeout(replayRef.current)
    if (readOnly) return
    // MAJ (multi-sélection) et CTRL (ouvrir dans le graphe) restent à l'hôte.
    if (event.shiftKey || event.ctrlKey || event.metaKey) return
    if (canStartEditing && !canStartEditing()) return
    startEditing(shown ? caretAt(event.currentTarget, event.clientX) : 0)
  }

  const onReadKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'F2') return
    // ENTRÉE tenue en sortant du champ : sa répétition arrive ici, elle ne doit pas le rouvrir.
    if (event.key !== 'F2' && event.repeat) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (canStartEditing && !canStartEditing()) return
    event.preventDefault()
    event.stopPropagation()
    startEditing(shown.length)
  }

  const stopEvent = (event: { stopPropagation: () => void }) => event.stopPropagation()
  const textTransform = uppercase ? 'uppercase' : 'none'

  if (active) {
    const textStyle: CSSProperties = {
      gridArea: '1 / 1',
      minWidth: 0,
      font: 'inherit',
      letterSpacing: 'inherit',
      textTransform,
    }
    return (
      <span
        ref={activeRef}
        data-testid={`${testIdPrefix}-field`}
        data-editing="true"
        {...(inChain ? chainStopProps : {})}
        style={{
          ...boxStyle,
          ...style,
          display: 'inline-grid',
          position: 'relative',
          maxWidth: 'calc(100% + 8px)',
          background: redesignSurface.panel,
          boxShadow: `inset 0 0 0 1px ${redesignAccent.base}`,
        }}
      >
        {/* Donne au champ la largeur de son texte, tant que l'hôte en a la place. */}
        <span aria-hidden style={{ ...textStyle, visibility: 'hidden', whiteSpace: 'pre', overflow: 'hidden' }}>
          {`${draft || placeholder} `}
        </span>
        <input
          ref={fieldRef}
          type="text"
          data-store-undo
          data-focus-ring={keyboardRing ? '' : undefined}
          className={`nodrag nopan ${IN_SITU_FIELD_CLASS}`}
          aria-label={label}
          aria-describedby={hintId}
          {...(suggest
            ? {
                role: 'combobox',
                'aria-autocomplete': 'list' as const,
                'aria-expanded': expanded,
                'aria-controls': expanded ? listId : undefined,
                'aria-activedescendant':
                  expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined,
              }
            : {})}
          autoComplete="off"
          // Clavier logiciel : ENTRÉE sort du champ, la touche le dit.
          enterKeyHint="done"
          spellCheck={false}
          placeholder={placeholder}
          defaultValue={shown}
          onChange={(event) => commit(event.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={onBlur}
          onDoubleClick={stopEvent}
          onContextMenu={stopEvent}
          style={{
            ...textStyle,
            width: '100%',
            margin: 0,
            padding: 0,
            border: 'none',
            background: 'transparent',
            color: redesignText.strong,
            caretColor: redesignAccent.base,
          }}
        />
        <span id={hintId} style={visuallyHidden}>
          {IN_SITU_LINE_FIELD_HINT}
        </span>
        {touchEditing && (
          // Sous le champ, par-dessus ce qui suit : l'en-tête garde sa hauteur.
          <span ref={doneRef} style={{ position: 'absolute', top: 'calc(100% + 5px)', right: -4, zIndex: 3 }}>
            <InSituDoneButton
              fieldRef={fieldRef}
              testId={`${testIdPrefix}-done`}
              style={{ background: redesignSurface.panel }}
            />
          </span>
        )}
        {expanded && (
          <InSituSuggestionList
            id={listId}
            label={`${label} : suggestions`}
            anchorRef={fieldRef}
            options={options}
            activeIndex={activeIndex}
            optionId={optionId}
            onTake={(option) => {
              commit(option)
              leave()
            }}
          />
        )}
      </span>
    )
  }

  if (readOnly && !shown && !emptyReadOnly) return null
  return (
    <span
      ref={readRef}
      data-testid={`${testIdPrefix}-read`}
      className={IN_SITU_READ_CLASS}
      {...(inChain ? chainStopProps : {})}
      role={readOnly ? undefined : 'button'}
      tabIndex={readOnly ? undefined : host.tabbable ? 0 : -1}
      aria-label={readOnly ? undefined : `${label} : ${shown || placeholder}, Entrée pour écrire`}
      title={shown || undefined}
      onPointerDown={(event) => {
        lastReadPointerRef.current = event.pointerType
        if (!readOnly) pressedRef.current = true
      }}
      // Appui long au doigt : ni menu de la carte ni ouverture ; le clic droit garde le menu.
      onContextMenu={(event) => {
        if (lastReadPointerRef.current === 'touch' || lastReadPointerRef.current === 'pen') event.stopPropagation()
      }}
      onPointerUp={readOnly ? undefined : onReadPointerUp}
      onPointerLeave={
        readOnly
          ? undefined
          : () => {
              pressedRef.current = false
            }
      }
      onClick={onReadClick}
      onKeyDown={readOnly ? undefined : onReadKeyDown}
      onMouseEnter={readOnly ? undefined : () => setHovered(true)}
      onMouseLeave={readOnly ? undefined : () => setHovered(false)}
      style={{
        ...boxStyle,
        ...style,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        textTransform,
        ...(shown ? {} : { color: redesignText.muted }),
        cursor: readOnly ? undefined : 'text',
        boxShadow: hovered && !readOnly ? `inset 0 0 0 1px ${redesignHairline.strong}` : undefined,
        ...(coarsePointer ? IN_SITU_TOUCH_SELECTABLE_STYLE : null),
      }}
    >
      {shown || (readOnly ? emptyReadOnly : placeholder)}
    </span>
  )
}
