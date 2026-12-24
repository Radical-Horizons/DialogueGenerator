/**
 * Champ d'écriture sur place (stories 18.5a, 18.5b, 18.6) : le texte se lit mis en forme et
 * s'écrit en texte brut, `*…*` compris (D4). Un clic dans le texte rendu monte un `<textarea>`
 * non contrôlé, curseur posé à l'endroit cliqué ; chaque frappe part à l'écrivain de l'hôte,
 * sans brouillon. Deux enveloppes : `DialogueLineField` (réplique) et `DialogueChoiceField`
 * (texte d'une réponse). Locuteur et titre, d'une ligne, passent par `InSituLineField`.
 *
 * Réécrire une sélection (story 20.13) : CTRL+K sur une plage choisie dans le champ ouvert ou dans
 * le texte rendu ouvre la réécriture ; le champ revient en lecture, le diff se dessine dans le
 * texte rendu et la carte de consigne se pose dessous.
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
import { DialogueLineText, type DialogueLineHighlight, type DialogueLineRewrite } from '../shared/DialogueLineText'
import { acceptedRange, useRewriteStore, type ActiveRewrite } from '../../store/rewriteStore'
import type { RewriteSpanField } from '../../types/graph'
import { registerRewriteField } from './rewrite/rewriteRegistry'
import { RewriteCard } from './rewrite/RewriteCard'
import { RewriteDoneBar } from './rewrite/RewriteDoneBar'
import { useRewriteKeys } from './rewrite/useRewriteKeys'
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
import { lastInteractionWasKeyboard, lastInteractionWasTouch } from '../../utils/inputModality'
import {
  IN_SITU_FIELD_CLASS,
  IN_SITU_TOUCH_SELECTABLE_STYLE,
  IN_SITU_READ_CLASS,
  useCoarsePointerMatch,
} from '../../hooks/useGraphContextMenuLongPress'
import { InSituDoneButton } from './InSituDoneButton'
import { useKeepFieldAboveKeyboard } from './useKeepFieldAboveKeyboard'
import { chainStopProps, focusOpenedField, useChainOpen, useFieldChainHost } from './fieldChain'
import { useCloseOnBlur, useInSituEditing } from './useInSituEditing'

/** Écrit en minuscules : c'est aussi la description lue par le lecteur d'écran. */
export const IN_SITU_FIELD_HINT = 'Texte brut · Échap pour sortir'
/** Ouvert au doigt (story 20.18 lot B) : pas d'ÉCHAP sur un clavier logiciel, « Terminé » en sort. */
export const IN_SITU_FIELD_TOUCH_HINT = 'Texte brut'

/**
 * `card` / `script` : réplique (carte : serif 16 px ; bloc : serif 19 px, 1,6).
 * `choiceCard` / `choiceScript` : réponse (carte : sans 13,5 px, 1,5 ; bloc : sans 15 px, 1,55).
 * `cardTech` / `choiceCardTech` : carte en lentille Technique (story 20.9 lot B, board `Graphe`) ;
 * réplique en sans 12,5 px sur 2 lignes, réponse en sans 13 px sur une ligne, sans mise en forme.
 */
export type InSituTextVariant = 'card' | 'script' | 'choiceCard' | 'choiceScript' | 'cardTech' | 'choiceCardTech'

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
   * Focus pris ou perdu par le champ ouvert. Perdu par un appui, il l'est avant le repli
   * (`useCloseOnBlur`), donc avant que le clic n'agisse.
   */
  onFocusChange?: (focused: boolean) => void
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
  /** Réécrire une sélection (story 20.13) : ce que vise CTRL+K ; absent, pas de réécriture ici. */
  rewriteTarget?: { nodeId: string; field: RewriteSpanField; choiceKey?: string }
  /** Passages relevés par la relecture (story 20.14 lot B), soulignés dans la lecture. */
  highlights?: readonly DialogueLineHighlight[]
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
  // Bloc de script (board `Main`) : même corps que sa lecture ; taille et interligne de
  // l'apparence (story 20.16), 19 px et 1,6 par défaut.
  script: { ...lineBoxStyle, fontSize: 'var(--dg-reading-size, 19px)', lineHeight: 'var(--dg-reading-line, 1.6)' },
  choiceCard: { ...choiceBoxStyle, fontSize: '13.5px', lineHeight: 1.5 },
  choiceScript: { ...choiceBoxStyle, fontSize: '15px', lineHeight: 1.55 },
  cardTech: { ...choiceBoxStyle, fontSize: '12.5px', lineHeight: '19px', color: redesignText.muted },
  choiceCardTech: { ...choiceBoxStyle, fontSize: '13px', lineHeight: 1.5 },
}

