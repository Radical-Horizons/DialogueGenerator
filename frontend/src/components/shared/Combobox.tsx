/**
 * Liste de choix avec recherche : fermée, elle montre la valeur ; ouverte, un champ qui cherche sans
 * accents, mot à mot, dans le libellé et le détail de chaque option.
 *
 * Le clavier est porté par le champ, pas par le document : les popovers de la scène arrêtent les
 * touches. La liste est rendue dans `body`, hors du zoom du canvas, et suit son champ à l'écran.
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type SyntheticEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { theme } from '../../theme'
import { redesignDisclosureArrow, redesignShadow } from '../../theme/redesignTokens'
import { useCoarsePointerMatch } from '../../hooks/useGraphContextMenuLongPress'
import { scrollBehavior } from '../../utils/appearance'
import { normalizeForSearch } from '../../utils/fuzzyMatch'

export interface ComboboxOption {
  value: string
  label: string
  /** Seconde ligne, plus discrète ; la recherche y passe aussi. */
  detail?: string
  disabled?: boolean
}

export interface ComboboxProps {
  options: ComboboxOption[]
  value: string | null
  onChange: (value: string | null) => void
  placeholder?: string
  disabled?: boolean
  allowClear?: boolean
  /** Ouverte dès son montage, champ focalisé. */
  defaultOpen?: boolean
  /** La liste vient de se fermer ; vrai : au clavier ou par un choix, le focus est à rendre. */
  onClose?: (restoreFocus: boolean) => void
  'aria-label'?: string
  style?: CSSProperties
  'data-testid'?: string
}

const LIST_GAP_PX = 4
const LIST_MAX_HEIGHT_PX = 280

// Portail : ses événements React remonteraient à la carte ou au bloc du Script.
const stopEvent = (event: SyntheticEvent) => event.stopPropagation()

/** Options qui contiennent tous les mots cherchés ; celles dont le libellé les contient tous d'abord. */
function searchOptions(options: ComboboxOption[], term: string): ComboboxOption[] {
  const words = normalizeForSearch(term).split(/\s+/).filter(Boolean)
  if (words.length === 0) return options
  const has = (text: string) => {
    const normalized = normalizeForSearch(text)
    return words.every((word) => normalized.includes(word))
  }
  const byLabel = options.filter((option) => has(option.label))
  const elsewhere = options.filter(
    (option) => !byLabel.includes(option) && has(`${option.label} ${option.detail ?? ''} ${option.value}`)
  )
  return [...byLabel, ...elsewhere]
}

