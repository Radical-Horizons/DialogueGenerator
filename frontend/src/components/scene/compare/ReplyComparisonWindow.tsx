/**
 * « Comparer deux répliques » (story 12.2, board `Comparer`) : la liste des autres répliques, puis
 * les deux colonnes, une rangée par critère. Lue dans le document ouvert à chaque changement (lot
 * posé, annulation), sans rien écrire ni demander au serveur ; refaite seulement si le contenu d'une
 * des deux répliques a changé.
 *
 * Une seule fenêtre pour les deux temps : le même élément `aria-modal` reste en place, le focus
 * n'en sort pas quand la seconde réplique est choisie. Aucune touche n'atteint la scène.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useGraphStore } from '../../../store/graphStore'
import { useReplyComparisonStore } from '../../../store/replyComparisonStore'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignPalette,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import {
  compareReplies,
  replyContent,
  type ComparedChoice,
  type ComparedText,
  type ComparisonRow,
  type ReplyContent,
} from '../../../utils/replyComparison'
import { readNodes, scriptNodeTitle, type ScriptNode } from '../../../utils/scriptPath'
import { ComparisonMarkText, DialogueLineText } from '../../shared/DialogueLineText'
import { ModalFocusTrap } from '../../shared/ModalFocusTrap'
import { monoText } from '../script/scriptModel'
import { COMPARISON_LABELS as L } from './comparisonLabels'
import { focusReply } from './focusReply'
import { ReplyComparisonPicker } from './ReplyComparisonPicker'

/** Fenêtre à côté de la palette : au-dessus de la scène, de ses tiroirs et de ses menus. */
const WINDOW_Z_INDEX = 10100

/**
 * Au-dessus de `body` et sous `document` : les champs de la fenêtre ont lu la touche, les écouteurs
 * de la scène (raccourcis, Script, React Flow) pas encore. Ceux de la réécriture, en capture sur
 * `window`, s'effacent d'eux-mêmes (`isComparingReplies`). TAB et ÉCHAP sont lus avant, par
 * `ModalFocusTrap`.
 */
function useKeysKeptInside(): void {
  useEffect(() => {
    const root = document.documentElement
    const stop = (event: KeyboardEvent) => {
      event.stopPropagation()
      // Sans la palette, CTRL+K irait à la barre d'adresse du navigateur.
      if ((event.ctrlKey || event.metaKey) && event.key?.toLowerCase() === 'k') event.preventDefault()
    }
    root.addEventListener('keydown', stop)
    return () => root.removeEventListener('keydown', stop)
  }, [])
}

export interface ReplyComparisonWindowProps {
  firstId: string
  /** `null` : la liste demande la seconde réplique. */
  secondId: string | null
  onClose: () => void
  onGoTo: (nodeId: string) => void
}

