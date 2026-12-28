/**
 * Barre « Filtrer et trier » de l'Accueil (story 20.26 lot B, board `Bibliotheque`) : recherche,
 * Collection, Personnage, « Plus ▾ » (Date, Auteur), puces ÉTAT, Tri. Les menus sont des
 * `<select>` natifs sous un habillage de bouton : clavier et tactile du système. Une ligne de
 * 48 px au bureau ; au téléphone la barre passe à la ligne et chaque cible fait 44 px.
 * Lot C : le menu Collection porte aussi « Nouvelle collection… » et, sur la collection filtrée,
 * « Modifier « X »… » et « Supprimer « X »… » (fenêtres de `CollectionDialogs`).
 * Invité : recherche, Personnage et Tri seulement.
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { CollectionWritePayload, DialogueCollection } from '../../../api/collections'
import { CollectionDeleteDialog, CollectionFormDialog } from '../../unityDialogues/CollectionDialogs'
import { DIALOGUE_DATE_PERIOD_LABELS, type DialogueDatePeriod } from '../../../utils/dialogueListFilters'
import { lastInteractionWasKeyboard } from '../../../utils/inputModality'
import {
  redesignAccent,
  redesignControl,
  redesignFocus,
  redesignFont,
  redesignHairline,
  redesignShadow,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { layer } from '../../../theme/layers'
import { useSceneHomeStore } from '../../../store/sceneHomeStore'
import {
  SCENE_HOME_SORT_LABELS,
  sceneHomeSortLabel,
  moreFiltersCount,
  type SceneHomeOption,
} from '../../../utils/sceneHomeFilters'
import { homeGutter } from './home/homeStyles'

export const SCENE_HOME_SEARCH_PLACEHOLDER = 'Titre, personnage, réplique…'
export const SCENE_HOME_NO_COLLECTION = 'aucune collection'
export const SCENE_HOME_MORE_PANEL_WIDTH = 240
export const SCENE_HOME_NEW_COLLECTION = 'Nouvelle collection…'
/** Valeurs des entrées d'action du menu Collection : jamais un id de collection. */
const COLLECTION_ACTION = { create: '__collection-new', edit: '__collection-edit', delete: '__collection-delete' } as const
/** Marge gardée au bord de la fenêtre par le panneau « Plus ». */
const VIEWPORT_MARGIN = 14

function scenesCount(count: number): string {
  return `${count} ${count <= 1 ? 'scène' : 'scènes'}`
}

export interface SceneHomeFilterBarProps {
  /** `null` : listage pas encore lu, ou en échec (« toutes » seul). */
  collections: readonly DialogueCollection[] | null
  characters: readonly SceneHomeOption[]
  authors: readonly SceneHomeOption[]
  /** Comptes des puces, sur toute la liste. */
  counts: { pending: number; openSlots: number }
  compact?: boolean
  /** Écriture des collections ; absent pour l'invité, qui ne filtre ni par collection, ni par auteur, ni par état. */
  collectionActions?: SceneHomeCollectionActions
}

export interface SceneHomeCollectionActions {
  /** Chacune lève en cas d'échec : le message s'affiche, rien n'est changé. */
  create: (payload: CollectionWritePayload) => Promise<void>
  update: (collectionId: string, payload: CollectionWritePayload) => Promise<void>
  delete: (collection: DialogueCollection) => Promise<void>
}

const DATE_PERIODS = Object.keys(DIALOGUE_DATE_PERIOD_LABELS) as DialogueDatePeriod[]

function focusRing(on: boolean): CSSProperties {
  return on ? { outline: `2px solid ${redesignFocus.ring}`, outlineOffset: 2 } : {}
}

/** Habillage « Libellé valeur ▾ » posé sous un `<select>` transparent qui reçoit clics et touches. */
function MenuSelect({
  label,
  valueLabel,
  value,
  onChange,
  testId,
  compact,
  borderless = false,
  children,
}: {
  label: string
  valueLabel: string
  value: string
  onChange: (value: string) => void
  testId: string
  compact: boolean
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
          height: compact ? 44 : 30,
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          padding: borderless ? '0 2px' : '0 10px',
          borderRadius: 6,
          border: borderless ? 'none' : `1px solid ${redesignControl.inputBorder}`,
          background: 'transparent',
          color: redesignText.secondary,
          fontSize: '12.5px',
          whiteSpace: 'nowrap',
          ...focusRing(keyboardFocus),
        }}
      >
        {label}
        <span
          style={{
            maxWidth: 160,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            color: redesignText.body,
          }}
        >
          {valueLabel}
        </span>
        <span aria-hidden="true" style={{ fontSize: '10px', color: redesignText.label }}>
          ▾
        </span>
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

