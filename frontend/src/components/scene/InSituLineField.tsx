/**
 * Champ d'écriture d'une ligne sur place (story 18.7) : locuteur et titre. Ouverture, écriture,
 * sortie et focus sont ceux de tout champ écrit sur place (`useInSituField`). Propre à celui-ci :
 * ENTRÉE sort aussi, un collage perd ses retours à la ligne, des suggestions peuvent s'offrir
 * (`useLineSuggestions`) et la typographie est celle de l'hôte, en lecture comme en écriture. Deux
 * enveloppes : `DialogueSpeakerField` et `DialogueTitleField`.
 *
 * La lecture ne porte pas `nodrag` : dans l'en-tête d'une carte, elle reste la zone qui se glisse,
 * d'où le clic rejoué (`useReplayedClick`).
 */
import { useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { redesignAccent, redesignSurface, redesignText } from '../../theme/redesignTokens'
import { IN_SITU_READ_CLASS } from '../../hooks/useGraphContextMenuLongPress'
import { InSituDoneButton } from './InSituDoneButton'
import { useKeepFieldAboveKeyboard } from './useKeepFieldAboveKeyboard'
import { useChainLeave, useFieldChainHost } from './fieldChain'
import { InSituSuggestionList } from './InSituSuggestionList'
import { useInSituField, useInSituFocus } from './useInSituField'
import { useLineSuggestions, type SuggestionSearch } from './useLineSuggestions'
import { useReplayedClick } from './useReplayedClick'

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
  openSuggestions?: () => SuggestionSearch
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
  const shown = value.trim() ? value : fallbackText
  const { onExit } = useFieldChainHost()
  const hintId = useId()
  const writingRef = useRef<HTMLSpanElement>(null)
  const doneRef = useRef<HTMLSpanElement>(null)
  /** Texte du champ ouvert, qui lui donne sa largeur. */
  const [draft, setDraft] = useState('')
  const suggestions = useLineSuggestions(value)
  const replayedClick = useReplayedClick()

  const field = useInSituField<HTMLSpanElement, HTMLInputElement>({
    value,
    shown,
    onCommit,
    targetKey,
    readOnly,
    onEditingChange,
    canStartEditing,
    selectionAtClick: (event) => {
      const caret = shown ? caretAt(event.currentTarget, event.clientX) : 0
      return [caret, caret]
    },
    cleanPaste: toSingleLine,
    onOpen: () => suggestions.start(openSuggestions?.() ?? null),
    onFieldText: (text, typed) => {
      setDraft(text)
      suggestions.filter(typed ? text : '')
    },
  })
  useInSituFocus(field)
  useKeepFieldAboveKeyboard(doneRef, field.openedByTouch)

  const takeHighlighted = () => {
    if (suggestions.highlighted !== undefined) field.write(suggestions.highlighted)
  }
  // TAB vers l'arrêt suivant : la suggestion surlignée est prise, comme avec ENTRÉE.
  useChainLeave(writingRef, field.inChain && field.active, takeHighlighted)

  /** ENTRÉE ou ÉCHAP : le focus revient à l'hôte (la carte) s'il le demande, sinon à la lecture. */
  const leave = () => {
    if (!onExit) return field.closeToRead()
    field.close()
    onExit()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || suggestions.onArrowKey(event)) return
    if (event.key !== 'Enter' && event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'Enter') takeHighlighted()
    leave()
  }

  const textTransform = uppercase ? 'uppercase' : 'none'

  if (field.active) {
    const textStyle: CSSProperties = {
      gridArea: '1 / 1',
      minWidth: 0,
      font: 'inherit',
      letterSpacing: 'inherit',
      textTransform,
    }
    return (
      <span
        ref={writingRef}
        data-testid={`${testIdPrefix}-field`}
        data-editing="true"
        {...field.chainProps}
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
          {...field.fieldProps}
          {...suggestions.inputProps}
          type="text"
          aria-label={label}
          aria-describedby={hintId}
          autoComplete="off"
          // Clavier logiciel : ENTRÉE sort du champ, la touche le dit.
          enterKeyHint="done"
          placeholder={placeholder}
          onKeyDown={onKeyDown}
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
        {field.openedByTouch && (
          // Sous le champ, par-dessus ce qui suit : l'en-tête garde sa hauteur.
          <span ref={doneRef} style={{ position: 'absolute', top: 'calc(100% + 5px)', right: -4, zIndex: 3 }}>
            <InSituDoneButton
              fieldRef={field.fieldRef}
              testId={`${testIdPrefix}-done`}
              style={{ background: redesignSurface.panel }}
            />
          </span>
        )}
        {suggestions.expanded && (
          <InSituSuggestionList
            {...suggestions.listProps}
            label={`${label} : suggestions`}
            anchorRef={field.fieldRef}
            onTake={(option) => {
              field.write(option)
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
      {...field.readProps}
      {...field.chainProps}
      data-testid={`${testIdPrefix}-read`}
      className={IN_SITU_READ_CLASS}
      aria-label={readOnly ? undefined : `${label} : ${shown || placeholder}, Entrée pour écrire`}
      title={shown || undefined}
      onPointerDown={(event) => {
        field.readProps.onPointerDown(event)
        replayedClick.onPointerDown()
      }}
      onPointerUp={readOnly ? undefined : replayedClick.onPointerUp}
      onPointerLeave={replayedClick.onPointerLeave}
      onClick={(event) => {
        replayedClick.onClickReceived()
        field.openByClick(event)
      }}
      onKeyDown={readOnly ? undefined : (event) => void field.openByKey(event)}
      style={{
        ...boxStyle,
        ...style,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        textTransform,
        ...(shown ? {} : { color: redesignText.muted }),
        cursor: readOnly ? undefined : 'text',
        ...field.readStyle,
      }}
    >
      {shown || (readOnly ? emptyReadOnly : placeholder)}
    </span>
  )
}