export function Combobox({
  options,
  value,
  onChange,
  placeholder = 'Rechercher et sélectionner...',
  disabled = false,
  allowClear = false,
  defaultOpen = false,
  onClose,
  'aria-label': ariaLabel,
  style,
  'data-testid': testId,
}: ComboboxProps) {
  const listId = useId()
  const [isOpen, setIsOpen] = useState(defaultOpen && !disabled)
  const [searchTerm, setSearchTerm] = useState('')
  /** -1 : rien n'est surligné, ENTRÉE ne choisit rien. */
  const [highlightedIndex, setHighlightedIndex] = useState(-1)
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ top: 0, left: 0, width: 0 })
  const coarsePointer = useCoarsePointerMatch()

  const shownOptions = useMemo(() => searchOptions(options, searchTerm), [options, searchTerm])
  const selectedOption = options.find((option) => option.value === value)
  const optionId = (index: number) => `${listId}-${index}`

  const close = (restoreFocus: boolean) => {
    setIsOpen(false)
    setSearchTerm('')
    setHighlightedIndex(-1)
    onClose?.(restoreFocus)
  }
  const closeRef = useRef(close)
  closeRef.current = close

  // Suit le champ à l'écran (popover ancré dans le canvas, défilement) ; au-dessus si la place manque.
  useLayoutEffect(() => {
    if (!isOpen) return
    let frame = 0
    const follow = () => {
      const anchor = containerRef.current?.getBoundingClientRect()
      if (anchor) {
        const height = listRef.current?.offsetHeight ?? 0
        const below = anchor.bottom + LIST_GAP_PX
        const above = anchor.top - LIST_GAP_PX - height
        const top = below + height > window.innerHeight && above >= 0 ? above : below
        const { left, width } = anchor
        setBox((previous) =>
          previous.top === top && previous.left === left && previous.width === width ? previous : { top, left, width }
        )
      }
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    inputRef.current?.focus({ preventScroll: true })
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (containerRef.current?.contains(target) || listRef.current?.contains(target)) return
      closeRef.current(false)
    }
    document.addEventListener('mousedown', onMouseDown)
    return () => document.removeEventListener('mousedown', onMouseDown)
  }, [isOpen])

  useEffect(() => {
    if (highlightedIndex < 0) return
    listRef.current?.children[highlightedIndex]?.scrollIntoView?.({ block: 'nearest', behavior: scrollBehavior() })
  }, [highlightedIndex])

  const take = (option: ComboboxOption | undefined) => {
    if (!option || option.disabled) return
    onChange(option.value)
    close(true)
  }

  const onSearch = (event: ChangeEvent<HTMLInputElement>) => {
    const term = event.target.value
    setSearchTerm(term)
    setHighlightedIndex(term.trim() ? searchOptions(options, term).findIndex((option) => !option.disabled) : -1)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setHighlightedIndex((index) => Math.min(index + 1, shownOptions.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlightedIndex((index) => Math.max(index - 1, -1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      take(shownOptions[highlightedIndex])
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close(true)
    } else if (event.key === 'Tab') {
      close(true)
      // `onClose` a rendu le focus au bouton d'origine : TAB s'y arrête. En repartir de là, bouton
      // devenu le dernier contrôle, le ferait sortir du popover.
      if (document.activeElement !== event.currentTarget) event.preventDefault()
    }
  }

  return (
    <div ref={containerRef} style={{ position: 'relative', width: '100%', ...style }} data-testid={testId}>
      <div
        onClick={() => {
          if (disabled) return
          if (isOpen) close(false)
          else setIsOpen(true)
        }}
        style={{
          boxSizing: 'border-box',
          padding: '0.55rem 0.65rem',
          border: `1px solid ${isOpen ? theme.input.focus.border : theme.input.border}`,
          boxShadow: isOpen ? `0 0 0 2px ${theme.input.focus.outline}` : undefined,
          borderRadius: '6px',
          backgroundColor: disabled ? theme.background.secondary : theme.input.background,
          color: theme.input.color,
          cursor: disabled ? 'not-allowed' : 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          minHeight: coarsePointer ? 44 : 38,
        }}
      >
        {isOpen ? (
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label={ariaLabel}
            aria-expanded
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={highlightedIndex >= 0 ? optionId(highlightedIndex) : undefined}
            autoComplete="off"
            value={searchTerm}
            onChange={onSearch}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            style={{
              flex: 1,
              minWidth: 0,
              // Le cadre et l'anneau de focus sont ceux de la boîte, pas ceux des champs d'`index.css`.
              padding: 0,
              border: 'none',
              outline: 'none',
              boxShadow: 'none',
              backgroundColor: 'transparent',
              color: theme.input.color,
              fontSize: 'inherit',
              fontFamily: 'inherit',
            }}
            onClick={stopEvent}
          />
        ) : (
          <span
            style={{
              flex: 1,
              color: selectedOption ? theme.text.primary : theme.text.secondary,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
          {allowClear && selectedOption && !disabled && (
            <span
              onClick={(event: ReactMouseEvent) => {
                event.stopPropagation()
                onChange(null)
              }}
              style={{
                cursor: 'pointer',
                padding: '0 0.25rem',
                fontSize: '1.2rem',
                lineHeight: 1,
                color: theme.text.secondary,
              }}
            >
              ×
            </span>
          )}
          <span
            aria-hidden="true"
            style={{
              fontSize: redesignDisclosureArrow.solid,
              lineHeight: 1,
              color: theme.text.secondary,
              transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform var(--dg-motion-base, 160ms)',
            }}
          >
            ▼
          </span>
        </div>
      </div>

      {isOpen &&
        createPortal(
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            // Le champ garde le focus pendant le clic.
            onMouseDown={(event) => event.preventDefault()}
            onClick={stopEvent}
            onDoubleClick={stopEvent}
            onContextMenu={stopEvent}
            style={{
              position: 'fixed',
              top: box.top,
              left: box.left,
              width: box.width,
              boxSizing: 'border-box',
              backgroundColor: theme.background.panel,
              border: `1px solid ${theme.border.primary}`,
              borderRadius: '4px',
              boxShadow: `0 4px 12px ${redesignShadow.a30}`,
              zIndex: 12000,
              maxHeight: LIST_MAX_HEIGHT_PX,
              overflowY: 'auto',
              textAlign: 'left',
            }}
          >
            {shownOptions.length === 0 ? (
              <div
                style={{
                  padding: '0.75rem',
                  textAlign: 'center',
                  color: theme.text.secondary,
                  fontSize: '0.9rem',
                }}
              >
                Aucun résultat
              </div>
            ) : (
              shownOptions.map((option, index) => (
                <div
                  key={option.value}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === highlightedIndex}
                  aria-disabled={option.disabled || undefined}
                  onClick={() => take(option)}
                  style={{
                    padding: option.detail === undefined ? '0.75rem' : '0.5rem 0.75rem',
                    cursor: option.disabled ? 'not-allowed' : 'pointer',
                    backgroundColor:
                      index === highlightedIndex
                        ? theme.state.hover.background
                        : option.value === value
                          ? theme.state.selected.background
                          : 'transparent',
                    color: option.disabled ? theme.text.secondary : theme.text.primary,
                    opacity: option.disabled ? 0.5 : 1,
                    borderBottom: `1px solid ${theme.border.primary}`,
                    overflowWrap: 'anywhere',
                  }}
                >
                  {option.detail === undefined ? (
                    option.label
                  ) : (
                    <>
                      <span style={{ display: 'block' }}>{option.label}</span>
                      {option.detail && (
                        <span style={{ display: 'block', marginTop: 2, fontSize: '0.8rem', color: theme.text.secondary }}>
                          {option.detail}
                        </span>
                      )}
                    </>
                  )}
                </div>
              ))
            )}
          </div>,
          document.body
        )}
    </div>
  )
}
