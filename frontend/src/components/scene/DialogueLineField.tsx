/**
 * Champ d'écriture d'une réplique (story 18.5a) : la réplique se lit mise en forme et s'écrit
 * en texte brut, `*…*` compris (D4). Un clic dans le texte rendu monte un `<textarea>` non
 * contrôlé, curseur posé à l'endroit cliqué ; chaque frappe part au store, sans brouillon.
 * La garantie d'écrivain unique (panneau verrouillé pendant l'écriture) arrive avec 18.5b (A14).
 */
import {
  memo,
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
import { useGraphStore } from '../../store/graphStore'
import { DialogueLineText } from '../shared/DialogueLineText'
import {
  redesignAccent,
  redesignFont,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { parseDialogueLine, visibleDialogueBlocks } from '../../utils/dialogueLineBlocks'
import { placeCaretAfterRestore } from '../../utils/restoredCaret'

/** Écrit en minuscules : c'est aussi la description lue par le lecteur d'écran. */
export const DIALOGUE_LINE_FIELD_HINT = 'Texte brut · Échap pour sortir'
export const DIALOGUE_LINE_FIELD_PLACEHOLDER =
  'Ce que dit le personnage. *Une didascalie entre astérisques.*'
export const DIALOGUE_LINE_READ_PLACEHOLDER = 'Écrire la réplique…'
export const DIALOGUE_LINE_EMPTY_READONLY = 'Réplique vide'

export interface DialogueLineFieldProps {
  nodeId: string
  /** Invité, playthrough, aperçu : la réplique se lit, rien ne s'y écrit. */
  readOnly: boolean
  /** Nom accessible du champ. */
  label?: string
  /** Hauteur au-delà de laquelle le champ défile au lieu de grandir. */
  maxHeight?: number
  onEditingChange?: (editing: boolean) => void
}

// Board `Carte` : même boîte en lecture et en écriture, le texte ne bouge pas en entrant.
const boxStyle: CSSProperties = {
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

const readLine = (nodeId: string) => (state: ReturnType<typeof useGraphStore.getState>) => {
  const value = state.nodes.find((n) => n.id === nodeId)?.data?.line
  return typeof value === 'string' ? value : ''
}

/** Écrit la réplique sur les données courantes du nœud : jamais une copie périmée (garde-fou 3). */
function commitLine(nodeId: string, line: string): void {
  const { nodes, updateNode } = useGraphStore.getState()
  const node = nodes.find((n) => n.id === nodeId)
  if (!node || node.data?.line === line) return
  updateNode(nodeId, { data: { ...node.data, line } })
}

/**
 * Position dans la réplique brute d'un point de la sélection native, posé dans le nœud texte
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
function projectedSelection(root: HTMLElement, line: string): [number, number] {
  const clamp = (value: number) => Math.min(Math.max(value, 0), line.length)
  const selection = window.getSelection()
  if (!selection) return [line.length, line.length]
  const anchor = projectPoint(root, selection.anchorNode, selection.anchorOffset)
  if (!selection.isCollapsed) {
    const focus = projectPoint(root, selection.focusNode, selection.focusOffset)
    if (anchor !== null && focus !== null) {
      return [clamp(Math.min(anchor, focus)), clamp(Math.max(anchor, focus))]
    }
  }
  const caret = anchor === null ? line.length : clamp(anchor)
  return [caret, caret]
}

export const DialogueLineField = memo(function DialogueLineField({
  nodeId,
  readOnly,
  label = 'Texte de la réplique',
  maxHeight,
  onEditingChange,
}: DialogueLineFieldProps) {
  const line = useGraphStore(readLine(nodeId))
  /** Nœud en écriture : un changement de `nodeId` ferme le champ dès ce rendu. */
  const [editingFor, setEditingFor] = useState<string | null>(null)
  const active = editingFor === nodeId && !readOnly
  const readRef = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const pendingSelectionRef = useRef<[number, number] | null>(null)
  const pendingScrollRef = useRef(0)
  const focusReadRef = useRef(false)
  const hintId = useId()

  useEffect(() => {
    if (editingFor !== null && (readOnly || editingFor !== nodeId)) setEditingFor(null)
  }, [editingFor, nodeId, readOnly])

  const onEditingChangeRef = useRef(onEditingChange)
  onEditingChangeRef.current = onEditingChange
  const reportedRef = useRef(false)
  useEffect(() => {
    if (reportedRef.current === active) return
    reportedRef.current = active
    onEditingChangeRef.current?.(active)
  }, [active])

  const startEditing = (selection: [number, number]) => {
    if (readOnly) return
    pendingSelectionRef.current = selection
    pendingScrollRef.current = readRef.current?.scrollTop ?? 0
    setEditingFor(nodeId)
  }

  // Non contrôlé : React ne réécrit jamais la valeur, le curseur survit à la frappe. Seul un
  // changement venu du store (undo, redo) remplace le texte affiché.
  useLayoutEffect(() => {
    const field = fieldRef.current
    if (!field || field.value === line) return
    const previous = field.value
    field.value = line
    if (document.activeElement === field) placeCaretAfterRestore(field, previous)
  }, [line, active])

  useLayoutEffect(() => {
    const field = fieldRef.current
    if (!field) return
    field.style.height = 'auto'
    const height = field.scrollHeight
    field.style.height = `${maxHeight !== undefined ? Math.min(height, maxHeight) : height}px`
  }, [line, active, maxHeight])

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
    commitLine(nodeId, field.value)
  }

  const onReadClick = (event: MouseEvent<HTMLDivElement>) => {
    if (readOnly || !readRef.current) return
    if (event.shiftKey) return
    startEditing(projectedSelection(readRef.current, line))
  }

  const onReadKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' && event.key !== 'F2') return
    event.preventDefault()
    event.stopPropagation()
    startEditing([line.length, line.length])
  }

  const stopEvent = (event: { stopPropagation: () => void }) => event.stopPropagation()
  const hasVisibleText = visibleDialogueBlocks(parseDialogueLine(line)).length > 0

  return (
    <div data-testid="dialogue-line-field" data-editing={active ? 'true' : undefined}>
      {active ? (
        <>
          <textarea
            ref={fieldRef}
            data-store-undo
            className="nodrag nopan nowheel"
            aria-label={label}
            aria-describedby={hintId}
            placeholder={DIALOGUE_LINE_FIELD_PLACEHOLDER}
            defaultValue={line}
            spellCheck
            onChange={(event) => commitLine(nodeId, event.target.value)}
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
            {DIALOGUE_LINE_FIELD_HINT}
          </span>
        </>
      ) : (
        <div
          ref={readRef}
          data-testid="dialogue-line-read"
          role={readOnly ? undefined : 'button'}
          className={readOnly ? undefined : 'nodrag nopan nowheel'}
          tabIndex={readOnly ? undefined : 0}
          aria-label={readOnly ? undefined : `${label}, Entrée pour écrire`}
          onClick={onReadClick}
          onKeyDown={readOnly ? undefined : onReadKeyDown}
          style={{
            ...boxStyle,
            cursor: readOnly ? 'default' : 'text',
            maxHeight,
            overflowY: maxHeight !== undefined ? 'auto' : undefined,
          }}
        >
          {hasVisibleText ? (
            <DialogueLineText text={line} />
          ) : (
            <span style={emptyStyle}>
              {readOnly ? DIALOGUE_LINE_EMPTY_READONLY : DIALOGUE_LINE_READ_PLACEHOLDER}
            </span>
          )}
        </div>
      )}
    </div>
  )
})
