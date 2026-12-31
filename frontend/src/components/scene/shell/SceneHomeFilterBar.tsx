/**
 * Barre « Filtrer et trier » de l'Accueil (story 20.26 lot B, board `Bibliotheque`) : recherche,
 * Collection, Personnage, « Plus ▾ » (Date, Auteur), puces ÉTAT, Tri. Les menus sont des
 * `<select>` natifs sous un habillage de bouton : clavier et tactile du système. Une ligne de
 * 48 px au bureau ; au téléphone la barre passe à la ligne et chaque cible fait 44 px.
 * Lot C : le menu Collection porte aussi « Nouvelle collection… » et, sur la collection filtrée,
 * « Modifier « X »… » et « Supprimer « X »… » (fenêtres de `home/homeWindows`).
 * Invité : recherche, Personnage et Tri seulement.
 */
import { useState } from 'react'
import type { CollectionWritePayload, DialogueCollection } from '../../../api/collections'
import { DrawerErrorBoundary } from '../../shared/AppErrorBoundary'
import {
  redesignAccent,
  redesignFont,
  redesignHairline,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { useSceneHomeStore } from '../../../store/sceneHomeStore'
import {
  SCENE_HOME_SORT_LABELS,
  sceneHomeSortLabel,
  type SceneHomeOption,
} from '../../../utils/sceneHomeFilters'
import { FilterMenuSelect, MoreFilters } from './home/FilterMenus'
import { homeGutter } from './home/homeStyles'
import { CollectionDeleteDialog, CollectionFormDialog } from './home/homeWindows'

export const SCENE_HOME_SEARCH_PLACEHOLDER = 'Titre, personnage, réplique…'
export const SCENE_HOME_NO_COLLECTION = 'aucune collection'
export const SCENE_HOME_NEW_COLLECTION = 'Nouvelle collection…'
/** Valeurs des entrées d'action du menu Collection : jamais un id de collection. */
const COLLECTION_ACTION = { create: '__collection-new', edit: '__collection-edit', delete: '__collection-delete' } as const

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
        gap: 5,
        padding: '0 9px',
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

  const closeCollectionForm = () => {
    setCollectionForm(null)
    setEditedCollection(null)
  }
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
        <FilterMenuSelect
          label="Collection"
          valueLabel={collectionName ?? 'toutes'}
          value={collectionName ? (filters.collectionId ?? '') : ''}
          active={Boolean(collectionName)}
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
        </FilterMenuSelect>
      )}
      <FilterMenuSelect
        label="Personnage"
        valueLabel={characterName ?? 'tous'}
        value={characterName ? (filters.character ?? '') : ''}
        active={Boolean(characterName)}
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
      </FilterMenuSelect>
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
      <FilterMenuSelect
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
      </FilterMenuSelect>
      {collectionActions && collectionForm && (
        <DrawerErrorBoundary inScene={false} onClose={closeCollectionForm}>
          <CollectionFormDialog
            mode={collectionForm}
            collection={collectionForm === 'edit' ? editedCollection : null}
            onSubmit={(payload) =>
              collectionForm === 'edit' && editedCollection
                ? collectionActions.update(editedCollection.id, payload)
                : collectionActions.create(payload)
            }
            onClose={closeCollectionForm}
          />
        </DrawerErrorBoundary>
      )}
      {collectionActions && deletedCollection && (
        <DrawerErrorBoundary inScene={false} onClose={() => setDeletedCollection(null)}>
          <CollectionDeleteDialog
            collection={deletedCollection}
            onConfirm={collectionActions.delete}
            onClose={() => setDeletedCollection(null)}
          />
        </DrawerErrorBoundary>
      )}
    </div>
  )
}
