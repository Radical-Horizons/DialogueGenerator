/**
 * Champ d'écriture sur place d'un texte (stories 18.5a, 18.5b, 18.6) : il se lit mis en forme et
 * s'écrit en texte brut, `*…*` compris (D4). Ouverture, écriture, sortie et focus sont ceux de tout
 * champ écrit sur place (`useInSituField`). Propre à celui-ci : ENTRÉE reste au texte, le clic se
 * projette du texte rendu au texte brut, le champ grandit et défile, une demande d'édition peut
 * l'ouvrir, et une sélection peut se réécrire par CTRL+K (`rewrite/useFieldRewrite.ts`). Deux
 * enveloppes : `DialogueLineField` (réplique) et `DialogueChoiceField` (texte d'une réponse).
 */
import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from 'react'
import { DialogueLineText, type DialogueLineHighlight } from '../shared/DialogueLineText'
import { RewriteCard } from './rewrite/RewriteCard'
import { RewriteDoneBar } from './rewrite/RewriteDoneBar'
import {
  isRewriteDone,
  rewriteView,
  useFieldRewrite,
  useRewriteGestures,
  type RewriteTarget,
} from './rewrite/useFieldRewrite'
import { redesignAccent, redesignSurface } from '../../theme/redesignTokens'
import { parseDialogueLine, visibleDialogueBlocks } from '../../utils/dialogueLineBlocks'
import { projectedSelection } from '../../utils/projectedSelection'
import { IN_SITU_READ_CLASS } from '../../hooks/useGraphContextMenuLongPress'
import { InSituDoneButton } from './InSituDoneButton'
import {
  clampStyle,
  emptyStyle,
  hintStyle,
  READ_LINE_CLAMP,
  scriptNarrationStyle,
  touchHintRowStyle,
  variantStyle,
  type InSituTextVariant,
} from './inSituTextStyles'
import { useInSituField, useInSituFocus } from './useInSituField'
import { useKeepFieldAboveKeyboard } from './useKeepFieldAboveKeyboard'

/** Écrit en minuscules : c'est aussi la description lue par le lecteur d'écran. */
export const IN_SITU_FIELD_HINT = 'Texte brut · Échap pour sortir'
/** Ouvert au doigt (story 20.18 lot B) : pas d'ÉCHAP sur un clavier logiciel, « Terminé » en sort. */
export const IN_SITU_FIELD_TOUCH_HINT = 'Texte brut'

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
  rewriteTarget?: RewriteTarget
  /** Passages relevés par la relecture (story 20.14 lot B), soulignés dans la lecture. */
  highlights?: readonly DialogueLineHighlight[]
}

/** Le champ prend la hauteur de son texte, jusqu'à `maxHeight` où il défile. */
function useGrowingHeight(
  fieldRef: RefObject<HTMLTextAreaElement>,
  value: string,
  active: boolean,
  maxHeight: number | undefined
): void {
  useLayoutEffect(() => {
    const field = fieldRef.current
    if (!field) return
    field.style.height = 'auto'
    const height = field.scrollHeight
    field.style.height = `${maxHeight !== undefined ? Math.min(height, maxHeight) : height}px`
  }, [fieldRef, value, active, maxHeight])
}