/**
 * Lentille Technique : la lecture, d'un seul tenant, s'arrête à ce nombre de lignes (ellipse) ; le
 * champ monté pour écrire montre tout le texte.
 */
const READ_LINE_CLAMP: Partial<Record<InSituTextVariant, number>> = { cardTech: 2, choiceCardTech: 1 }

const clampStyle = (lines: number): CSSProperties => ({
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: lines,
  // Longhands : le raccourci `overflow`, retiré au retour en TEXTE, effacerait l'`overflowY` du cadre.
  overflowX: 'hidden',
  overflowY: 'hidden',
  whiteSpace: 'normal',
})

/** Didascalies du bloc de script en lecture : sans-serif, 15 px à la taille par défaut (story 20.16). */
const scriptNarrationStyle: CSSProperties = {
  margin: '3px 0',
  fontFamily: redesignFont.sans,
  fontSize: 'var(--dg-reading-direction-size, 15px)',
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

/** Champ ouvert au doigt : l'aide et « Terminé » sur une rangée (story 20.18 lot B). */
const touchHintRowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 9,
  marginTop: 9,
}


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

/** Ce que la lecture dessine de la réécriture, et sur quel texte. */
function rewriteView(rewrite: ActiveRewrite, value: string): { text: string; draw?: DialogueLineRewrite } {
  switch (rewrite.status) {
    case 'compose':
    case 'loading':
      return { text: value, draw: { mode: 'range', start: rewrite.start, end: rewrite.end } }
    case 'proposal':
      return {
        text: rewrite.baseText,
        draw: { mode: 'diff', start: rewrite.start, end: rewrite.end, changes: rewrite.changes, accepted: rewrite.accepted },
      }
    case 'accepted':
      return { text: value, draw: { mode: 'accepted', ...acceptedRange(rewrite) } }
    default:
      return { text: value }
  }
}

