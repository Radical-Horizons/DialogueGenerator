/**
 * Menus de la barre « Filtrer et trier » de l'Accueil : `<select>` natif sous un habillage de bouton
 * (Collection, Personnage, Tri), et panneau « Plus » (Date, Auteur).
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { layer } from '../../../../theme/layers'
import {
  redesignAccent,
  redesignControl,
  redesignFocus,
  redesignFont,
  redesignHairline,
  redesignShadow,
  redesignSurface,
  redesignText,
} from '../../../../theme/redesignTokens'
import { useSceneHomeStore } from '../../../../store/sceneHomeStore'
import { DIALOGUE_DATE_PERIOD_LABELS, type DialogueDatePeriod } from '../../../../utils/dialogueListFilters'
import { lastInteractionWasKeyboard } from '../../../../utils/inputModality'
import { moreFiltersCount, type SceneHomeOption } from '../../../../utils/sceneHomeFilters'
import { MenuChevron } from '../../../shared/MenuChevron'

const MORE_PANEL_WIDTH = 240
/** Marge gardée au bord de la fenêtre par le panneau « Plus ». */
const VIEWPORT_MARGIN = 14
const DATE_PERIODS = Object.keys(DIALOGUE_DATE_PERIOD_LABELS) as DialogueDatePeriod[]

function focusRing(on: boolean): CSSProperties {
  return on ? { outline: `2px solid ${redesignFocus.ring}`, outlineOffset: 2 } : {}
}

/** Cadre d'un filtre de l'Accueil, le même pour Collection, Personnage et Plus : `active` quand il filtre. */
function filterFrameStyle(compact: boolean, active: boolean): CSSProperties {
  return {
    height: compact ? 44 : 30,
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '0 9px',
    borderRadius: 6,
    border: `1px solid ${active ? redesignAccent.base : redesignControl.inputBorder}`,
    background: active ? redesignAccent.selectedBg : 'transparent',
    color: active ? redesignText.strong : redesignText.secondary,
    fontFamily: 'inherit',
    fontSize: '12.5px',
    fontWeight: 400,
    // Un `<button>` n'hérite pas de l'interligne : sans lui, « Plus » se poserait plus haut que ses voisins.
    lineHeight: 1.55,
    whiteSpace: 'nowrap',
  }
}

/** Habillage « Libellé valeur ▾ » posé sous un `<select>` transparent qui reçoit clics et touches. */
export function FilterMenuSelect({
  label,
  valueLabel,
  value,
  onChange,
  testId,
  compact,
  active = false,
  borderless = false,
  children,
}: {
  label: string
  valueLabel: string
  value: string
  onChange: (value: string) => void
  testId: string
  compact: boolean
  /** Ce menu filtre la liste. */
  active?: boolean
  borderless?: boolean
  children: ReactNode
}) {
  const [keyboardFocus, setKeyboardFocus] = useState(false)
  return (
    <span style={{ position: 'relative', display: 'inline-flex', flex: 'none', minWidth: 0 }}>
      <span
        aria-hidden="true"
        data-testid={`${testId}-skin`}
        style={{
          ...filterFrameStyle(compact, active),
          ...(borderless && { padding: '0 2px', border: 'none' }),
          ...focusRing(keyboardFocus),
        }}
      >
        {label}
        <span
          style={{
            maxWidth: 160,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            color: active ? redesignAccent.text : redesignText.body,
          }}
        >
          {valueLabel}
        </span>
        <MenuChevron />
      </span>
      <select
        aria-label={label}
        data-testid={testId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => setKeyboardFocus(lastInteractionWasKeyboard())}
        onBlur={() => setKeyboardFocus(false)}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          margin: 0,
          opacity: 0,
          cursor: 'pointer',
          // 16 px : sous iOS, un champ plus petit fait zoomer la page à l'ouverture.
          fontSize: '16px',
        }}
      >
        {children}
      </select>
    </span>
  )
}