const toUnixLines = (text: string) => text.replace(/\r\n?/g, '\n')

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
  const containerRef = useRef<HTMLDivElement>(null)
  /** Défilement que le champ reprend en s'ouvrant : celui de la lecture. */
  const scrollRef = useRef(0)
  const hintId = useId()
  const { ownerId, rewrite, busy, dismissDone } = useFieldRewrite()

  const field = useInSituField<HTMLDivElement, HTMLTextAreaElement>({
    value,
    onCommit,
    targetKey,
    readOnly,
    onEditingChange,
    canStartEditing: () => !busy && (canStartEditing?.() ?? true),
    chainStopRef: containerRef,
    selectionAtClick: (event) => projectedSelection(event.currentTarget, value),
    cleanPaste: toUnixLines,
    onOpen: (read) => {
      scrollRef.current = read?.scrollTop ?? 0
      dismissDone()
    },
  })
  const { active, readRef, fieldRef } = field
  const writing = active && !rewrite
  useRewriteGestures({
    ownerId,
    rewriting: rewrite !== null,
    containerRef,
    field,
    value,
    target: readOnly ? undefined : rewriteTarget,
  })

  const editRequestRef = useRef({ onEditRequestServed, openAtEnd: field.openAtEnd })
  editRequestRef.current = { onEditRequestServed, openAtEnd: field.openAtEnd }
  useEffect(() => {
    if (!editRequested) return
    // Consommée même refusée : une demande servie plus tard ouvrirait un champ inattendu.
    editRequestRef.current.onEditRequestServed?.()
    if (editRequestRef.current.openAtEnd()) scrollRef.current = readRef.current?.scrollHeight ?? 0
  }, [editRequested, readOnly, targetKey, readRef])

  // Lecture qui ne défile pas : elle reprend au début (carte désélectionnée).
  useLayoutEffect(() => {
    if (!readScrollable && readRef.current) readRef.current.scrollTop = 0
  }, [readScrollable, value, active, readRef])

  useGrowingHeight(fieldRef, value, active, maxHeight)
  useInSituFocus(field)
  useLayoutEffect(() => {
    if (active && fieldRef.current) fieldRef.current.scrollTop = scrollRef.current
  }, [active, fieldRef])
  useKeepFieldAboveKeyboard(containerRef, writing && field.openedByTouch)

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Escape') return
    event.stopPropagation()
    event.preventDefault()
    field.closeToRead()
  }

  const view = rewriteView(rewrite, value)
  const visibleText = visibleDialogueBlocks(parseDialogueLine(view.text))
    .map(({ text }) => text)
    .join(' ')
    .replace(/\s+/g, ' ')
  /** Le nom d'un bouton remplace son contenu : sans le texte, un lecteur d'écran ne lirait que « Entrée pour écrire ». */
  const readName = `${label} : ${visibleText || readPlaceholder}, Entrée pour écrire`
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
      {...field.chainProps}
    >
      {writing ? (
        <>
          <textarea
            {...field.fieldProps}
            className={`${field.fieldProps.className} nowheel`}
            aria-label={label}
            aria-describedby={describedBy ? `${hintId} ${describedBy}` : hintId}
            placeholder={fieldPlaceholder}
            onKeyDown={onKeyDown}
            onFocus={() => onFocusChange?.(true)}
            onBlur={() => {
              onFocusChange?.(false)
              field.fieldProps.onBlur()
            }}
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
          {field.openedByTouch ? (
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
          {...field.readProps}
          data-testid={`${testIdPrefix}-read`}
          className={readClassName}
          aria-label={readOnly ? undefined : readName}
          aria-describedby={describedBy}
          onClick={(event) => {
            // Même sans ouvrir (MAJ+clic qui sélectionne) : tant que le pied est là, ÉCHAP et CTRL+Z sont à lui.
            if (!readOnly) dismissDone()
            field.openByClick(event)
          }}
          onKeyDown={readOnly ? undefined : field.openByKey}
          style={{
            ...boxStyle,
            cursor: readOnly ? 'default' : 'text',
            ...field.readStyle,
            maxHeight,
            overflowY: maxHeight !== undefined ? (readScrollable ? 'auto' : 'hidden') : undefined,
            ...(readClamp !== undefined ? clampStyle(readClamp) : null),
          }}
        >
          {visibleText ? (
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
      {busy && rewrite && <RewriteCard rewrite={rewrite} margin={rewriteMargin(variant)} />}
      {rewrite && isRewriteDone(rewrite) && <RewriteDoneBar rewrite={rewrite} margin={rewriteMargin(variant)} />}
    </div>
  )
}