/** Carte de consigne : sous le bloc du Script, elle déborde comme sur le board ; sur la carte, non. */
const rewriteMargin = (variant: InSituTextVariant) =>
  variant === 'script' || variant === 'choiceScript' ? '9px -14px 0' : '9px -6px 0'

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
  onFocusChange,
  canStartEditing,
  readScrollable = true,
  editRequested = false,
  onEditRequestServed,
  rewriteTarget,
  highlights,
}: InSituTextFieldProps) {
  const [hovered, setHovered] = useState(false)
  const { active, open, close } = useInSituEditing(targetKey, readOnly, onEditingChange)
  const host = useFieldChainHost()
  // Anneau de focus du champ ouvert : seulement s'il a été ouvert au clavier (`:focus-visible`
  // vaut toujours pour un champ de texte, même ouvert au clic).
  const [keyboardRing, setKeyboardRing] = useState(false)
  // Ouvert au doigt (story 20.18 lot B) : « Terminé » visible, champ gardé au-dessus du clavier.
  const [touchOpened, setTouchOpened] = useState(false)
  const coarsePointer = useCoarsePointerMatch()
  const lastReadPointerRef = useRef('')
  const containerRef = useRef<HTMLDivElement>(null)
  const readRef = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const pendingSelectionRef = useRef<[number, number] | null>(null)
  const pendingScrollRef = useRef(0)
  const focusReadRef = useRef(false)
  const hintId = useId()
  const rewriteOwnerId = useId()
  const rewrite = useRewriteStore((state) =>
    state.active?.ownerId === rewriteOwnerId ? state.active : null,
  )
  const rewriteBusy =
    rewrite !== null && (rewrite.status === 'compose' || rewrite.status === 'loading' || rewrite.status === 'proposal')
  useRewriteKeys(rewrite !== null)

  const startEditing = (selection: [number, number]) => {
    if (readOnly) return
    pendingSelectionRef.current = selection
    pendingScrollRef.current = readRef.current?.scrollTop ?? 0
    setHovered(false)
    setKeyboardRing(lastInteractionWasKeyboard())
    setTouchOpened(lastInteractionWasTouch())
    open()
  }

  const valueRef = useRef(value)
  valueRef.current = value
  const startEditingRef = useRef(startEditing)
  startEditingRef.current = startEditing

  // CTRL+K : la plage sélectionnée du champ ouvert, ou du texte rendu (story 20.13).
  const activeRef = useRef(active)
  activeRef.current = active
  const closeRef = useRef(close)
  closeRef.current = close
  const rewriteNodeId = rewriteTarget?.nodeId
  const rewriteField = rewriteTarget?.field
  const rewriteChoiceKey = rewriteTarget?.choiceKey
  useEffect(() => {
    const container = containerRef.current
    if (readOnly || !container || !rewriteNodeId || !rewriteField) return
    const openRange = (start: number, end: number) => {
      const opened = useRewriteStore.getState().open({
        ownerId: rewriteOwnerId,
        nodeId: rewriteNodeId,
        field: rewriteField,
        choiceKey: rewriteChoiceKey ?? null,
        start,
        end,
      })
      if (opened && activeRef.current) closeRef.current()
      return opened
    }
    return registerRewriteField({
      container,
      target: { nodeId: rewriteNodeId, field: rewriteField, choiceKey: rewriteChoiceKey ?? null },
      editRange: (start, end) => {
        if (canStartEditingRef.current && !canStartEditingRef.current()) return false
        const length = valueRef.current.length
        startEditingRef.current([Math.min(start, length), Math.min(end, length)])
        return true
      },
      selection: () => {
        const field = fieldRef.current
        if (activeRef.current && field && document.activeElement === field) {
          return [field.selectionStart, field.selectionEnd]
        }
        const read = readRef.current
        const native = window.getSelection()
        if (!read || !native || native.isCollapsed) return null
        if (!read.contains(native.anchorNode) || !read.contains(native.focusNode)) return null
        const [start, end] = projectedSelection(read, valueRef.current)
        return start < end ? [start, end] : null
      },
      openRange,
      openWhole: () => openRange(0, valueRef.current.length),
    })
  }, [readOnly, rewriteNodeId, rewriteField, rewriteChoiceKey, rewriteOwnerId])

  // Le champ qui portait la réécriture disparaît : elle se ferme sans rien écrire.
  useEffect(
    () => () => {
      const store = useRewriteStore.getState()
      if (store.active?.ownerId === rewriteOwnerId) store.close()
    },
    [rewriteOwnerId],
  )

  // Atteint par TAB dans la chaîne de l'hôte : curseur en fin (story 18.9).
  useChainOpen(containerRef, host.chain && !readOnly && !active, () => {
    if (canStartEditing && !canStartEditing()) return
    startEditing([valueRef.current.length, valueRef.current.length])
  })
  const onEditRequestServedRef = useRef(onEditRequestServed)
  onEditRequestServedRef.current = onEditRequestServed
  const canStartEditingRef = useRef(canStartEditing)
  canStartEditingRef.current = canStartEditing
  useEffect(() => {
    if (!editRequested) return
    // Consommée même refusée : une demande servie plus tard ouvrirait un champ inattendu.
    onEditRequestServedRef.current?.()
    if (readOnly) return
    if (canStartEditingRef.current && !canStartEditingRef.current()) return
    const end = valueRef.current.length
    pendingSelectionRef.current = [end, end]
    pendingScrollRef.current = readRef.current?.scrollHeight ?? 0
    setHovered(false)
    setKeyboardRing(lastInteractionWasKeyboard())
    setTouchOpened(lastInteractionWasTouch())
    open()
  }, [editRequested, readOnly, open])

  const touchEditing = active && !rewrite && touchOpened
  useKeepFieldAboveKeyboard(containerRef, touchEditing)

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
    field.setSelectionRange(selection[0], selection[1])
    focusOpenedField(field)
    field.scrollTop = pendingScrollRef.current
  }, [active])

  const closeOnBlur = useCloseOnBlur(active, fieldRef, close)

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    event.preventDefault()
    focusReadRef.current = true
    close()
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
    // Pendant la proposition, le texte rendu n'est que le diff : un clic n'y écrit rien.
    if (rewriteBusy) return
    // Retoucher après une acceptation ou un refus : le pied de la réécriture s'en va.
    if (rewrite) useRewriteStore.getState().close()
    // MAJ (multi-sélection) et CTRL (ouvrir dans le graphe) restent à l'hôte.
    if (event.shiftKey || event.ctrlKey || event.metaKey) return
    if (canStartEditing && !canStartEditing()) return
    startEditing(projectedSelection(readRef.current, value))
  }

  const onReadKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ' && event.key !== 'F2') return
    // Touche tenue : le champ s'ouvre une fois, ses répétitions n'écrivent rien dedans.
    if (event.key !== 'F2' && event.repeat) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (rewriteBusy) return
    if (canStartEditing && !canStartEditing()) return
    event.preventDefault()
    event.stopPropagation()
    if (rewrite) useRewriteStore.getState().close()
    startEditing([value.length, value.length])
  }

  const stopEvent = (event: { stopPropagation: () => void }) => event.stopPropagation()
  // Appui long au doigt sur le texte rendu : le menu de la carte ne s'ouvre pas, la sélection
  // native reste. Le clic droit de la souris garde le menu.
  const onReadPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    lastReadPointerRef.current = event.pointerType
  }
  const onReadContextMenu = (event: MouseEvent<HTMLDivElement>) => {
    if (lastReadPointerRef.current === 'touch' || lastReadPointerRef.current === 'pen') event.stopPropagation()
  }
  const view = rewrite ? rewriteView(rewrite, value) : { text: value }
  const hasVisibleText = visibleDialogueBlocks(parseDialogueLine(view.text)).length > 0
  const boxStyle = variantStyle[variant]
  const readClamp = READ_LINE_CLAMP[variant]
  const readClassName = [IN_SITU_READ_CLASS, readOnly ? null : 'nodrag nopan', readScrollable ? 'nowheel' : null]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      ref={containerRef}
      data-testid={`${testIdPrefix}-field`}
      data-editing={active ? 'true' : undefined}
      data-rewrite-status={rewrite?.status}
      {...(host.chain && !readOnly ? chainStopProps : {})}
    >
      {active && !rewrite ? (
        <>
          <textarea
            ref={fieldRef}
            data-store-undo
            data-focus-ring={keyboardRing ? '' : undefined}
            className={`nodrag nopan nowheel ${IN_SITU_FIELD_CLASS}`}
            aria-label={label}
            aria-describedby={describedBy ? `${hintId} ${describedBy}` : hintId}
            placeholder={fieldPlaceholder}
            defaultValue={value}
            // Le lore (« Uresaïr », « Valkazer ») serait souligné en rouge en permanence.
            spellCheck={false}
            onChange={(event) => onCommit(event.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            // Sans toucher au focus demandé par ÉCHAP, si le retrait du champ émet aussi un blur.
            onBlur={() => {
              onFocusChange?.(false)
              closeOnBlur()
            }}
            onFocus={() => onFocusChange?.(true)}
            onDoubleClick={stopEvent}
            onContextMenu={stopEvent}
            style={{
              ...boxStyle,
              resize: 'none',
              border: 'none',
              background: redesignSurface.panel,
              boxShadow: `inset 0 0 0 1px ${redesignAccent.base}`,
              caretColor: redesignAccent.base,
              overflowY: maxHeight !== undefined ? 'auto' : 'hidden',
            }}
          />
          {touchEditing ? (
            <span style={touchHintRowStyle}>
              <span id={hintId} style={{ ...hintStyle, marginTop: 0 }}>
                {IN_SITU_FIELD_TOUCH_HINT}
              </span>
              <InSituDoneButton fieldRef={fieldRef} testId={`${testIdPrefix}-done`} />
            </span>
          ) : (
            <span id={hintId} style={hintStyle}>
              {IN_SITU_FIELD_HINT}
            </span>
          )}
        </>
      ) : (
        <div
          ref={readRef}
          data-testid={`${testIdPrefix}-read`}
          role={readOnly ? undefined : 'button'}
          className={readClassName}
          tabIndex={readOnly ? undefined : host.tabbable ? 0 : -1}
          aria-label={readOnly ? undefined : `${label}, Entrée pour écrire`}
          aria-describedby={describedBy}
          onPointerDown={onReadPointerDown}
          onContextMenu={onReadContextMenu}
          onClick={onReadClick}
          onKeyDown={readOnly ? undefined : onReadKeyDown}
          onMouseEnter={readOnly ? undefined : () => setHovered(true)}
          onMouseLeave={readOnly ? undefined : () => setHovered(false)}
          style={{
            ...boxStyle,
            ...(coarsePointer ? IN_SITU_TOUCH_SELECTABLE_STYLE : null),
            cursor: readOnly ? 'default' : 'text',
            // Filet de survol en ombre interne : la mise en page ne bouge pas.
            boxShadow: hovered && !readOnly ? `inset 0 0 0 1px ${redesignHairline.strong}` : undefined,
            maxHeight,
            overflowY: maxHeight !== undefined ? (readScrollable ? 'auto' : 'hidden') : undefined,
            ...(readClamp !== undefined ? clampStyle(readClamp) : null),
          }}
        >
          {hasVisibleText ? (
            <DialogueLineText
              text={view.text}
              narrationStyle={variant === 'script' ? scriptNarrationStyle : undefined}
              plain={readClamp !== undefined}
              rewrite={view.draw}
              highlights={view.draw ? undefined : highlights}
            />
          ) : (
            <span style={emptyStyle}>{readOnly ? emptyReadOnly : readPlaceholder}</span>
          )}
        </div>
      )}
      {rewriteBusy && rewrite && <RewriteCard rewrite={rewrite} margin={rewriteMargin(variant)} />}
      {rewrite && (rewrite.status === 'accepted' || rewrite.status === 'refused') && (
        <RewriteDoneBar rewrite={rewrite} margin={rewriteMargin(variant)} />
      )}
    </div>
  )
}