const panelSelect = (compact: boolean): CSSProperties => ({
  width: '100%',
  height: compact ? 44 : 30,
  boxSizing: 'border-box',
  padding: '0 9px',
  borderRadius: 6,
  border: `1px solid ${redesignControl.inputBorder}`,
  background: redesignSurface.panel,
  color: redesignText.body,
  fontFamily: redesignFont.sans,
  letterSpacing: 'normal',
  fontSize: compact ? '16px' : '12.5px',
})

const panelLabel: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 5,
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.1em',
  color: redesignText.label,
}

/** « Plus ▾ » : Date et Auteur dans un petit panneau ; « Plus · n » quand n d'entre eux sont actifs. */
export function MoreFilters({ authors, compact }: { authors: readonly SceneHomeOption[]; compact: boolean }) {
  const filters = useSceneHomeStore((s) => s.filters)
  const setFilters = useSceneHomeStore((s) => s.setFilters)
  const [open, setOpen] = useState(false)
  // Au téléphone le bouton passe à droite : le panneau s'ancre alors sur son bord droit.
  const [alignRight, setAlignRight] = useState(false)
  const panelId = useId()
  const rootRef = useRef<HTMLSpanElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const active = moreFiltersCount(filters)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <span ref={rootRef} style={{ position: 'relative', display: 'inline-flex', flex: 'none' }}>
      <button
        ref={buttonRef}
        type="button"
        data-testid="scene-home-more"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={active > 0 ? `Plus de filtres, ${active} ${active > 1 ? 'actifs' : 'actif'}` : 'Plus de filtres'}
        onClick={() => {
          if (!open) {
            const left = buttonRef.current?.getBoundingClientRect().left ?? 0
            setAlignRight(left + MORE_PANEL_WIDTH > window.innerWidth - VIEWPORT_MARGIN)
          }
          setOpen((v) => !v)
        }}
        style={{ ...filterFrameStyle(compact, active > 0), cursor: 'pointer' }}
      >
        Plus
        {active > 0 && (
          <span style={{ fontFamily: redesignFont.mono, fontSize: '11px', color: redesignAccent.text }}>· {active}</span>
        )}
        <MenuChevron />
      </button>
      {open && (
        <div
          id={panelId}
          role="group"
          aria-label="Plus de filtres"
          data-testid="scene-home-more-panel"
          style={{
            position: 'absolute',
            top: 'calc(100% + 5px)',
            ...(alignRight ? { right: 0 } : { left: 0 }),
            zIndex: layer.inlinePopover,
            width: MORE_PANEL_WIDTH,
            maxWidth: `calc(100vw - ${2 * VIEWPORT_MARGIN}px)`,
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            padding: 14,
            borderRadius: 8,
            border: `1px solid ${redesignHairline.chip}`,
            background: redesignSurface.panel,
            boxShadow: `0 14px 34px ${redesignShadow.a45}`,
          }}
        >
          <label style={panelLabel}>
            CRÉÉE
            <select
              aria-label="Créée"
              data-testid="scene-home-date"
              value={filters.datePeriod}
              onChange={(event) => setFilters({ datePeriod: event.target.value as DialogueDatePeriod })}
              style={panelSelect(compact)}
            >
              {DATE_PERIODS.map((period) => (
                <option key={period} value={period}>
                  {DIALOGUE_DATE_PERIOD_LABELS[period]}
                </option>
              ))}
            </select>
          </label>
          <label style={panelLabel}>
            AUTEUR
            <select
              aria-label="Auteur"
              data-testid="scene-home-author"
              value={filters.authorId ?? ''}
              onChange={(event) => setFilters({ authorId: event.target.value || null })}
              style={panelSelect(compact)}
            >
              <option value="">Tous les auteurs</option>
              {authors.map((author) => (
                <option key={author.value} value={author.value}>
                  {author.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </span>
  )
}
