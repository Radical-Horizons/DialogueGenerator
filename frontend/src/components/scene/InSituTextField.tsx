/**
 * Champ d'écriture sur place (stories 18.5a, 18.5b, 18.6) : le texte se lit mis en forme et
 * s'écrit en texte brut, `*…*` compris (D4). Un clic dans le texte rendu monte un `<textarea>`
 * non contrôlé, curseur posé à l'endroit cliqué ; chaque frappe part à l'écrivain de l'hôte,
 * sans brouillon. Deux enveloppes : `DialogueLineField` (réplique) et `DialogueChoiceField`
 * (texte d'une réponse).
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
} from 'react'
import { DialogueLineText } from '../shared/DialogueLineText'
import {
  redesignAccent,
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { parseDialogueLine, visibleDialogueBlocks } from '../../utils/dialogueLineBlocks'
import { placeCaretAfterRestore } from '../../utils/restoredCaret'

/** Écrit en minuscules : c'est aussi la description lue par le lecteur d'écran. */
export const IN_SITU_FIELD_HINT = 'Texte brut · Échap pour sortir'

/**
 * `card` / `script` : réplique (carte : serif 16 px ; bloc : serif 19 px, 1,6).
 * `choiceCard` / `choiceScript` : réponse (carte : sans 13,5 px, 1,5 ; bloc : sans 15 px, 1,55).
 */
export type InSituTextVariant = 'card' | 'script' | 'choiceCard' | 'choiceScript'

export interface InSituTextFieldProps {
  /** Texte courant, lu dans le store par l'enveloppe. */
  value: string
  /** Écrivain : appelé à chaque frappe et à chaque collage. */
  onCommit: (text: string) => void
  /** Identité de ce qu'on écrit : en changer ferme le champ dès ce rendu. */
  targetKey: string
  /** Invité, playthrough, aperçu : le texte se lit, rien ne s'y écrit. */
  readOnly: boolean
  /** Nom accessible du champ. */
  label: string
  variant: InSituTextVariant
  /** Préfixe des `data-testid` : `<préfixe>-field`, `<préfixe>-read`. */
  testIdPrefix: string
  fieldPlaceholder: string
  /** Texte vide, écrivable. */
  readPlaceholder: string
  /** Texte vide, lecture seule. */
  emptyReadOnly: string
  /** Description supplémentaire (ex. « ▲ RÉPONSE VIDE ») ajoutée à `aria-describedby`. */
  describedBy?: string
  /** Hauteur au-delà de laquelle le champ défile au lieu de grandir. */
  maxHeight?: number
  onEditingChange?: (editing: boolean) => void
  /**
   * Lu au clic, avant toute sélection de l'hôte : faux, le clic ne monte pas le champ (plusieurs
   * cartes sélectionnées). Une fonction plutôt qu'une prop dérivée : un lasso ne re-rend rien.
   */
  canStartEditing?: () => boolean
  /**
   * Faux : la lecture ne défile pas et la molette reste à l'hôte (carte non sélectionnée, qui
   * zoome). Le champ monté défile toujours au-delà de `maxHeight`.
   */
  readScrollable?: boolean
  /** Demande d'édition à servir : le champ s'ouvre, curseur en fin, puis `onEditRequestServed`. */
  editRequested?: boolean
  onEditRequestServed?: () => void
}

// Board `Carte` : même boîte en lecture et en écriture, le texte ne bouge pas en entrant.
const lineBoxStyle: CSSProperties = {
  display: 'block',
  width: 'calc(100% + 12px)',
  boxSizing: 'border-box',
  margin: '-4px -6px 0',
  padding: '8px 9px 9px',
  borderRadius: redesignRadius.control,
  fontFamily: redesignFont.serif,
  fontSize: '16px',
  lineHeight: 1.42,
  color: redesignText.dialogue,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'break-word',
}

// Réponse : la marge négative compense le padding, le texte reste à sa place de lecture. La
// couleur vient de l'hôte (réponse suivie du Script plus claire).
const choiceBoxStyle: CSSProperties = {
  ...lineBoxStyle,
  margin: '-3px -6px',
  padding: '3px 6px',
  fontFamily: redesignFont.sans,
  color: 'inherit',
}

const variantStyle: Record<InSituTextVariant, CSSProperties> = {
  card: lineBoxStyle,
  // Bloc de script (board `Main`) : même corps que sa lecture.
  script: { ...lineBoxStyle, fontSize: '19px', lineHeight: 1.6 },
  choiceCard: { ...choiceBoxStyle, fontSize: '13.5px', lineHeight: 1.5 },
  choiceScript: { ...choiceBoxStyle, fontSize: '15px', lineHeight: 1.55 },
}

