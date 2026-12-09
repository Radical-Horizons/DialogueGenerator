/**
 * Champ d'écriture d'une réplique (stories 18.5a, 18.5b) : la réplique se lit mise en forme et
 * s'écrit en texte brut, `*…*` compris (D4). Un clic dans le texte rendu monte un `<textarea>`
 * non contrôlé, curseur posé à l'endroit cliqué ; chaque frappe part au store, sans brouillon.
 * Monté dans la carte de la scène et le bloc de script : c'est le seul écrivain de la réplique,
 * `NodeEditorPanel` et `UnityDialogueEditor` la montrent en lecture (A14).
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
import { useGraphViewStore } from '../../store/graphViewStore'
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
  /** `script` : typographie du bloc de script (serif 19 px, interligne 1,6). */
  variant?: DialogueLineFieldVariant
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
  /** L'hôte est affiché : une demande d'édition (`requestNodeEdit`) de ce nœud ouvre le champ. */
  acceptEditRequest?: boolean
}

export type DialogueLineFieldVariant = 'card' | 'script'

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

const variantStyle: Record<DialogueLineFieldVariant, CSSProperties> = {
  card: {},
  // Bloc de script (board `Main`) : même corps que sa lecture.
  script: { fontSize: '19px', lineHeight: 1.6 },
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

const readLine = (nodeId: string) => (state: ReturnType<typeof useGraphStore.getState>) => {
  const value = state.nodes.find((n) => n.id === nodeId)?.data?.line
  return typeof value === 'string' ? value : ''
}

/** Écrit la réplique sur les données courantes du nœud : jamais une copie périmée (garde-fou 3). */
function commitLine(nodeId: string, line: string): void {
  const { nodes, updateNode, clearDocumentFieldError } = useGraphStore.getState()
  const node = nodes.find((n) => n.id === nodeId)
  if (!node || node.data?.line === line) return
  updateNode(nodeId, { data: { ...node.data, line } })
  clearDocumentFieldError(nodeId, 'line')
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
  variant = 'card',
  canStartEditing,
  readScrollable = true,
  acceptEditRequest = false,
}: DialogueLineFieldProps) {
  const line = useGraphStore(readLine(nodeId))
  const editRequested = useGraphViewStore((state) => state.nodeEditRequest === nodeId)
  const [hovered, setHovered] = useState(false)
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
    setHovered(false)
    setEditingFor(nodeId)
  }

  // « Écrire la première réplique », emplacement du Script, « Nouveau nœud », « Éditer » :
  // la demande ouvre le champ, curseur en fin, dès que l'hôte affiché l'accepte.
  const lineRef = useRef(line)
  lineRef.current = line
  useEffect(() => {
    if (!editRequested || !acceptEditRequest) return
    useGraphViewStore.getState().clearNodeEditRequest()
    if (readOnly) return
    const end = lineRef.current.length
    pendingSelectionRef.current = [end, end]
    pendingScrollRef.current = readRef.current?.scrollHeight ?? 0
    setHovered(false)
    setEditingFor(nodeId)
  }, [editRequested, acceptEditRequest, readOnly, nodeId])

  // Lecture qui ne défile pas : elle reprend au début (carte désélectionnée).
  useLayoutEffect(() => {
    if (!readScrollable && readRef.current) readRef.current.scrollTop = 0
  }, [readScrollable, line, active])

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
    // MAJ (multi-sélection) et CTRL (ouvrir dans le graphe) restent à l'hôte.
    if (event.shiftKey || event.ctrlKey || event.metaKey) return
    if (canStartEditing && !canStartEditing()) return
    startEditing(projectedSelection(readRef.current, line))
  }

  const onReadKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' && event.key !== 'F2') return
    if (canStartEditing && !canStartEditing()) return
    event.preventDefault()
    event.stopPropagation()
    startEditing([line.length, line.length])
  }

  const stopEvent = (event: { stopPropagation: () => void }) => event.stopPropagation()
  const hasVisibleText = visibleDialogueBlocks(parseDialogueLine(line)).length > 0
  const typography = variantStyle[variant]
  const readClassName =
    [readOnly ? null : 'nodrag nopan', readScrollable ? 'nowheel' : null].filter(Boolean).join(' ') ||
    undefined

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
              ...typography,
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
          className={readClassName}
          tabIndex={readOnly ? undefined : 0}
          aria-label={readOnly ? undefined : `${label}, Entrée pour écrire`}
          onClick={onReadClick}
          onKeyDown={readOnly ? undefined : onReadKeyDown}
          onMouseEnter={readOnly ? undefined : () => setHovered(true)}
          onMouseLeave={readOnly ? undefined : () => setHovered(false)}
          style={{
            ...boxStyle,
            ...typography,
            cursor: readOnly ? 'default' : 'text',
            // Filet de survol en ombre interne : la mise en page ne bouge pas.
            boxShadow: hovered && !readOnly ? `inset 0 0 0 1px ${redesignHairline.strong}` : undefined,
            maxHeight,
            overflowY: maxHeight !== undefined ? (readScrollable ? 'auto' : 'hidden') : undefined,
          }}
        >
          {hasVisibleText ? (
            <DialogueLineText
              text={line}
              narrationStyle={variant === 'script' ? scriptNarrationStyle : undefined}
            />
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
