/** « Fiches liées » de la fiche dépliée : aperçu au clic, retrait. */
import { useSceneTargetHeight } from '../../hooks/useSceneBinderLayout'
import { useGraphStore } from '../../store/graphStore'
import { mentionCatalogs, useSceneCatalogStore } from '../../store/sceneCatalogStore'
import { redesignHairline, redesignSpacing, redesignText } from '../../theme/redesignTokens'
import { speakerKey } from '../../utils/sceneDramatis'
import { removeLinkedEntry, type MentionCategory, type SceneLinkedEntry, type SceneSheet } from '../../utils/sceneSheet'
import type { ScenePreviewTarget } from './SceneEntryPreview'
import { SceneRemoveButton } from './SceneRemoveButton'
import { SCENE_CATEGORY_LABELS, chipStyle, monoLabel, rowStyle } from './sceneStyles'

export function SceneLinkedEntries({
  sheet,
  readOnly,
  onPreview,
}: {
  sheet: SceneSheet
  readOnly: boolean
  onPreview: (target: ScenePreviewTarget) => void
}) {
  const previewHeight = useSceneTargetHeight(0)
  const updateScene = useGraphStore((state) => state.updateScene)
  const characters = useSceneCatalogStore((state) => state.characters)
  const places = useSceneCatalogStore((state) => state.places)
  const catalogItems = useSceneCatalogStore((state) => state.items)
  const catalogSpecies = useSceneCatalogStore((state) => state.species)
  const catalogCommunities = useSceneCatalogStore((state) => state.communities)
  const catalogs = mentionCatalogs({
    characters,
    places,
    items: catalogItems,
    species: catalogSpecies,
    communities: catalogCommunities,
  })
  const hasSheet = (entry: SceneLinkedEntry) =>
    catalogs[entry.category as MentionCategory]?.some(
      (item) => speakerKey(item.name) === speakerKey(entry.name),
    ) ?? false

  const removeLinked = (entry: SceneLinkedEntry) => {
    updateScene((current) => removeLinkedEntry(current, entry.category, entry.name))
  }

  return (
    <div
      role="group"
      aria-label="Fiches liées"
      style={{ ...rowStyle, paddingTop: redesignSpacing.sm, borderTop: `1px solid ${redesignHairline.standard}` }}
    >
      <span style={monoLabel}>Fiches liées</span>
      {sheet.linkedEntries.map((entry) => (
        <span key={`${entry.category}:${entry.name}`} style={chipStyle}>
          {hasSheet(entry) ? (
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={`Aperçu de ${entry.name}`}
              onClick={(event) =>
                onPreview({
                  category: entry.category as MentionCategory,
                  name: entry.name,
                  anchor: event.currentTarget,
                })
              }
              style={{
                border: 'none',
                background: 'transparent',
                minHeight: previewHeight,
                padding: 0,
                font: 'inherit',
                color: 'inherit',
                cursor: 'pointer',
                textDecoration: 'underline dotted',
                textUnderlineOffset: 3,
              }}
            >
              {entry.name}
            </button>
          ) : (
            entry.name
          )}
          <span style={monoLabel}>
            {SCENE_CATEGORY_LABELS[entry.category] ?? entry.category}
            {entry.mode === 'excerpt' ? ' · extrait' : ''}
          </span>
          {!readOnly ? (
            <SceneRemoveButton
              label={`Retirer la fiche ${entry.name}`}
              onClick={() => removeLinked(entry)}
            />
          ) : null}
        </span>
      ))}
      {sheet.linkedEntries.length === 0 ? (
        <span style={{ fontSize: '12.5px', color: redesignText.muted }}>
          Aucune fiche ajoutée. Celles du PNJ, du PJ et du lieu partent avec la scène.
          {!readOnly && ' Pour en ajouter une : @ dans le brief, ou le tiroir Contexte.'}
        </span>
      ) : null}
    </div>
  )
}