/** Didascalies du bloc de script en lecture : sans-serif 15 px, comme avant le champ. */
const scriptNarrationStyle: CSSProperties = {
  margin: '3px 0',
  fontFamily: redesignFont.sans,
  fontSize: '15px',
}

const hintStyle: CSSProperties = {
  display: 'block',
  marginTop: 9,
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  color: redesignText.muted,
}

const emptyStyle: CSSProperties = { fontStyle: 'italic', color: redesignText.muted }

/**
 * Position dans le texte brut d'un point de la sélection native, posé dans le nœud texte
 * d'un passage dont `data-text-start` donne le début. `null` hors passage.
 */
function projectPoint(root: HTMLElement, node: globalThis.Node | null, offset: number): number | null {
  if (!node || !root.contains(node)) return null
  const element = node.nodeType === globalThis.Node.TEXT_NODE ? node.parentElement : (node as Element)
  const segment = element?.closest<HTMLElement>('[data-text-start]')
  if (!segment || !root.contains(segment)) return null
  const textStart = Number(segment.dataset.textStart)
  if (!Number.isFinite(textStart)) return null
  if (node.nodeType === globalThis.Node.TEXT_NODE) return textStart + offset
  return offset === 0 ? textStart : textStart + (segment.textContent ?? '').length
}

/** Sélection à poser dans le champ : le point cliqué, ou la plage glissée. Hors passage : fin. */
function projectedSelection(root: HTMLElement, text: string): [number, number] {
  const clamp = (value: number) => Math.min(Math.max(value, 0), text.length)
  const selection = window.getSelection()
  if (!selection) return [text.length, text.length]
  const anchor = projectPoint(root, selection.anchorNode, selection.anchorOffset)
  if (!selection.isCollapsed) {
    const focus = projectPoint(root, selection.focusNode, selection.focusOffset)
    if (anchor !== null && focus !== null) {
      return [clamp(Math.min(anchor, focus)), clamp(Math.max(anchor, focus))]
    }
  }
  const caret = anchor === null ? text.length : clamp(anchor)
  return [caret, caret]
}

