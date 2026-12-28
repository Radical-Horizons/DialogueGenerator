/**
 * Accueil des scènes, story 20.26 lot C : barre « n SÉLECTIONNÉES » (sous la barre de filtres,
 * tant qu'une scène est cochée) et menu « Exports ▾ » (à gauche de « Nouvelle scène »). Les
 * gestes sont ceux de la liste des dialogues (`useDialogueBatchActions`) ; ici, seulement leur
 * place. Boutons à filet, jamais pleins : le seul bouton plein de l'écran est « Nouvelle scène ».
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { DialogueCollection } from '../../../api/collections'
import { layer } from '../../../theme/layers'
import { lastInteractionWasKeyboard } from '../../../utils/inputModality'
import { moveMenuFocus } from '../../../utils/menuKeyboard'
import {
  redesignControl,
  redesignFocus,
  redesignFont,
  redesignHairline,
  redesignShadow,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { InactiveAction } from '../../shared/InactiveAction'
import { homeGutter } from './home/homeStyles'
import { selectedScenesLabel } from './sceneHomeModel'

const CLOSED_SELECT_CHANGE_KEYS = new Set(['ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'])

export const SCENE_HOME_ADD_TO_COLLECTION = 'Ajouter à une collection'
export const SCENE_HOME_NO_COLLECTION_TO_ADD = 'aucune collection'

function outlineButton(compact: boolean, disabled = false): CSSProperties {
  return {
    height: compact ? 44 : 30,
    boxSizing: 'border-box',
    flex: 'none',
    display: 'flex',
    alignItems: 'center',
    gap: 7,
    padding: '0 10px',
    borderRadius: 6,
    border: `1px solid ${redesignControl.border}`,
    background: 'transparent',
    color: disabled ? redesignText.muted : redesignText.body,
    fontFamily: 'inherit',
    fontSize: '12.5px',
    whiteSpace: 'nowrap',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.6 : 1,
  }
}

export interface SceneHomeSelectionBarProps {
  count: number
  /** Toutes les scènes affichées sont cochées : « Tout sélectionner » est enfoncé. */
  allSelected: boolean
  /** `null` : pas encore lues, ou illisibles. */
  collections: readonly DialogueCollection[] | null
  /** Lecture des collections finie, réussie ou non. */
  collectionsSettled: boolean
  /** Validation ou export en cours : les gestes de lot attendent. */
  busy: boolean
  addingToCollection: boolean
  compact?: boolean
  onToggleSelectAll: () => void
  onValidate: () => void
  onPreview: () => void
  onExport: () => void
  onAddToCollection: (collectionId: string) => void
  onClear: () => void
}

function noCollectionReason(collections: readonly DialogueCollection[] | null, settled: boolean): string | null {
  if (!collections) return settled ? 'Collections illisibles : recharger la page.' : 'Lecture des collections en cours.'
  return collections.length === 0 ? 'Aucune collection : en créer une depuis le filtre Collection.' : null
}

export function SceneHomeSelectionBar({
  count,
  allSelected,
  collections,
  collectionsSettled,
  busy,
  addingToCollection,
  compact = false,
  onToggleSelectAll,
  onValidate,
  onPreview,
  onExport,
  onAddToCollection,
  onClear,
}: SceneHomeSelectionBarProps) {
  const [selectFocus, setSelectFocus] = useState(false)
  const gutter = homeGutter(compact)
  const busyReason = busy ? 'Une validation ou un export est en cours.' : null
  const addReason = addingToCollection ? null : noCollectionReason(collections, collectionsSettled)
  const addDisabled = addingToCollection || addReason !== null
  return (
    <div
      role="group"
      aria-label="Scènes sélectionnées"
      data-testid="scene-home-selection"
      style={{
        flex: 'none',
        minHeight: 48,
        boxSizing: 'border-box',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        columnGap: 9,
        rowGap: 9,
        padding: `9px ${gutter}px`,
        borderBottom: `1px solid ${redesignHairline.standard}`,
        background: redesignSurface.panel,
      }}
    >
      <span
        data-testid="scene-home-selection-count"
        role="status"
        style={{
          flex: 'none',
          marginRight: 5,
          fontFamily: redesignFont.mono,
          fontSize: '10px',
          letterSpacing: '0.1em',
          color: redesignText.strong,
          whiteSpace: 'nowrap',
        }}
      >
        {selectedScenesLabel(count)}
      </span>
      <button
        type="button"
        data-testid="scene-home-select-all"
        aria-pressed={allSelected}
        onClick={onToggleSelectAll}
        style={outlineButton(compact)}
      >
        Tout sélectionner
      </button>
      <InactiveAction reason={busyReason}>
        <button
          type="button"
          data-testid="scene-home-batch-validate"
          onClick={onValidate}
          style={outlineButton(compact, busy)}
        >
          Valider
        </button>
      </InactiveAction>
      <InactiveAction reason={busyReason}>
        <button
          type="button"
          data-testid="scene-home-batch-preview"
          onClick={onPreview}
          style={outlineButton(compact, busy)}
        >
          Aperçu de l'export
        </button>
      </InactiveAction>
      <InactiveAction reason={busyReason}>
        <button
          type="button"
          data-testid="scene-home-batch-export"
          onClick={onExport}
          style={outlineButton(compact, busy)}
        >
          Exporter
        </button>
      </InactiveAction>
      <span style={{ position: 'relative', display: 'inline-flex', flex: 'none' }}>
        {/* `aria-disabled` : habillage d'une action inactive, qu'un contrôle de contraste doit reconnaître. */}
        <span
          aria-hidden="true"
          aria-disabled={addDisabled || undefined}
          style={{
            ...outlineButton(compact, addDisabled),
            ...(selectFocus ? { outline: `2px solid ${redesignFocus.ring}`, outlineOffset: 2 } : {}),
          }}
        >
          {addingToCollection ? 'Ajout…' : SCENE_HOME_ADD_TO_COLLECTION}
          <span style={{ fontSize: '10px', color: redesignText.label }}>▾</span>
        </span>
        <InactiveAction reason={addReason}>
          <select
            aria-label={SCENE_HOME_ADD_TO_COLLECTION}
            data-testid="scene-home-add-to-collection"
            value=""
            disabled={addingToCollection}
            onChange={(event) => {
              if (event.target.value) onAddToCollection(event.target.value)
            }}
            onKeyDown={(event) => {
              // Select fermé : sous Windows, ces touches changent la valeur et écriraient sur le serveur.
              // ALT+↓, F4 et ESPACE ouvrent la liste comme d'habitude.
              if (!event.altKey && CLOSED_SELECT_CHANGE_KEYS.has(event.key)) event.preventDefault()
            }}
            onFocus={() => setSelectFocus(lastInteractionWasKeyboard())}
            onBlur={() => setSelectFocus(false)}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              margin: 0,
              opacity: 0,
              cursor: addDisabled ? 'not-allowed' : 'pointer',
              fontSize: '16px',
            }}
          >
            <option value="" disabled>
              {SCENE_HOME_ADD_TO_COLLECTION}…
            </option>
            {collections && collections.length === 0 && (
              <option value="__none" disabled>
                {SCENE_HOME_NO_COLLECTION_TO_ADD}
              </option>
            )}
            {(collections ?? []).map((collection) => (
              <option key={collection.id} value={collection.id}>
                {collection.name}
              </option>
            ))}
          </select>
        </InactiveAction>
      </span>
      <span style={{ flex: 1 }} />
      <button
        type="button"
        data-testid="scene-home-clear-selection"
        onClick={onClear}
        style={{ ...outlineButton(compact), border: 'none', padding: '0 2px', color: redesignText.secondary }}
      >
        Désélectionner
      </button>
    </div>
  )
}