export function ReplyComparisonWindow({ firstId, secondId, onClose, onGoTo }: ReplyComparisonWindowProps) {
  useKeysKeptInside()
  const panelRef = useRef<HTMLDivElement>(null)
  const documentNodes = useGraphStore((state) => (state.document as { nodes?: unknown } | null)?.nodes)
  const nodes = useMemo(() => readNodes(documentNodes), [documentNodes])
  const first = nodes.find((node) => node.id === firstId)
  const second = secondId === null ? undefined : nodes.find((node) => node.id === secondId)

  // La seconde réplique choisie, la liste part avec le focus : il reste à la fenêtre.
  const picking = secondId === null
  // Figé : le piège de focus se réinstalle, et rend le focus à l'ouvreur, quand cette valeur change.
  const [initialFocus] = useState<'first' | 'panel'>(picking ? 'first' : 'panel')
  const wasPicking = useRef(picking)
  useLayoutEffect(() => {
    if (wasPicking.current && !picking) panelRef.current?.focus({ preventScroll: true })
    wasPicking.current = picking
  }, [picking])

  // Fermée : le focus revient à l'ouvreur, à la réplique s'il a disparu (menu d'une carte), ou va à
  // la réplique d'« aller à ». Lu au montage, le store est déjà vidé à la fermeture.
  const [trigger] = useState(() => useReplyComparisonStore.getState().trigger)
  const firstIdRef = useRef(firstId)
  firstIdRef.current = firstId
  const goingTo = useRef<string | null>(null)
  useEffect(
    () => () => {
      const target = goingTo.current
      // Après `ModalFocusTrap`, qui rend le focus à l'élément qui l'avait à l'ouverture.
      queueMicrotask(() => {
        if (target !== null) {
          focusReply(target, { wait: true })
          return
        }
        const active = document.activeElement
        if (active && active !== document.body) return
        if (trigger?.isConnected) trigger.focus({ preventScroll: true })
        if (document.activeElement === trigger) return
        focusReply(firstIdRef.current, { wait: false })
      })
    },
    [trigger],
  )
  const goTo = useCallback(
    (nodeId: string) => {
      goingTo.current = nodeId
      onClose()
      onGoTo(nodeId)
    },
    [onClose, onGoTo],
  )

  // Un texte sélectionné jusque sur le voile ne ferme pas : l'appui doit y avoir commencé.
  const pressedOnVeil = useRef(false)

  return createPortal(
    <ModalFocusTrap onClose={onClose} initialFocus={initialFocus}>
      <div
        data-testid="reply-comparison-veil"
        onMouseDown={(event) => {
          pressedOnVeil.current = event.target === event.currentTarget
        }}
        onClick={(event) => {
          if (pressedOnVeil.current && event.target === event.currentTarget) onClose()
        }}
        style={{ position: 'fixed', inset: 0, zIndex: WINDOW_Z_INDEX, background: redesignPalette.scrim }}
      >
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label={picking ? L.pickerTitle : L.title}
          data-testid="reply-comparison"
          tabIndex={-1}
          className="dg-focus-panel"
          style={{
            position: 'absolute',
            top: picking ? 56 : 40,
            left: '50%',
            transform: 'translateX(-50%)',
            width: `min(${picking ? 680 : 1100}px, calc(100vw - 32px))`,
            maxHeight: picking ? 'calc(100vh - 72px)' : 'min(790px, calc(100vh - 56px))',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            background: redesignSurface.panel,
            border: `1px solid ${redesignHairline.chip}`,
            borderRadius: redesignRadius.frame,
            boxShadow: redesignPalette.shadow,
            overflow: 'hidden',
            fontFamily: redesignFont.sans,
            // Celui de la maquette, pas celui de la page : les rangées en dépendent.
            lineHeight: 'normal',
            color: redesignText.body,
          }}
        >
          {first && picking && (
            <ReplyComparisonPicker
              nodes={nodes}
              firstId={firstId}
              title={scriptNodeTitle(first)}
              onChoose={(nodeId) => useReplyComparisonStore.getState().choose(nodeId)}
            />
          )}
          {first && second && <ComparisonColumns first={first} second={second} onClose={onClose} onGoTo={goTo} />}
        </div>
      </div>
    </ModalFocusTrap>,
    document.body,
  )
}

/** Les nœuds du document sont recréés à chaque projection du graphe : la clé est leur contenu. */
function useComparison(first: ScriptNode, second: ScriptNode) {
  const firstKey = useMemo(() => JSON.stringify(replyContent(first)), [first])
  const secondKey = useMemo(() => JSON.stringify(replyContent(second)), [second])
  return useMemo(
    () => compareReplies(JSON.parse(firstKey) as ReplyContent, JSON.parse(secondKey) as ReplyContent),
    [firstKey, secondKey],
  )
}

const columnsStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '128px minmax(0, 1fr) minmax(0, 1fr)',
}
const contentsStyle: CSSProperties = { display: 'contents' }