export function InSituTextField({
  value,
  onCommit,
  targetKey,
  readOnly,
  label,
  variant,
  testIdPrefix,
  fieldPlaceholder,
  readPlaceholder,
  emptyReadOnly,
  describedBy,
  maxHeight,
  onEditingChange,
  canStartEditing,
  readScrollable = true,
  editRequested = false,
  onEditRequestServed,
}: InSituTextFieldProps) {
  const [hovered, setHovered] = useState(false)
  /** Cible en écriture : un changement de `targetKey` ferme le champ dès ce rendu. */
  const [editingFor, setEditingFor] = useState<string | null>(null)
  const active = editingFor === targetKey && !readOnly
  const readRef = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const pendingSelectionRef = useRef<[number, number] | null>(null)
  const pendingScrollRef = useRef(0)
  const focusReadRef = useRef(false)
  const hintId = useId()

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

  const startEditing = (selection: [number, number]) => {
    if (readOnly) return
    pendingSelectionRef.current = selection
    pendingScrollRef.current = readRef.current?.scrollTop ?? 0
    setHovered(false)
    setEditingFor(targetKey)
  }

  const valueRef = useRef(value)
  valueRef.current = value
  const onEditRequestServedRef = useRef(onEditRequestServed)
  onEditRequestServedRef.current = onEditRequestServed
  useEffect(() => {
    if (!editRequested) return
    onEditRequestServedRef.current?.()
    if (readOnly) return
    const end = valueRef.current.length
    pendingSelectionRef.current = [end, end]
    pendingScrollRef.current = readRef.current?.scrollHeight ?? 0
    setHovered(false)
    setEditingFor(targetKey)
  }, [editRequested, readOnly, targetKey])

  // Lecture qui ne défile pas : elle reprend au début (carte désélectionnée).
  useLayoutEffect(() => {
    if (!readScrollable && readRef.current) readRef.current.scrollTop = 0
  }, [readScrollable, value, active])

  // Non contrôlé : React ne réécrit jamais la valeur, le curseur survit à la frappe. Seul un
  // changement venu du store (undo, redo) remplace le texte affiché.
  useLayoutEffect(() => {
    const field = fieldRef.current
    if (!field || field.value === value) return
    const previous = field.value
    field.value = value
    if (document.activeElement === field) placeCaretAfterRestore(field, previous)
  }, [value, active])

  useLayoutEffect(() => {
    const field = fieldRef.current
    if (!field) return
    field.style.height = 'auto'
    const height = field.scrollHeight
    field.style.height = `${maxHeight !== undefined ? Math.min(height, maxHeight) : height}px`
  }, [value, active, maxHeight])

  // Après la hauteur : le défilement repris de la lecture ne vaut qu'une fois le champ dimensionné.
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
    field.focus({ preventScroll: true })
    field.scrollTop = pendingScrollRef.current
    field.setSelectionRange(selection[0], selection[1])
  }, [active])

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    event.preventDefault()
    focusReadRef.current = true
    setEditingFor(null)
  }

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const field = event.currentTarget
    const text = event.clipboardData.getData('text/plain')
    event.preventDefault()
    if (!text) return
    field.setRangeText(text.replace(/\r\n?/g, '\n'), field.selectionStart, field.selectionEnd, 'end')
    onCommit(field.value)
  }

  const onReadClick = (event: MouseEvent<HTMLDivElement>) => {
    if (readOnly || !readRef.current) return
    // MAJ (multi-sélection) et CTRL (ouvrir dans le graphe) restent à l'hôte.
    if (event.shiftKey || event.ctrlKey || event.metaKey) return
    if (canStartEditing && !canStartEditing()) return
    startEditing(projectedSelection(readRef.current, value))
  }

  const onReadKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' && event.key !== 'F2') return
    if (canStartEditing && !canStartEditing()) return
    event.preventDefault()
    event.stopPropagation()
    startEditing([value.length, value.length])
  }

  const stopEvent = (event: { stopPropagation: () => void }) => event.stopPropagation()
  const hasVisibleText = visibleDialogueBlocks(parseDialogueLine(value)).length > 0
  const boxStyle = variantStyle[variant]
  const readClassName =
    [readOnly ? null : 'nodrag nopan', readScrollable ? 'nowheel' : null].filter(Boolean).join(' ') ||
    undefined

  return (
    <div data-testid={`${testIdPrefix}-field`} data-editing={active ? 'true' : undefined}>
      {active ? (
        <>
          <textarea
            ref={fieldRef}
            data-store-undo
            className="nodrag nopan nowheel"
            aria-label={label}
            aria-describedby={describedBy ? `${hintId} ${describedBy}` : hintId}
            placeholder={fieldPlaceholder}
            defaultValue={value}
            spellCheck
            onChange={(event) => onCommit(event.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            // Sans toucher au focus demandé par ÉCHAP, si le retrait du champ émet aussi un blur.
            onBlur={() => setEditingFor(null)}
            onDoubleClick={stopEvent}
            onContextMenu={stopEvent}
            style={{
              ...boxStyle,
              resize: 'none',
              border: 'none',
              outline: 'none',
              background: redesignSurface.panel,
              boxShadow: `inset 0 0 0 1px ${redesignAccent.base}`,
              caretColor: redesignAccent.base,
              overflowY: maxHeight !== undefined ? 'auto' : 'hidden',
            }}
          />
          <span id={hintId} style={hintStyle}>
            {IN_SITU_FIELD_HINT}
          </span>
        </>
      ) : (
        <div
          ref={readRef}
          data-testid={`${testIdPrefix}-read`}
          role={readOnly ? undefined : 'button'}
          className={readClassName}
          tabIndex={readOnly ? undefined : 0}
          aria-label={readOnly ? undefined : `${label}, Entrée pour écrire`}
          aria-describedby={describedBy}
          onClick={onReadClick}
          onKeyDown={readOnly ? undefined : onReadKeyDown}
          onMouseEnter={readOnly ? undefined : () => setHovered(true)}
          onMouseLeave={readOnly ? undefined : () => setHovered(false)}
          style={{
            ...boxStyle,
            cursor: readOnly ? 'default' : 'text',
            // Filet de survol en ombre interne : la mise en page ne bouge pas.
            boxShadow: hovered && !readOnly ? `inset 0 0 0 1px ${redesignHairline.strong}` : undefined,
            maxHeight,
            overflowY: maxHeight !== undefined ? (readScrollable ? 'auto' : 'hidden') : undefined,
          }}
        >
          {hasVisibleText ? (
            <DialogueLineText
              text={value}
              narrationStyle={variant === 'script' ? scriptNarrationStyle : undefined}
            />
          ) : (
            <span style={emptyStyle}>{readOnly ? emptyReadOnly : readPlaceholder}</span>
          )}
        </div>
      )}
    </div>
  )
}