export interface SceneHomeExportsMenuProps {
  onOpenLogs: () => void
  onOpenDownloadOptions: () => void
  compact?: boolean
}

const EXPORT_MENU_ITEMS = [
  { key: 'logs', label: "Journal d'export", testId: 'scene-home-exports-logs' },
  { key: 'download', label: 'Options de téléchargement', testId: 'scene-home-exports-download' },
] as const

/**
 * « Exports ▾ » : bouton texte qui ouvre un menu (flèches, Début, Fin, ÉCHAP). Choisir une
 * entrée referme le menu et rend le focus au bouton avant d'ouvrir la fenêtre : celle-ci le
 * rendra au même bouton en se fermant.
 */
export function SceneHomeExportsMenu({
  onOpenLogs,
  onOpenDownloadOptions,
  compact = false,
}: SceneHomeExportsMenuProps) {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const rootRef = useRef<HTMLSpanElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [open])

  const close = () => {
    setOpen(false)
    buttonRef.current?.focus()
  }

  const choose = (key: (typeof EXPORT_MENU_ITEMS)[number]['key']) => {
    close()
    if (key === 'logs') onOpenLogs()
    else onOpenDownloadOptions()
  }

  const onMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    if (event.key === 'Tab') {
      setOpen(false)
      return
    }
    moveMenuFocus(event)
  }

  return (
    <span ref={rootRef} style={{ position: 'relative', display: 'inline-flex', flex: 'none' }}>
      <button
        ref={buttonRef}
        type="button"
        data-testid="scene-home-exports"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault()
            setOpen(true)
          }
        }}
        style={{
          height: compact ? 44 : 34,
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          padding: '0 2px',
          border: 'none',
          background: 'transparent',
          color: redesignText.secondary,
          fontFamily: 'inherit',
          fontSize: '13px',
          whiteSpace: 'nowrap',
          cursor: 'pointer',
        }}
      >
        Exports
        <span aria-hidden="true" style={{ fontSize: '10px', color: redesignText.label }}>
          ▾
        </span>
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Exports"
          data-testid="scene-home-exports-menu"
          onKeyDown={onMenuKeyDown}
          style={{
            position: 'absolute',
            top: 'calc(100% + 5px)',
            right: 0,
            zIndex: layer.inlinePopover,
            minWidth: 220,
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            padding: '5px 0',
            borderRadius: 8,
            border: `1px solid ${redesignHairline.chip}`,
            background: redesignSurface.panel,
            boxShadow: `0 14px 34px ${redesignShadow.a45}`,
          }}
        >
          {EXPORT_MENU_ITEMS.filter((item) => item.key !== 'logs' || onOpenLogs).map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              data-testid={item.testId}
              onClick={() => choose(item.key)}
              style={{
                minHeight: compact ? 44 : 32,
                padding: '0 14px',
                border: 'none',
                background: 'transparent',
                color: redesignText.body,
                fontFamily: 'inherit',
                fontSize: '13px',
                textAlign: 'left',
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </span>
  )
}