function ComparisonColumns({
  first,
  second,
  onClose,
  onGoTo,
}: {
  first: ScriptNode
  second: ScriptNode
  onClose: () => void
  onGoTo: (nodeId: string) => void
}) {
  const { rows, different } = useComparison(first, second)
  const replies = [first, second]
  return (
    <>
      <div
        style={{
          flex: 'none',
          minHeight: 54,
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          gap: 20,
          padding: '9px 20px',
          borderBottom: `1px solid ${redesignHairline.strong}`,
        }}
      >
        <span style={{ fontSize: '15px', fontWeight: 600, color: redesignText.strong }}>{L.title}</span>
        <span role="status" style={{ ...monoText(10.5, '0.08em'), color: redesignText.secondary }}>
          {L.summary(different, rows.length)}
        </span>
        <span style={{ flex: 1 }} />
        {different > 0 && (
          <span style={{ fontSize: '12px', color: redesignText.secondary }}>
            <ComparisonMarkText>souligné</ComparisonMarkText> : absent de l’autre réplique à cet endroit
          </span>
        )}
        <button
          type="button"
          onClick={onClose}
          style={{
            height: 30,
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            padding: '0 9px 0 14px',
            borderRadius: redesignRadius.control,
            border: `1px solid ${redesignControl.border}`,
            background: 'transparent',
            color: redesignText.body,
            fontFamily: 'inherit',
            fontSize: '13px',
            cursor: 'pointer',
          }}
        >
          Fermer <span style={{ ...monoText(), color: redesignText.secondary }}>ÉCHAP</span>
        </button>
      </div>
      {different === 0 && (
        <p
          style={{
            flex: 'none',
            margin: 0,
            padding: '14px 20px',
            borderBottom: `1px solid ${redesignHairline.strong}`,
            fontSize: '14px',
            lineHeight: 1.5,
            color: redesignText.strong,
          }}
        >
          <span aria-hidden="true" style={{ fontFamily: redesignFont.mono, color: redesignText.secondary }}>
            ={'\u00a0 '}
          </span>
          {L.sameContent}
        </p>
      )}
      {/* Arrêt de TAB : deux longues répliques défilent aussi au clavier. */}
      <div
        role="region"
        aria-label="Les deux répliques"
        data-testid="reply-comparison-rows"
        tabIndex={0}
        style={{ minHeight: 0, overflowY: 'auto' }}
      >
        <div role="table" aria-label={L.title} style={columnsStyle}>
          {rows.map((row, index) => (
            <div key={row.label} role="row" data-row={row.label} data-same={row.same} style={contentsStyle}>
              <RowLabel row={row} first={index === 0} />
              {([0, 1] as const).map((side) => (
                <div key={side} role="cell" style={cellStyle(row, index === 0)}>
                  <RowCell row={row} side={side} reply={replies[side]} onGoTo={onGoTo} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </>
  )
}

const rowPadding = (row: ComparisonRow) => (row.kind === 'line' || row.kind === 'choice' ? 14 : 9)
const rowBorder = (first: boolean) => `1px solid ${first ? 'transparent' : redesignHairline.strong}`

const cellStyle = (row: ComparisonRow, first: boolean): CSSProperties => ({
  minWidth: 0,
  padding: `${rowPadding(row)}px 20px`,
  borderTop: rowBorder(first),
  borderLeft: `1px solid ${redesignHairline.strong}`,
  overflowWrap: 'anywhere',
})

function RowLabel({ row, first }: { row: ComparisonRow; first: boolean }) {
  const form = 'form' in row ? row.form : null
  return (
    <div
      role="rowheader"
      style={{
        padding: `${rowPadding(row)}px 9px ${rowPadding(row)}px 20px`,
        borderTop: rowBorder(first),
        display: 'flex',
        flexDirection: 'column',
        gap: 5,
        ...monoText(10, '0.08em'),
      }}
    >
      <span style={{ color: redesignText.secondary }}>{row.label}</span>
      <span style={{ color: row.same ? redesignText.muted : redesignAccent.text }}>{row.same ? L.same : L.different}</span>
      {form && <span style={{ color: redesignText.secondary }}>{L.form[form]}</span>}
    </div>
  )
}

const Placeholder = ({ children }: { children: ReactNode }) => (
  <span style={{ fontSize: '13px', color: redesignText.muted }}>{children}</span>
)

/** Titre et locuteur : texte brut, un astérisque y est un caractère. */
function MarkedText({ text, marks }: ComparedText) {
  const pieces: ReactNode[] = []
  let position = 0
  for (const mark of marks) {
    if (mark.start > position) pieces.push(text.slice(position, mark.start))
    pieces.push(<ComparisonMarkText key={mark.start}>{text.slice(mark.start, mark.end)}</ComparisonMarkText>)
    position = mark.end
  }
  pieces.push(text.slice(position))
  return <>{pieces}</>
}

/** Capitales de la maquette, sauf quand seule la casse distingue les deux noms. */
const speakerCase = ([left, right]: readonly [ComparedText, ComparedText]): CSSProperties['textTransform'] =>
  left.text !== right.text && left.text.toUpperCase() === right.text.toUpperCase() ? 'none' : 'uppercase'

function RowCell({
  row,
  side,
  reply,
  onGoTo,
}: {
  row: ComparisonRow
  side: 0 | 1
  reply: ScriptNode
  onGoTo: (nodeId: string) => void
}) {
  switch (row.kind) {
    case 'title': {
      return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={{ flex: 1, minWidth: 0, fontSize: '15px', fontWeight: 600, color: redesignText.strong }}>
            <MarkedText {...row.cells[side]} />
          </span>
          <button
            type="button"
            aria-label={L.goToLabel(row.cells[side].text.trim())}
            onClick={() => onGoTo(reply.id)}
            style={{
              flex: 'none',
              height: 24,
              padding: '0 5px',
              border: 'none',
              background: 'transparent',
              fontFamily: 'inherit',
              fontSize: '12px',
              color: redesignAccent.text,
              cursor: 'pointer',
            }}
          >
            {L.goTo}
          </button>
        </div>
      )
    }
    case 'speaker': {
      const cell = row.cells[side]
      return (
        <span style={{ ...monoText(11), lineHeight: 1.6, color: redesignText.body }}>
          {cell.text.trim() ? (
            <span style={{ textTransform: speakerCase(row.cells) }}>
              <MarkedText {...cell} />
            </span>
          ) : (
            <span style={{ color: redesignText.muted }}>{L.emptySpeaker}</span>
          )}
        </span>
      )
    }
    case 'line': {
      const cell = row.cells[side]
      if (!cell.text.trim()) return <Placeholder>{L.emptyLine}</Placeholder>
      return (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
            fontFamily: redesignFont.serif,
            fontSize: '18px',
            lineHeight: 1.5,
            color: redesignText.dialogue,
          }}
        >
          <DialogueLineText text={cell.text} comparison={cell.marks} />
        </div>
      )
    }
    case 'mechanics':
      return (
        <span style={{ ...monoText(11), lineHeight: 1.6, color: redesignText.body }}>
          {row.cells[side].map((part, index) => (
            <span key={part.label}>
              {index > 0 && ' · '}
              {part.label} {part.marked ? <ComparisonMarkText>{part.value}</ComparisonMarkText> : part.value}
            </span>
          ))}
        </span>
      )
    case 'choice': {
      const cell = row.cells[side]
      return cell ? <ChoiceCell choice={cell} /> : <Placeholder>{L.noChoice(row.label)}</Placeholder>
    }
  }
}

function ChoiceCell({ choice }: { choice: ComparedChoice }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      {choice.text.trim() ? (
        <span style={{ fontSize: '14px', lineHeight: 1.5, color: redesignText.body }}>
          <DialogueLineText text={choice.text} comparison={choice.marks} />
        </span>
      ) : (
        <Placeholder>{L.emptyChoice}</Placeholder>
      )}
      {(choice.onlyHere || choice.chips.length > 0) && (
        <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '5px 9px', ...monoText() }}>
          {choice.onlyHere && <span style={{ color: redesignAccent.text }}>{L.onlyHere}</span>}
          {choice.chips.map((chip, index) => (
            <span
              key={index}
              data-chip-marked={chip.marked || undefined}
              style={{
                minHeight: 20,
                boxSizing: 'border-box',
                display: 'inline-flex',
                alignItems: 'center',
                padding: '1px 9px',
                borderRadius: 99,
                border: `1px solid ${chip.marked ? redesignAccent.text : redesignHairline.chip}`,
                background: chip.marked ? redesignPalette.highlight : 'transparent',
                color: chip.marked ? redesignText.strong : redesignText.secondary,
                ...(chip.marked ? { textDecoration: 'underline', textUnderlineOffset: 3 } : null),
              }}
            >
              {chip.label}
            </span>
          ))}
        </span>
      )}
    </div>
  )
}