function StateChip({
  label,
  count,
  on,
  dot,
  onToggle,
  testId,
  compact,
}: {
  label: string
  count: number
  on: boolean
  dot: string
  onToggle: () => void
  testId: string
  compact: boolean
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-pressed={on}
      aria-label={`${label}, ${scenesCount(count)}`}
      onClick={onToggle}
      style={{
        height: compact ? 44 : 26,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        padding: '0 10px',
        borderRadius: 99,
        border: `1px solid ${on ? redesignAccent.base : redesignHairline.chip}`,
        background: on ? redesignAccent.selectedBg : 'transparent',
        color: on ? redesignText.strong : redesignText.secondary,
        fontFamily: redesignFont.mono,
        fontSize: '10px',
        letterSpacing: '0.06em',
        whiteSpace: 'nowrap',
        flex: 'none',
        cursor: 'pointer',
      }}
    >
      <span aria-hidden="true" style={{ width: 5, height: 5, borderRadius: 99, background: dot }} />
      {label}{' '}
      <span style={{ color: on ? redesignAccent.text : redesignText.label }}>{count}</span>
    </button>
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
function MoreFilters({ authors, compact }: { authors: readonly SceneHomeOption[]; compact: boolean }) {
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
        aria-label={active > 0 ? `Plus de filtres, ${active} actifs` : 'Plus de filtres'}
        onClick={() => {
          if (!open) {
            const left = buttonRef.current?.getBoundingClientRect().left ?? 0
            setAlignRight(left + SCENE_HOME_MORE_PANEL_WIDTH > window.innerWidth - VIEWPORT_MARGIN)
          }
          setOpen((v) => !v)
        }}
        style={{
          height: compact ? 44 : 30,
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          padding: '0 10px',
          borderRadius: 6,
          border: `1px solid ${active > 0 ? redesignAccent.base : redesignControl.border}`,
          background: active > 0 ? redesignAccent.selectedBg : 'transparent',
          color: active > 0 ? redesignText.strong : redesignText.secondary,
          fontFamily: 'inherit',
          fontSize: '12.5px',
          whiteSpace: 'nowrap',
          cursor: 'pointer',
        }}
      >
        Plus
        {active > 0 && (
          <span style={{ fontFamily: redesignFont.mono, fontSize: '11px', color: redesignAccent.text }}>· {active}</span>
        )}
        <span aria-hidden="true" style={{ fontSize: '10px', color: redesignText.label }}>
          ▾
        </span>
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
            width: SCENE_HOME_MORE_PANEL_WIDTH,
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

export function SceneHomeFilterBar({
  collections,
  characters,
  authors,
  counts,
  compact = false,
  collectionActions,
}: SceneHomeFilterBarProps) {
  const filters = useSceneHomeStore((s) => s.filters)
  const sort = useSceneHomeStore((s) => s.sort)
  const setFilters = useSceneHomeStore((s) => s.setFilters)
  const setSort = useSceneHomeStore((s) => s.setSort)

  const activeCollection = collections?.find((c) => c.id === filters.collectionId) ?? null
  const collectionName = activeCollection?.name
  const [collectionForm, setCollectionForm] = useState<'create' | 'edit' | null>(null)
  const [editedCollection, setEditedCollection] = useState<DialogueCollection | null>(null)
  const [deletedCollection, setDeletedCollection] = useState<DialogueCollection | null>(null)

  const onCollectionChange = (value: string) => {
    if (value === COLLECTION_ACTION.create) {
      setEditedCollection(null)
      setCollectionForm('create')
    } else if (value === COLLECTION_ACTION.edit) {
      setEditedCollection(activeCollection)
      setCollectionForm('edit')
    } else if (value === COLLECTION_ACTION.delete) {
      setDeletedCollection(activeCollection)
    } else {
      setFilters({ collectionId: value || null })
    }
  }
  const characterName = characters.find((c) => c.value === filters.character)?.label
  const gutter = homeGutter(compact)

  return (
    <div
      role="group"
      aria-label="Filtrer et trier"
      data-testid="scene-home-filters"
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
        borderTop: `1px solid ${redesignHairline.standard}`,
        borderBottom: `1px solid ${redesignHairline.standard}`,
      }}
    >
      <label
        style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          // La marge basse globale des `label` remontait le champ de 4 px par rapport aux filtres voisins.
          margin: 0,
          width: compact ? '100%' : 210,
          flex: 'none',
        }}
      >
        <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
          Filtrer les scènes
        </span>
        <svg
          aria-hidden="true"
          width="13"
          height="13"
          viewBox="0 0 13 13"
          style={{ position: 'absolute', left: 10, top: '50%', marginTop: -6.5, pointerEvents: 'none' }}
        >
          <circle cx="5.5" cy="5.5" r="4.25" fill="none" stroke={redesignText.muted} strokeWidth="1.3" />
          <line x1="8.7" y1="8.7" x2="12" y2="12" stroke={redesignText.muted} strokeWidth="1.3" strokeLinecap="round" />
        </svg>
        <input
          type="search"
          data-testid="scene-home-search"
          value={filters.query}
          onChange={(event) => setFilters({ query: event.target.value })}
          placeholder={SCENE_HOME_SEARCH_PLACEHOLDER}
          spellCheck={false}
          className="dg-search-field"
          style={{
            width: '100%',
            height: compact ? 44 : 30,
            boxSizing: 'border-box',
            padding: '0 10px 0 30px',
            borderRadius: 6,
            background: redesignSurface.panel,
            color: redesignText.strong,
            fontFamily: 'inherit',
            fontSize: compact ? '16px' : '12.5px',
          }}
        />
      </label>
      {collectionActions && (
        <MenuSelect
          label="Collection"
          valueLabel={collectionName ?? 'toutes'}
          value={collectionName ? (filters.collectionId ?? '') : ''}
          onChange={onCollectionChange}
          testId="scene-home-collection"
          compact={compact}
        >
          <option value="">toutes</option>
          {collections && collections.length === 0 && (
            <option value="__none" disabled>
              {SCENE_HOME_NO_COLLECTION}
            </option>
          )}
          {(collections ?? []).map((collection) => (
            <option key={collection.id} value={collection.id}>
              {collection.name}
            </option>
          ))}
          {collections && (
            <optgroup label="Gérer">
              <option value={COLLECTION_ACTION.create}>{SCENE_HOME_NEW_COLLECTION}</option>
              {activeCollection && (
                <option value={COLLECTION_ACTION.edit}>{`Modifier « ${activeCollection.name} »…`}</option>
              )}
              {activeCollection && (
                <option value={COLLECTION_ACTION.delete}>{`Supprimer « ${activeCollection.name} »…`}</option>
              )}
            </optgroup>
          )}
        </MenuSelect>
      )}
      <MenuSelect
        label="Personnage"
        valueLabel={characterName ?? 'tous'}
        value={characterName ? (filters.character ?? '') : ''}
        onChange={(value) => setFilters({ character: value || null })}
        testId="scene-home-character"
        compact={compact}
      >
        <option value="">tous</option>
        {characters.map((character) => (
          <option key={character.value} value={character.value}>
            {character.label}
          </option>
        ))}
      </MenuSelect>
      {collectionActions && (
        <>
          <MoreFilters authors={authors} compact={compact} />
          <span aria-hidden="true" style={{ width: 1, height: 16, margin: '0 5px', background: redesignHairline.strong }} />
          <span
            style={{
              flex: 'none',
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              letterSpacing: '0.1em',
              color: redesignText.label,
            }}
          >
            ÉTAT
          </span>
          <StateChip
            label="À VALIDER"
            count={counts.pending}
            on={filters.pending}
            dot={redesignState.pending}
            onToggle={() => setFilters({ pending: !filters.pending })}
            testId="scene-home-chip-pending"
            compact={compact}
          />
          <StateChip
            label="SUITES À ÉCRIRE"
            count={counts.openSlots}
            on={filters.openSlots}
            dot={redesignText.label}
            onToggle={() => setFilters({ openSlots: !filters.openSlots })}
            testId="scene-home-chip-open-slots"
            compact={compact}
          />
        </>
      )}
      <span style={{ flex: 1 }} />
      <MenuSelect
        label="Tri"
        valueLabel={sceneHomeSortLabel(sort)}
        value={sort}
        onChange={setSort}
        testId="scene-home-sort"
        compact={compact}
        borderless
      >
        {SCENE_HOME_SORT_LABELS.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </MenuSelect>
      {collectionActions && collectionForm && (
        <CollectionFormDialog
          mode={collectionForm}
          collection={collectionForm === 'edit' ? editedCollection : null}
          onSubmit={(payload) =>
            collectionForm === 'edit' && editedCollection
              ? collectionActions.update(editedCollection.id, payload)
              : collectionActions.create(payload)
          }
          onClose={() => {
            setCollectionForm(null)
            setEditedCollection(null)
          }}
        />
      )}
      {collectionActions && (
        <CollectionDeleteDialog
          collection={deletedCollection}
          onConfirm={collectionActions.delete}
          onClose={() => setDeletedCollection(null)}
        />
      )}
    </div>
  )
}
